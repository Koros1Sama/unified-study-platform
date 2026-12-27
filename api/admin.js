// ==============================================================================
// المنصة التعليمية الموحدة — Vercel Serverless API للوحة المشرف والإحصائيات
// GET /api/admin    -> Fetch reports, requests & deduplicated site/video analytics
// PATCH /api/admin  -> Approve / Reject / Resolve submission with admin note
// DELETE /api/admin -> Delete dismissed/rejected record OR purge owner self-visits
// ==============================================================================

import crypto from "crypto";

const VALID_TABLES = {
  content_reports: new Set(["pending", "in_progress", "resolved", "dismissed"]),
  subject_requests: new Set(["pending", "approved", "completed", "rejected"])
};

function isValidSecret(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getEnvConfig() {
  const adminSecret = (process.env.ADMIN_PANEL_SECRET || "").trim();
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const telegramReady = Boolean(
    (process.env.TELEGRAM_BOT_TOKEN || "").trim() &&
      (process.env.TELEGRAM_ADMIN_CHAT_ID || "").trim()
  );
  return { adminSecret, supabaseUrl, serviceKey, telegramReady };
}

async function fetchTable(supabaseUrl, serviceKey, table, orderCol = "created_at", limit = 120) {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/${table}?select=*&order=${orderCol}.desc&limit=${limit}`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase ${table} error (${res.status}): ${text.slice(0, 180)}`);
  }
  return res.json();
}

async function fetchAllPaginated(supabaseUrl, serviceKey, table, orderCol, maxRows = 15000) {
  const pageSize = 1000;
  const all = [];
  try {
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const end = Math.min(maxRows - 1, offset + pageSize - 1);
      const res = await fetch(
        `${supabaseUrl}/rest/v1/${table}?select=*&order=${orderCol}.desc`,
        {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Range: `${offset}-${end}`,
            "Range-Unit": "items"
          }
        }
      );
      if (!res.ok) {
        if (offset === 0) return { ready: false, rows: [] };
        break;
      }
      const batch = await res.json();
      if (!Array.isArray(batch) || batch.length === 0) break;
      all.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { ready: true, rows: all };
  } catch {
    return { ready: all.length > 0, rows: all };
  }
}

function shortVisitorTag(personKey, displayName) {
  if (displayName && String(displayName).trim()) {
    return String(displayName).trim();
  }
  const hash = crypto.createHash("sha256").update(String(personKey)).digest("hex").slice(0, 4).toUpperCase();
  return `زائر #${hash}`;
}

function buildAnalyticsSnapshot(visitors, videoRows) {
  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const todayUtc = new Date().toISOString().slice(0, 10);

  const visitorMap = new Map();
  const devices = { mobile: 0, tablet: 0, desktop: 0, unknown: 0 };
  const subjectCounts = new Map();
  let activeToday = 0;
  let activeLast7d = 0;
  let returningVisitors = 0;
  let loggedInVisitors = 0;
  let pwaVisitors = 0;

  for (const v of visitors) {
    visitorMap.set(v.person_key, v);
    const dev = v.device_type in devices ? v.device_type : "unknown";
    devices[dev]++;
    if (v.user_id) loggedInVisitors++;
    if (v.is_pwa) pwaVisitors++;
    if ((v.visit_days || 1) >= 2) returningVisitors++;

    const lastSeenMs = Date.parse(v.last_seen_at || "") || 0;
    if (String(v.last_visit_date || "").slice(0, 10) === todayUtc || nowMs - lastSeenMs <= dayMs) {
      activeToday++;
    }
    if (nowMs - lastSeenMs <= 7 * dayMs) {
      activeLast7d++;
    }
    const sub = String(v.last_subject || "").trim().toLowerCase();
    if (sub) {
      subjectCounts.set(sub, (subjectCounts.get(sub) || 0) + 1);
    }
  }

  // Unique video viewers & per-video retention breakdown
  const uniqueVideoViewerKeys = new Set();
  const videosByViewerCount = new Map();
  const videoGroups = new Map();
  let totalVideoCompletions = 0;
  let totalVideoDownloads = 0;

  for (const row of videoRows) {
    const pk = row.person_key;
    const slug = row.video_slug;
    if (!pk || !slug) continue;

    uniqueVideoViewerKeys.add(pk);
    videosByViewerCount.set(pk, (videosByViewerCount.get(pk) || 0) + 1);
    if (row.completed) totalVideoCompletions++;
    if (row.downloaded) totalVideoDownloads++;

    let g = videoGroups.get(slug);
    if (!g) {
      g = {
        slug,
        subject_code: row.subject_code || "",
        duration_sec: Number(row.duration_sec || 0),
        uniqueViewers: 0,
        completedCount: 0,
        downloadedCount: 0,
        totalSessions: 0,
        sumMaxSec: 0,
        sumMaxPct: 0,
        sumWatchedSec: 0,
        retentionBuckets: Array(20).fill(0),
        reachBuckets: Array(20).fill(0),
        viewers: []
      };
      videoGroups.set(slug, g);
    }

    if (!g.subject_code && row.subject_code) g.subject_code = row.subject_code;
    if (Number(row.duration_sec || 0) > g.duration_sec) {
      g.duration_sec = Number(row.duration_sec || 0);
    }

    const mask = Math.max(0, Math.min(1048575, Number(row.segments_mask || 0) | 0));
    const maxSec = Number(row.max_sec || 0);
    const lastSec = Number(row.last_sec || 0);
    const maxPct = Math.max(0, Math.min(100, Number(row.max_pct || 0)));
    const watchedSec = Number(row.watched_sec || 0);

    g.uniqueViewers++;
    if (row.completed) g.completedCount++;
    if (row.downloaded) g.downloadedCount++;
    g.totalSessions += Math.max(1, Number(row.play_sessions || 1));
    g.sumMaxSec += maxSec;
    g.sumMaxPct += maxPct;
    g.sumWatchedSec += watchedSec;

    for (let b = 0; b < 20; b++) {
      if ((mask & (1 << b)) !== 0) {
        g.retentionBuckets[b]++;
      }
      if (maxPct >= b * 5 + 1 || (b === 0 && maxSec >= 1)) {
        g.reachBuckets[b]++;
      }
    }

    const vInfo = visitorMap.get(pk);
    g.viewers.push({
      personKey: pk,
      label: shortVisitorTag(pk, vInfo?.display_name),
      deviceType: vInfo?.device_type || "unknown",
      isLoggedIn: Boolean(vInfo?.user_id || String(pk).startsWith("u:")),
      maxSec: Math.round(maxSec),
      lastSec: Math.round(lastSec),
      maxPct,
      watchedSec: Math.round(watchedSec),
      segmentsMask: mask,
      completed: Boolean(row.completed),
      downloaded: Boolean(row.downloaded),
      playSessions: Math.max(1, Number(row.play_sessions || 1)),
      lastWatchedAt: row.last_watched_at || row.first_opened_at || ""
    });
  }

  const videos = Array.from(videoGroups.values())
    .map((g) => {
      const n = Math.max(1, g.uniqueViewers);
      g.viewers.sort((a, b) => (Date.parse(b.lastWatchedAt) || 0) - (Date.parse(a.lastWatchedAt) || 0));
      return {
        slug: g.slug,
        subject_code: g.subject_code,
        duration_sec: Math.round(g.duration_sec),
        uniqueViewers: g.uniqueViewers,
        completedCount: g.completedCount,
        completionRatePct: Math.round((g.completedCount / n) * 100),
        downloadedCount: g.downloadedCount,
        totalSessions: g.totalSessions,
        avgMaxSec: Math.round(g.sumMaxSec / n),
        avgMaxPct: Math.round(g.sumMaxPct / n),
        avgWatchedSec: Math.round(g.sumWatchedSec / n),
        retentionBuckets: g.retentionBuckets,
        reachBuckets: g.reachBuckets,
        viewers: g.viewers.slice(0, 60)
      };
    })
    .sort((a, b) => b.uniqueViewers - a.uniqueViewers || b.avgMaxPct - a.avgMaxPct);

  const topSubjects = Array.from(subjectCounts.entries())
    .map(([subject, count]) => ({ subject, visitors: count }))
    .sort((a, b) => b.visitors - a.visitors)
    .slice(0, 12);

  const recentVisitors = visitors.slice(0, 40).map((v) => ({
    personKey: v.person_key,
    label: shortVisitorTag(v.person_key, v.display_name),
    deviceType: v.device_type || "unknown",
    isPwa: Boolean(v.is_pwa),
    isLoggedIn: Boolean(v.user_id),
    lastSubject: v.last_subject || "",
    lastView: v.last_view || "",
    visitDays: Number(v.visit_days || 1),
    firstSeenAt: v.first_seen_at || "",
    lastSeenAt: v.last_seen_at || "",
    videosCount: videosByViewerCount.get(v.person_key) || 0
  }));

  return {
    summary: {
      totalVisitors: visitors.length,
      activeToday,
      activeLast7d,
      returningVisitors,
      loggedInVisitors,
      pwaVisitors,
      devices,
      topSubjects,
      totalVideoViewers: uniqueVideoViewerKeys.size,
      totalVideoWatches: videoRows.length,
      totalVideoCompletions,
      totalVideoDownloads
    },
    videos,
    recentVisitors
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  const { adminSecret, supabaseUrl, serviceKey, telegramReady } = getEnvConfig();
  const supabaseReady = Boolean(supabaseUrl && serviceKey);

  if (!adminSecret) {
    return res.status(503).json({
      ok: false,
      configured: false,
      supabaseReady,
      telegramReady,
      error: "لم يتم ضبط متغير ADMIN_PANEL_SECRET في إعدادات Vercel بعد."
    });
  }

  const provided = String(req.headers["x-admin-secret"] || "").trim();
  if (!isValidSecret(provided, adminSecret)) {
    return res.status(401).json({
      ok: false,
      configured: true,
      error: "رمز المشرف غير صحيح."
    });
  }

  if (!supabaseReady) {
    return res.status(503).json({
      ok: false,
      configured: true,
      supabaseReady: false,
      telegramReady,
      error: "يلزم إضافة SUPABASE_SERVICE_ROLE_KEY في Vercel وتشغيل community_submissions.sql في Supabase."
    });
  }

  if (req.method === "GET") {
    try {
      const [reports, requests, visitorsRes, videoRes] = await Promise.all([
        fetchTable(supabaseUrl, serviceKey, "content_reports", "created_at", 120),
        fetchTable(supabaseUrl, serviceKey, "subject_requests", "created_at", 120),
        fetchAllPaginated(supabaseUrl, serviceKey, "analytics_visitors", "last_seen_at", 15000),
        fetchAllPaginated(supabaseUrl, serviceKey, "analytics_video_progress", "last_watched_at", 15000)
      ]);
      const analyticsReady = visitorsRes.ready && videoRes.ready;
      return res.status(200).json({
        ok: true,
        configured: true,
        supabaseReady: true,
        telegramReady,
        analyticsReady,
        reports: Array.isArray(reports) ? reports : [],
        requests: Array.isArray(requests) ? requests : [],
        analytics: analyticsReady ? buildAnalyticsSnapshot(visitorsRes.rows, videoRes.rows) : null
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        configured: true,
        supabaseReady: false,
        telegramReady,
        error: err instanceof Error ? err.message : "تعذر قراءة البيانات من Supabase."
      });
    }
  }

  if (req.method === "PATCH") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: "Invalid JSON payload" });
      }
    }
    const table = String(body?.table || "").trim();
    const id = String(body?.id || "").trim();
    const status = String(body?.status || "").trim();
    const adminNote = String(body?.admin_note ?? "").trim().slice(0, 600);

    const allowedStatuses = VALID_TABLES[table];
    if (!allowedStatuses || !id || !allowedStatuses.has(status)) {
      return res.status(400).json({ ok: false, error: "معاملات التحديث غير صالحة." });
    }

    try {
      const patchRes = await fetch(
        `${supabaseUrl}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
            Prefer: "return=representation"
          },
          body: JSON.stringify({
            status,
            admin_note: adminNote,
            updated_at: new Date().toISOString()
          })
        }
      );

      if (!patchRes.ok) {
        const text = await patchRes.text().catch(() => "");
        return res.status(502).json({
          ok: false,
          error: `تعذر تحديث الحالة (${patchRes.status}): ${text.slice(0, 160)}`
        });
      }

      const updated = await patchRes.json().catch(() => []);
      return res.status(200).json({
        ok: true,
        record: Array.isArray(updated) ? updated[0] : updated
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : "تعذر الاتصال بقاعدة البيانات أثناء التحديث."
      });
    }
  }

  if (req.method === "DELETE") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: "Invalid JSON payload" });
      }
    }
    const table = String(body?.table || "").trim();

    // حذف سجل جهاز المشرف نفسه (سواء مجهولاً أو مدمجاً بحسابه!) والتحقق من نجاح الحذف فعلياً
    if (table === "analytics_self") {
      const visitorId = String(body?.visitor_id || "").trim();
      const userId = String(body?.user_id || "").trim();
      const keySet = new Set();
      if (visitorId && /^[a-zA-Z0-9_-]{8,64}$/.test(visitorId)) keySet.add(`v:${visitorId}`);
      if (userId && /^[0-9a-f-]{36}$/i.test(userId)) keySet.add(`u:${userId}`);
      if (keySet.size === 0) {
        return res.status(400).json({ ok: false, error: "معرّف الجهاز غير صالح." });
      }

      try {
        // ابحث أيضاً عن أي صفوف مدمجة تحمل نفس visitor_id حتى لو كان المشرف غير مسجّل الدخول حالياً
        if (visitorId && /^[a-zA-Z0-9_-]{8,64}$/.test(visitorId)) {
          const findRes = await fetch(
            `${supabaseUrl}/rest/v1/analytics_visitors?select=person_key&visitor_id=eq.${encodeURIComponent(visitorId)}`,
            { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
          );
          if (findRes.ok) {
            const matched = await findRes.json().catch(() => []);
            if (Array.isArray(matched)) {
              for (const row of matched) {
                if (row?.person_key) keySet.add(String(row.person_key));
              }
            }
          }
        }

        const keys = Array.from(keySet);
        const inList = keys.map((k) => `"${k.replace(/"/g, "")}"`).join(",");
        const [delVid, delVis] = await Promise.all([
          fetch(
            `${supabaseUrl}/rest/v1/analytics_video_progress?person_key=in.(${encodeURIComponent(inList)})`,
            { method: "DELETE", headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
          ),
          fetch(
            `${supabaseUrl}/rest/v1/analytics_visitors?person_key=in.(${encodeURIComponent(inList)})`,
            { method: "DELETE", headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
          )
        ]);
        if (!delVid.ok || !delVis.ok) {
          return res.status(502).json({
            ok: false,
            error: `تعذر حذف سجل جهازك بالكامل (${delVid.status}/${delVis.status}).`
          });
        }
        return res.status(200).json({ ok: true, purgedKeys: keys });
      } catch (err) {
        return res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : "تعذر الاتصال بقاعدة البيانات أثناء حذف سجل جهازك."
        });
      }
    }

    const id = String(body?.id || "").trim();
    if (!VALID_TABLES[table] || !id) {
      return res.status(400).json({ ok: false, error: "معاملات الحذف غير صالحة." });
    }

    try {
      const delRes = await fetch(
        `${supabaseUrl}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`
          }
        }
      );

      if (!delRes.ok) {
        const text = await delRes.text().catch(() => "");
        return res.status(502).json({
          ok: false,
          error: `تعذر حذف السجل (${delRes.status}): ${text.slice(0, 160)}`
        });
      }

      return res.status(200).json({ ok: true, deletedId: id });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : "تعذر الاتصال بقاعدة البيانات أثناء الحذف."
      });
    }
  }

  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
