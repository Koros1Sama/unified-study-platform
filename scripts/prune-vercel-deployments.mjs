#!/usr/bin/env node
/**
 * Unified Study Platform — Automatic Vercel Deployment Retention Pruner
 * ---------------------------------------------------------------------
 * Runs inside GitHub Actions right after a successful production deploy so the
 * Vercel Hobby team never hits the 10 GB Deployment Storage cap again.
 *
 * Safety invariants:
 * - Always keeps the `--keep` (default 5) newest READY production deployments.
 * - Always keeps the freshly created `--current-url` deployment.
 * - Always keeps any in-progress deployment (BUILDING / INITIALIZING / QUEUED)
 *   and any deployment created within the last 10 minutes.
 * - Deletes all older deployments politely (bounded concurrency + 429 backoff).
 */

const TOKEN = String(process.env.VERCEL_TOKEN || "").trim();
const TEAM_ID = String(process.env.VERCEL_ORG_ID || "").trim();
const PROJECT_ID = String(process.env.VERCEL_PROJECT_ID || "").trim();

const ACTIVE_STATES = new Set(["BUILDING", "INITIALIZING", "QUEUED"]);
const RECENT_GRACE_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PAGES = 10;
const DELETE_CONCURRENCY = 3;

function parseArgs(argv) {
  let keep = 5;
  let currentUrl = "";
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--keep" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isInteger(n) && n >= 1) keep = n;
    } else if (a === "--current-url" && argv[i + 1]) {
      currentUrl = String(argv[++i]).trim();
    } else if (a === "--dry-run") {
      dryRun = true;
    }
  }
  return { keep, currentUrl, dryRun };
}

function normalizeHost(raw) {
  if (!raw) return "";
  try {
    return new URL(raw.startsWith("http") ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function vercelRequest(method, endpoint, attempt = 0) {
  const sep = endpoint.includes("?") ? "&" : "?";
  const url = `https://api.vercel.com${endpoint}${TEAM_ID ? `${sep}teamId=${encodeURIComponent(TEAM_ID)}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
  });

  if (res.status === 429 && attempt < 4) {
    const retryAfterSec = Number(res.headers.get("retry-after") || 2);
    const waitMs = Math.max(1000, Math.min(15000, retryAfterSec * 1000 * (attempt + 1)));
    await sleep(waitMs);
    return vercelRequest(method, endpoint, attempt + 1);
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // ignore non-JSON body
  }
  return { status: res.status, ok: res.ok, json, text };
}

async function listAllDeployments() {
  const all = [];
  let until = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const query = `/v6/deployments?projectId=${encodeURIComponent(PROJECT_ID)}&limit=100${
      until ? `&until=${encodeURIComponent(String(until))}` : ""
    }`;
    const res = await vercelRequest("GET", query);
    if (!res.ok) {
      throw new Error(`Failed to list deployments (HTTP ${res.status}): ${res.text.slice(0, 240)}`);
    }
    const items = Array.isArray(res.json?.deployments) ? res.json.deployments : [];
    if (items.length === 0) break;
    all.push(...items);
    const next = res.json?.pagination?.next;
    if (!next) break;
    until = next;
  }

  // Deduplicate by uid and sort newest -> oldest
  const byId = new Map();
  for (const d of all) {
    if (d?.uid && !byId.has(d.uid)) byId.set(d.uid, d);
  }
  return Array.from(byId.values()).sort((a, b) => Number(b.created || 0) - Number(a.created || 0));
}

async function deleteDeployment(uid) {
  const res = await vercelRequest("DELETE", `/v13/deployments/${encodeURIComponent(uid)}`);
  if (res.ok || res.status === 404) {
    return { status: "deleted" };
  }
  if (res.status === 409) {
    // Protected or aliased deployment — skip cleanly
    return { status: "skipped", reason: res.json?.error?.message || "HTTP 409 protected" };
  }
  return {
    status: "failed",
    reason: res.json?.error?.message || `HTTP ${res.status}`,
  };
}

async function main() {
  const { keep, currentUrl, dryRun } = parseArgs(process.argv.slice(2));

  if (!TOKEN || !PROJECT_ID) {
    console.error("[Vercel Prune] Missing VERCEL_TOKEN or VERCEL_PROJECT_ID — skipping cleanup.");
    process.exit(1);
  }

  const currentHost = normalizeHost(currentUrl);
  const now = Date.now();
  const deployments = await listAllDeployments();

  const keepIds = new Set();
  let keptProdReady = 0;

  for (const d of deployments) {
    const uid = d.uid;
    const state = String(d.state || d.readyState || "").toUpperCase();
    const host = normalizeHost(d.url || "");
    const ageMs = now - Number(d.created || 0);
    const isReadyProd = d.target === "production" && state === "READY";

    if (currentHost && host && host === currentHost) {
      keepIds.add(uid);
      if (isReadyProd) keptProdReady++;
      continue;
    }
    if (ACTIVE_STATES.has(state) || ageMs < RECENT_GRACE_MS) {
      keepIds.add(uid);
      if (isReadyProd) keptProdReady++;
      continue;
    }
    if (isReadyProd && keptProdReady < keep) {
      keepIds.add(uid);
      keptProdReady++;
    }
  }

  const toDelete = deployments.filter((d) => !keepIds.has(d.uid));

  console.log(
    `[Vercel Prune] Total=${deployments.length} | Protected/Kept=${keepIds.size} (keep=${keep} READY prod) | Candidate deletes=${toDelete.length}${
      dryRun ? " [DRY-RUN]" : ""
    }`
  );

  if (dryRun || toDelete.length === 0) {
    return;
  }

  let deleted = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < toDelete.length; i += DELETE_CONCURRENCY) {
    const batch = toDelete.slice(i, i + DELETE_CONCURRENCY);
    const outcomes = await Promise.all(batch.map((d) => deleteDeployment(d.uid)));
    for (const outcome of outcomes) {
      if (outcome.status === "deleted") deleted++;
      else if (outcome.status === "skipped") skipped++;
      else {
        failed++;
        console.warn(`[Vercel Prune] Warn: failed deleting deployment (${outcome.reason})`);
      }
    }
    if (i + DELETE_CONCURRENCY < toDelete.length) {
      await sleep(150);
    }
  }

  console.log(
    `[Vercel Prune] Complete: kept=${keepIds.size}, deleted=${deleted}, skipped=${skipped}, failed=${failed}`
  );
}

main().catch((err) => {
  console.error("[Vercel Prune] Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
