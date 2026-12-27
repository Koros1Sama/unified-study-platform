// ==============================================================================
// المنصة التعليمية الموحدة — Vercel Serverless API للإحصائيات بدون تكرار
// POST /api/analytics -> Deduplicated Unique Site Visits & Exact Video Progress
// Cryptographic JWT Forwarding (Zero user_id Spoofing) · Bot-Filtered · sendBeacon Safe
// ==============================================================================

const BOT_UA_RE =
  /bot|crawl|spider|slurp|mediapartners|headless|lighthouse|pingdom|uptime|preview|whatsapp|telegrambot|facebookexternalhit|curl|wget|python-requests/i;
const VISITOR_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SLUG_RE = /^[a-zA-Z0-9_-]{2,96}$/;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function cleanText(val, maxLen = 120) {
  return String(val ?? "").trim().slice(0, maxLen);
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, anonKey, serviceKey };
}

/**
 * Calls Postgres RPC securely:
 * - If caller provides a valid Supabase user JWT (`Authorization: Bearer ...` or body `access_token`),
 *   we forward that JWT with `anonKey` so PostgREST + Postgres `auth.uid()` verify it cryptographically
 *   in 0 extra HTTP roundtrips (100% immune to user_id spoofing!).
 * - If token is absent or invalid/expired (401), we strictly pass `p_user_id: null` so nobody can ever
 *   impersonate or hijack another user's analytics row.
 */
async function callRpcSecure(fnName, params, userAccessToken) {
  const { url, anonKey, serviceKey } = getSupabaseConfig();
  const publicKey = anonKey || serviceKey;
  if (!url || !publicKey) return { ok: false, reason: "supabase_not_configured" };

  if (userAccessToken && anonKey && JWT_RE.test(userAccessToken)) {
    const authRes = await fetch(`${url}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${userAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ ...params, p_user_id: null })
    });
    if (authRes.ok) return { ok: true };
    if (authRes.status !== 401 && authRes.status !== 403) {
      const text = await authRes.text().catch(() => "");
      return { ok: false, reason: `rpc_http_${authRes.status}`, detail: text.slice(0, 160) };
    }
    // Expired/invalid JWT -> safely fall back to anonymous visit (p_user_id = null, empty display_name)
  }

  const anonParams = { ...params, p_user_id: null };
  if ("p_display_name" in anonParams) anonParams.p_display_name = "";

  const res = await fetch(`${url}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      apikey: publicKey,
      Authorization: `Bearer ${publicKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(anonParams)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, reason: `rpc_http_${res.status}`, detail: text.slice(0, 160) };
  }
  return { ok: true };
}

function detectDeviceType(ua, clientHint) {
  if (clientHint === "mobile" || clientHint === "tablet" || clientHint === "desktop") {
    return clientHint;
  }
  const s = String(ua || "");
  if (/ipad|tablet|playbook|silk/i.test(s)) return "tablet";
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(s)) return "mobile";
  if (s.length > 0) return "desktop";
  return "unknown";
}

function extractBearerToken(req, body) {
  const hdr = String(req.headers?.authorization || "").trim();
  if (/^bearer\s+/i.test(hdr)) {
    const tok = hdr.replace(/^bearer\s+/i, "").trim();
    if (JWT_RE.test(tok)) return tok;
  }
  const bodyTok = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  if (JWT_RE.test(bodyTok)) return bodyTok;
  return "";
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const ua = String(req.headers["user-agent"] || "");
  if (BOT_UA_RE.test(ua)) {
    return res.status(200).json({ ok: true, ignored: "bot" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Invalid JSON" });
    }
  }
  if (!body || typeof body !== "object") {
    return res.status(400).json({ ok: false, error: "Missing body" });
  }

  const kind = cleanText(body.kind, 16);
  const visitorId = cleanText(body.visitor_id, 64);
  if (!VISITOR_ID_RE.test(visitorId)) {
    return res.status(400).json({ ok: false, error: "Invalid visitor_id" });
  }

  const userToken = extractBearerToken(req, body);

  if (kind === "visit") {
    const rpcRes = await callRpcSecure(
      "record_site_visit",
      {
        p_visitor_id: visitorId,
        p_user_id: null,
        p_display_name: cleanText(body.display_name, 80),
        p_subject: cleanText(body.subject, 32),
        p_view: cleanText(body.view, 32),
        p_device_type: detectDeviceType(ua, cleanText(body.device_type, 16)),
        p_is_pwa: Boolean(body.is_pwa),
        p_origin_host: cleanText(body.origin_host || req.headers.host || "", 120)
      },
      userToken
    );
    return res.status(rpcRes.ok ? 200 : 503).json({ ok: rpcRes.ok });
  }

  if (kind === "video") {
    const slug = cleanText(body.video_slug, 96);
    if (!SLUG_RE.test(slug)) {
      return res.status(400).json({ ok: false, error: "Invalid video_slug" });
    }
    const dur = Number(body.duration_sec);
    const cur = Number(body.current_sec);
    const maxSec = Number(body.max_sec);
    const mask = Number(body.segments_mask);

    const rpcRes = await callRpcSecure(
      "record_video_progress",
      {
        p_visitor_id: visitorId,
        p_user_id: null,
        p_video_slug: slug,
        p_subject_code: cleanText(body.subject_code, 32),
        p_duration_sec: Number.isFinite(dur) ? Math.max(0, Math.min(14400, dur)) : 0,
        p_current_sec: Number.isFinite(cur) ? Math.max(0, Math.min(14400, cur)) : 0,
        p_max_sec: Number.isFinite(maxSec) ? Math.max(0, Math.min(14400, maxSec)) : 0,
        p_segments_mask: Number.isFinite(mask) ? Math.max(0, Math.min(1048575, Math.trunc(mask))) : 0,
        p_downloaded: Boolean(body.downloaded),
        p_is_new_open: Boolean(body.is_new_open)
      },
      userToken
    );
    return res.status(rpcRes.ok ? 200 : 503).json({ ok: rpcRes.ok });
  }

  return res.status(400).json({ ok: false, error: "Unsupported kind" });
}
