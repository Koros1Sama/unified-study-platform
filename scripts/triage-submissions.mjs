#!/usr/bin/env node
// ==============================================================================
// المنصة التعليمية الموحدة — أداة سطر الأوامر لفرز وفحص وتحديث البلاغات وطلبات المواد
// Designed for AI Agents (study-platform-triage skill) & Owner CLI Workflow
// Reads secrets ONLY from .env.study.local (gitignored) · Never prints tokens
// ==============================================================================

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadStudyEnv() {
  const envMap = {
    SUPABASE_ACCESS_TOKEN: process.env.SUPABASE_ACCESS_TOKEN || "",
    SUPABASE_PROJECT_REF: process.env.SUPABASE_PROJECT_REF || "usitxpfixfycuywhwpho"
  };
  const envFile = path.join(ROOT, ".env.study.local");
  if (fs.existsSync(envFile)) {
    const raw = fs.readFileSync(envFile, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && m[2].trim() && !envMap[m[1]]) {
        envMap[m[1]] = m[2].trim();
      } else if (m && m[2].trim() && m[1] === "SUPABASE_PROJECT_REF") {
        envMap[m[1]] = m[2].trim();
      }
    }
  }
  return envMap;
}

function formatLatinDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] || "list", positional: positional.slice(1), flags };
}

async function getSupabaseRestClient(envMap) {
  if (!envMap.SUPABASE_ACCESS_TOKEN) {
    throw new Error(
      "Missing SUPABASE_ACCESS_TOKEN in .env.study.local (or environment). Cannot connect to dedicated study Supabase project."
    );
  }
  const ref = envMap.SUPABASE_PROJECT_REF;
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, {
    headers: { Authorization: `Bearer ${envMap.SUPABASE_ACCESS_TOKEN}` }
  });
  if (!res.ok) {
    throw new Error(`Supabase Management API failed (${res.status}). Verify SUPABASE_ACCESS_TOKEN.`);
  }
  const keys = await res.json();
  const serviceKey = keys.find((k) => k.name === "service_role" && k.api_key)?.api_key;
  if (!serviceKey) {
    throw new Error("Could not resolve service_role key for project " + ref);
  }
  const baseUrl = `https://${ref}.supabase.co/rest/v1`;
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };

  return {
    ref,
    async selectAll(table, orderCol = "created_at", maxRows = 15000) {
      const pageSize = 1000;
      const all = [];
      for (let offset = 0; offset < maxRows; offset += pageSize) {
        const end = Math.min(maxRows - 1, offset + pageSize - 1);
        const r = await fetch(`${baseUrl}/${table}?select=*&order=${orderCol}.desc`, {
          headers: { ...headers, Range: `${offset}-${end}`, "Range-Unit": "items" }
        });
        if (!r.ok) throw new Error(`REST selectAll ${table} failed (${r.status}): ${(await r.text()).slice(0, 180)}`);
        const batch = await r.json();
        if (!Array.isArray(batch) || batch.length === 0) break;
        all.push(...batch);
        if (batch.length < pageSize) break;
      }
      return all;
    },
    async select(table, query = "select=*&order=created_at.desc&limit=200") {
      const r = await fetch(`${baseUrl}/${table}?${query}`, { headers });
      if (!r.ok) throw new Error(`REST select ${table} failed (${r.status}): ${(await r.text()).slice(0, 180)}`);
      return r.json();
    },
    async patch(table, id, patchBody) {
      const r = await fetch(`${baseUrl}/${table}?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ ...patchBody, updated_at: new Date().toISOString() })
      });
      if (!r.ok) throw new Error(`REST patch ${table} failed (${r.status}): ${(await r.text()).slice(0, 180)}`);
      const rows = await r.json();
      return Array.isArray(rows) ? rows[0] : rows;
    },
    async remove(table, id) {
      const r = await fetch(`${baseUrl}/${table}?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers
      });
      if (!r.ok) throw new Error(`REST delete ${table} failed (${r.status}): ${(await r.text()).slice(0, 180)}`);
    }
  };
}

function lookupSourceContext(report) {
  const bundlePath = path.join(ROOT, "public", "data", report.subject_code, "bundle.json");
  if (!fs.existsSync(bundlePath)) return null;
  try {
    const bundle = JSON.parse(fs.readFileSync(bundlePath, "utf8"));
    if (report.view_type === "slides" && report.item_ref) {
      const refUpper = report.item_ref.toUpperCase();
      const slide = (bundle.slides || []).find(
        (s) => String(s.ref || "").toUpperCase() === refUpper
      );
      if (slide) {
        return {
          kind: "slide",
          bundlePath,
          ref: slide.ref,
          lecture_id: slide.lecture_id,
          title: slide.title,
          image_url: slide.image_url,
          content_en: slide.content_en,
          content_ar: slide.content_ar,
          notes_ar: slide.notes_ar
        };
      }
    }
    if (report.view_type === "questions" && report.item_ref) {
      const q = (bundle.questions || []).find((item) => item.id === report.item_ref);
      if (q) {
        return {
          kind: "question",
          bundlePath,
          id: q.id,
          model_id: q.model_id,
          orig_q_num: q.orig_q_num,
          slide_ref: q.slide_ref,
          question_en: q.question_en,
          question_ar: q.question_ar,
          options_en: q.options_en,
          options_ar: q.options_ar,
          correct_answer: q.correct_answer,
          why_correct: q.why_correct,
          exam_tip: q.exam_tip
        };
      }
    }
    return { kind: "subject_bundle", bundlePath, meta: bundle.meta };
  } catch {
    return null;
  }
}

async function findByIdOrPrefix(client, idPrefix) {
  const needle = String(idPrefix || "").trim().toLowerCase();
  if (!needle) throw new Error("Provide an ID or 6-8 char prefix.");
  const [reports, requests] = await Promise.all([
    client.select("content_reports"),
    client.select("subject_requests")
  ]);
  const matches = [
    ...reports
      .filter((r) => r.id.toLowerCase().startsWith(needle))
      .map((record) => ({ table: "content_reports", record })),
    ...requests
      .filter((r) => r.id.toLowerCase().startsWith(needle))
      .map((record) => ({ table: "subject_requests", record }))
  ];
  if (matches.length === 0) throw new Error(`No record found matching prefix "${idPrefix}".`);
  if (matches.length > 1) {
    throw new Error(
      `Prefix "${idPrefix}" matched ${matches.length} records. Use more characters: ${matches.map((m) => m.record.id).join(", ")}`
    );
  }
  return matches[0];
}

const VALID_STATUSES = {
  content_reports: new Set(["pending", "in_progress", "resolved", "dismissed"]),
  subject_requests: new Set(["pending", "approved", "completed", "rejected"])
};

async function main() {
  const { command, positional, flags } = parseArgs(process.argv.slice(2));
  const envMap = loadStudyEnv();
  const client = await getSupabaseRestClient(envMap);
  const asJson = Boolean(flags.json);

  if (command === "stats") {
    const [reports, requests] = await Promise.all([
      client.select("content_reports"),
      client.select("subject_requests")
    ]);
    const countBy = (arr, field) =>
      arr.reduce((acc, item) => {
        const k = item[field] || "unknown";
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {});

    const out = {
      project_ref: client.ref,
      reports: {
        total: reports.length,
        by_status: countBy(reports, "status"),
        by_subject: countBy(reports, "subject_code"),
        by_issue: countBy(reports, "issue_type")
      },
      requests: {
        total: requests.length,
        by_status: countBy(requests, "status"),
        by_kind: countBy(requests, "request_kind")
      }
    };
    if (asJson) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`=== Unified Study Platform Triage Stats (${client.ref}) ===`);
      console.log(`Reports  : total=${out.reports.total} |`, JSON.stringify(out.reports.by_status));
      console.log(`Requests : total=${out.requests.total} |`, JSON.stringify(out.requests.by_status));
      if (reports.length > 0) console.log(`By Subject:`, JSON.stringify(out.reports.by_subject));
    }
    return;
  }

  if (command === "list") {
    const type = String(flags.type || "all");
    const status = String(flags.status || "pending");
    const subject = flags.subject ? String(flags.subject).toLowerCase() : null;

    const [reports, requests] = await Promise.all([
      type === "requests" ? [] : client.select("content_reports"),
      type === "reports" ? [] : client.select("subject_requests")
    ]);

    const filteredReports = reports.filter((r) => {
      if (status !== "all" && r.status !== status) return false;
      if (subject && String(r.subject_code || "").toLowerCase() !== subject) return false;
      return true;
    });
    const filteredRequests = requests.filter((r) => {
      if (status !== "all" && r.status !== status) return false;
      if (subject && String(r.target_subject_code || "").toLowerCase() !== subject) return false;
      return true;
    });

    if (asJson) {
      console.log(JSON.stringify({ reports: filteredReports, requests: filteredRequests }, null, 2));
      return;
    }

    if (type !== "requests") {
      console.log(`\n=== Content Reports (${filteredReports.length}) [status=${status}] ===`);
      if (filteredReports.length === 0) console.log("  (none)");
      for (const r of filteredReports) {
        console.log(
          `  [${r.id.slice(0, 8)}] (${r.status}) ${r.subject_code.toUpperCase()} | ${r.view_type}${r.item_ref ? ` | ${r.item_ref}` : ""} | ${r.issue_type} | ${formatLatinDate(r.created_at)}`
        );
        if (r.description) console.log(`     desc: ${r.description}`);
        if (r.admin_note) console.log(`     note: ${r.admin_note}`);
      }
    }

    if (type !== "reports") {
      console.log(`\n=== Subject Requests (${filteredRequests.length}) [status=${status}] ===`);
      if (filteredRequests.length === 0) console.log("  (none)");
      for (const q of filteredRequests) {
        console.log(
          `  [${q.id.slice(0, 8)}] (${q.status}) ${q.request_kind} | ${q.subject_name_ar} (term ${q.term}, ${q.content_type}) | ${formatLatinDate(q.created_at)}`
        );
        console.log(`     tg  : ${q.telegram_url}`);
        if (q.notes) console.log(`     desc: ${q.notes}`);
        if (q.admin_note) console.log(`     note: ${q.admin_note}`);
      }
    }
    return;
  }

  if (command === "show") {
    const found = await findByIdOrPrefix(client, positional[0]);
    const sourceContext =
      found.table === "content_reports" ? lookupSourceContext(found.record) : null;
    const output = {
      table: found.table,
      record: found.record,
      source_context: sourceContext
    };
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  if (command === "update") {
    const found = await findByIdOrPrefix(client, positional[0]);
    const nextStatus = String(flags.status || found.record.status);
    if (!VALID_STATUSES[found.table].has(nextStatus)) {
      throw new Error(
        `Invalid status "${nextStatus}" for ${found.table}. Allowed: ${Array.from(VALID_STATUSES[found.table]).join(", ")}`
      );
    }
    const patchBody = { status: nextStatus };
    if (flags.note !== undefined) patchBody.admin_note = String(flags.note);
    const updated = await client.patch(found.table, found.record.id, patchBody);
    console.log(
      JSON.stringify({
        ok: true,
        table: found.table,
        id: updated.id,
        status: updated.status,
        admin_note: updated.admin_note
      })
    );
    return;
  }

  if (command === "delete") {
    if (!flags.yes) {
      throw new Error("Refusing to permanently delete without --yes flag.");
    }
    const found = await findByIdOrPrefix(client, positional[0]);
    await client.remove(found.table, found.record.id);
    console.log(JSON.stringify({ ok: true, deleted: found.record.id, table: found.table }));
    return;
  }

  if (command === "analytics") {
    const [visitors, videoRows] = await Promise.all([
      client.selectAll("analytics_visitors", "last_seen_at", 15000),
      client.selectAll("analytics_video_progress", "last_watched_at", 15000)
    ]);
    const todayUtc = new Date().toISOString().slice(0, 10);
    const activeToday = visitors.filter(
      (v) => String(v.last_visit_date || "").slice(0, 10) === todayUtc
    ).length;
    const uniqueVideoViewers = new Set(videoRows.map((r) => r.person_key)).size;

    const bySlug = new Map();
    for (const r of videoRows) {
      let g = bySlug.get(r.video_slug);
      if (!g) {
        g = {
          slug: r.video_slug,
          subject: r.subject_code,
          duration_sec: Math.round(r.duration_sec || 0),
          unique_viewers: 0,
          completed: 0,
          downloaded: 0,
          sum_pct: 0,
          sum_max_sec: 0
        };
        bySlug.set(r.video_slug, g);
      }
      g.unique_viewers++;
      if (r.completed) g.completed++;
      if (r.downloaded) g.downloaded++;
      g.sum_pct += Number(r.max_pct || 0);
      g.sum_max_sec += Number(r.max_sec || 0);
    }
    const videos = Array.from(bySlug.values())
      .map((g) => ({
        slug: g.slug,
        subject: g.subject,
        duration_sec: g.duration_sec,
        unique_viewers: g.unique_viewers,
        completed: g.completed,
        downloaded: g.downloaded,
        avg_max_pct: Math.round(g.sum_pct / Math.max(1, g.unique_viewers)),
        avg_max_sec: Math.round(g.sum_max_sec / Math.max(1, g.unique_viewers))
      }))
      .sort((a, b) => b.unique_viewers - a.unique_viewers);

    const out = {
      project_ref: client.ref,
      unique_visitors: visitors.length,
      active_today: activeToday,
      unique_video_viewers: uniqueVideoViewers,
      total_unique_video_watches: videoRows.length,
      videos
    };
    if (asJson) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`=== Unified Study Platform Analytics (${client.ref}) ===`);
      console.log(
        `Unique Visitors: ${out.unique_visitors} | Active Today: ${out.active_today} | Unique Video Viewers: ${out.unique_video_viewers}`
      );
      for (const v of videos) {
        const m = Math.floor(v.avg_max_sec / 60);
        const s = String(v.avg_max_sec % 60).padStart(2, "0");
        console.log(
          `  [${v.subject.toUpperCase()}] ${v.slug} -> viewers=${v.unique_viewers}, avg_reach=${v.avg_max_pct}% (${m}:${s}), completed=${v.completed}, downloaded=${v.downloaded}`
        );
      }
    }
    return;
  }

  console.log(`Usage:
  node scripts/triage-submissions.mjs stats [--json]
  node scripts/triage-submissions.mjs analytics [--json]
  node scripts/triage-submissions.mjs list [--type reports|requests|all] [--status pending|all|...] [--subject sec] [--json]
  node scripts/triage-submissions.mjs show <id-prefix>
  node scripts/triage-submissions.mjs update <id-prefix> --status <status> [--note "..."]
  node scripts/triage-submissions.mjs delete <id-prefix> --yes`);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
