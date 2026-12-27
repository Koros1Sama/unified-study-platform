// ==============================================================================
// المنصة التعليمية الموحدة — خدمة الإحصائيات بدون تكرار + تتبع تقدّم الفيديوهات
// Persistent Visitor Identity (localStorage + Cookie + IndexedDB) · Zero Repeats
// Ultra-Lean Metered-Net Pings (~220 B) · 20-Slice Video Watch Heatmap · Auto-Resume
// ==============================================================================

import type { User } from "@supabase/supabase-js";
import { getUserDisplayName } from "./authSyncService";

const VISITOR_STORAGE_KEY = "usp_vid_v1";
const VISITOR_COOKIE_NAME = "usp_vid_v1";
const EXCLUDE_SELF_KEY = "usp_analytics_exclude_me_v1";
const SESSION_VISIT_KEY = "usp_analytics_visit_sent_v1";
const VIDEO_RESUME_KEY = "usp_video_resume_v1";

const IDB_NAME = "usp_identity_v1";
const IDB_STORE = "kv";

export interface LocalVideoResumeEntry {
  lastSec: number;
  maxSec: number;
  durationSec: number;
  segmentsMask: number;
  updatedAt: number;
}

export interface AnalyticsVideoViewerRow {
  personKey: string;
  label: string;
  deviceType: "mobile" | "tablet" | "desktop" | "unknown";
  isLoggedIn: boolean;
  maxSec: number;
  lastSec: number;
  maxPct: number;
  watchedSec: number;
  segmentsMask: number;
  completed: boolean;
  downloaded: boolean;
  playSessions: number;
  lastWatchedAt: string;
}

export interface AnalyticsVideoStat {
  slug: string;
  subject_code: string;
  duration_sec: number;
  uniqueViewers: number;
  completedCount: number;
  completionRatePct: number;
  downloadedCount: number;
  totalSessions: number;
  avgMaxSec: number;
  avgMaxPct: number;
  avgWatchedSec: number;
  retentionBuckets: number[];
  reachBuckets: number[];
  viewers: AnalyticsVideoViewerRow[];
}

export interface AnalyticsRecentVisitor {
  personKey: string;
  label: string;
  deviceType: "mobile" | "tablet" | "desktop" | "unknown";
  isPwa: boolean;
  isLoggedIn: boolean;
  lastSubject: string;
  lastView: string;
  visitDays: number;
  firstSeenAt: string;
  lastSeenAt: string;
  videosCount: number;
}

export interface AdminAnalyticsSnapshot {
  summary: {
    totalVisitors: number;
    activeToday: number;
    activeLast7d: number;
    returningVisitors: number;
    loggedInVisitors: number;
    pwaVisitors: number;
    devices: { mobile: number; tablet: number; desktop: number; unknown: number };
    topSubjects: Array<{ subject: string; visitors: number }>;
    totalVideoViewers: number;
    totalVideoWatches: number;
    totalVideoCompletions: number;
    totalVideoDownloads: number;
  };
  videos: AnalyticsVideoStat[];
  recentVisitors: AnalyticsRecentVisitor[];
}

function generateVisitorId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().replace(/-/g, "");
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    // fallback below
  }
  return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function readCookie(name: string): string | null {
  try {
    const parts = (document.cookie || "").split(";");
    for (const part of parts) {
      const [k, ...rest] = part.trim().split("=");
      if (k === name) {
        const val = decodeURIComponent(rest.join("=")).trim();
        if (/^[a-zA-Z0-9_-]{8,64}$/.test(val)) return val;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCookie(name: string, val: string): void {
  try {
    document.cookie = `${name}=${encodeURIComponent(val)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // ignore
  }
}

function openIdentityDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbVisitorId(): Promise<string | null> {
  const db = await openIdentityDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(VISITOR_STORAGE_KEY);
      req.onsuccess = () => {
        const val = typeof req.result === "string" ? req.result : null;
        resolve(val && /^[a-zA-Z0-9_-]{8,64}$/.test(val) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbVisitorId(id: string): Promise<void> {
  const db = await openIdentityDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(id, VISITOR_STORAGE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

let cachedVisitorId: string | null = null;
let visitorInitPromise: Promise<string> | null = null;

/**
 * Returns one stable persistent visitor_id for this browser/device across localStorage,
 * first-party cookie, and IndexedDB so refreshes or partial clears NEVER duplicate counts.
 */
export function getVisitorIdSync(): string {
  if (cachedVisitorId) return cachedVisitorId;
  try {
    const ls = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (ls && /^[a-zA-Z0-9_-]{8,64}$/.test(ls)) {
      cachedVisitorId = ls;
      writeCookie(VISITOR_COOKIE_NAME, ls);
      return ls;
    }
  } catch {
    // ignore
  }
  const ck = readCookie(VISITOR_COOKIE_NAME);
  if (ck) {
    cachedVisitorId = ck;
    try {
      localStorage.setItem(VISITOR_STORAGE_KEY, ck);
    } catch {
      // ignore
    }
    return ck;
  }
  const fresh = generateVisitorId();
  cachedVisitorId = fresh;
  try {
    localStorage.setItem(VISITOR_STORAGE_KEY, fresh);
  } catch {
    // ignore
  }
  writeCookie(VISITOR_COOKIE_NAME, fresh);
  void writeIdbVisitorId(fresh);
  return fresh;
}

export async function ensureStableVisitorId(): Promise<string> {
  if (visitorInitPromise) return visitorInitPromise;
  visitorInitPromise = (async () => {
    try {
      const ls = localStorage.getItem(VISITOR_STORAGE_KEY);
      if (ls && /^[a-zA-Z0-9_-]{8,64}$/.test(ls)) {
        cachedVisitorId = ls;
        writeCookie(VISITOR_COOKIE_NAME, ls);
        void writeIdbVisitorId(ls);
        return ls;
      }
    } catch {
      // ignore
    }
    const ck = readCookie(VISITOR_COOKIE_NAME);
    if (ck) {
      cachedVisitorId = ck;
      try {
        localStorage.setItem(VISITOR_STORAGE_KEY, ck);
      } catch {
        // ignore
      }
      void writeIdbVisitorId(ck);
      return ck;
    }
    const idb = await readIdbVisitorId();
    if (idb) {
      cachedVisitorId = idb;
      try {
        localStorage.setItem(VISITOR_STORAGE_KEY, idb);
      } catch {
        // ignore
      }
      writeCookie(VISITOR_COOKIE_NAME, idb);
      return idb;
    }
    return getVisitorIdSync();
  })();
  return visitorInitPromise;
}

export function isAnalyticsExcluded(): boolean {
  try {
    return localStorage.getItem(EXCLUDE_SELF_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAnalyticsExcluded(excluded: boolean): void {
  try {
    if (excluded) {
      localStorage.setItem(EXCLUDE_SELF_KEY, "1");
    } else {
      localStorage.removeItem(EXCLUDE_SELF_KEY);
    }
  } catch {
    // ignore
  }
}

export function detectClientDeviceType(): "mobile" | "tablet" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/ipad|tablet|playbook|silk/i.test(ua)) return "tablet";
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  if (typeof window !== "undefined" && window.innerWidth <= 680) return "mobile";
  return "desktop";
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: minimal-ui)")?.matches ||
    Boolean(nav.standalone)
  );
}

// ==============================================================================
// Local Video Resume Store (Instant Resume + Offline Progress + Cloud Sync Ready)
// ==============================================================================
export function getAllVideoResumePositions(): Record<string, LocalVideoResumeEntry> {
  try {
    const raw = localStorage.getItem(VIDEO_RESUME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, LocalVideoResumeEntry>) : {};
  } catch {
    return {};
  }
}

export function getVideoResumePosition(slug: string): LocalVideoResumeEntry | null {
  if (!slug) return null;
  const all = getAllVideoResumePositions();
  return all[slug] || null;
}

export function saveVideoResumePosition(
  slug: string,
  entry: Partial<LocalVideoResumeEntry> & { lastSec: number; durationSec: number }
): LocalVideoResumeEntry {
  const all = getAllVideoResumePositions();
  const prev = all[slug];
  const dur = Math.max(entry.durationSec || 0, prev?.durationSec || 0);
  const lastSec = Math.max(0, dur > 0 ? Math.min(dur, entry.lastSec) : entry.lastSec);
  const maxSec = Math.max(prev?.maxSec || 0, entry.maxSec ?? lastSec, lastSec);
  const segmentsMask = ((prev?.segmentsMask || 0) | (entry.segmentsMask || 0)) & 0xfffff;
  const merged: LocalVideoResumeEntry = {
    lastSec: Math.round(lastSec * 10) / 10,
    maxSec: Math.round(maxSec * 10) / 10,
    durationSec: Math.round(dur),
    segmentsMask,
    updatedAt: Date.now()
  };
  all[slug] = merged;
  try {
    localStorage.setItem(VIDEO_RESUME_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota
  }
  return merged;
}

export function mergeVideoResumeMaps(
  localMap: Record<string, LocalVideoResumeEntry> | undefined,
  remoteMap: Record<string, LocalVideoResumeEntry> | undefined
): Record<string, LocalVideoResumeEntry> {
  const out: Record<string, LocalVideoResumeEntry> = {};
  const slugs = new Set([...Object.keys(localMap || {}), ...Object.keys(remoteMap || {})]);
  for (const slug of slugs) {
    const l = localMap?.[slug];
    const r = remoteMap?.[slug];
    if (!l && r) {
      out[slug] = r;
    } else if (l && !r) {
      out[slug] = l;
    } else if (l && r) {
      const lTime = l.updatedAt || 0;
      const rTime = r.updatedAt || 0;
      out[slug] = {
        lastSec: rTime > lTime ? r.lastSec : l.lastSec,
        maxSec: Math.max(l.maxSec || 0, r.maxSec || 0),
        durationSec: Math.max(l.durationSec || 0, r.durationSec || 0),
        segmentsMask: ((l.segmentsMask || 0) | (r.segmentsMask || 0)) & 0xfffff,
        updatedAt: Math.max(lTime, rTime)
      };
    }
  }
  return out;
}

export function writeAllVideoResumePositions(map: Record<string, LocalVideoResumeEntry>): void {
  try {
    localStorage.setItem(VIDEO_RESUME_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

// ==============================================================================
// Transport: Vercel /api/analytics (with sendBeacon on exit) + GitHub Pages RPC Fallback
// ==============================================================================
let apiSupportedHint: boolean | null = null;

async function sendAnalyticsPayload(
  payload: Record<string, unknown>,
  useBeacon = false
): Promise<void> {
  if (typeof window === "undefined") return;
  if (isAnalyticsExcluded()) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const json = JSON.stringify(payload);

  // Use sendBeacon on page unload / tab hide so zero progress is lost on mobile!
  if (useBeacon && apiSupportedHint !== false && typeof navigator.sendBeacon === "function") {
    try {
      const blob = new Blob([json], { type: "text/plain;charset=UTF-8" });
      if (navigator.sendBeacon("/api/analytics", blob)) {
        return;
      }
    } catch {
      // fall through
    }
  }

  // Try same-origin Vercel API first unless we already learned this is a static host (GH Pages)
  if (apiSupportedHint !== false) {
    try {
      const res = await fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: json,
        keepalive: useBeacon
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ct.includes("application/json")) {
        apiSupportedHint = true;
        return;
      }
      if (res.status === 404 || res.status === 405 || !ct.includes("application/json")) {
        apiSupportedHint = false;
      } else {
        return;
      }
    } catch {
      // Network hiccup or offline — do not spam console
      if (apiSupportedHint === true) return;
    }
  }

  // Static-host fallback (GitHub Pages): call atomic SECURITY DEFINER Supabase RPC directly
  try {
    const { isSupabaseConfigured, supabase } = await import("./supabase");
    if (!isSupabaseConfigured || !supabase) return;
    if (payload.kind === "visit") {
      await supabase.rpc("record_site_visit", {
        p_visitor_id: payload.visitor_id,
        p_user_id: payload.user_id || null,
        p_display_name: payload.display_name || "",
        p_subject: payload.subject || "",
        p_view: payload.view || "",
        p_device_type: payload.device_type || "unknown",
        p_is_pwa: Boolean(payload.is_pwa),
        p_origin_host: payload.origin_host || ""
      });
    } else if (payload.kind === "video") {
      await supabase.rpc("record_video_progress", {
        p_visitor_id: payload.visitor_id,
        p_user_id: payload.user_id || null,
        p_video_slug: payload.video_slug,
        p_subject_code: payload.subject_code || "",
        p_duration_sec: Number(payload.duration_sec || 0),
        p_current_sec: Number(payload.current_sec || 0),
        p_max_sec: Number(payload.max_sec || 0),
        p_segments_mask: Number(payload.segments_mask || 0),
        p_downloaded: Boolean(payload.downloaded),
        p_is_new_open: Boolean(payload.is_new_open)
      });
    }
  } catch {
    // Analytics must NEVER break or slow down studying
  }
}

/**
 * Records a unique site visit ONCE per browser session (or once more if the user
 * logs in so anonymous `v:` history merges seamlessly into `u:` without duplicating).
 */
export async function trackSiteVisit(opts: {
  subjectCode: string;
  view: string;
  user?: User | null;
}): Promise<void> {
  if (isAnalyticsExcluded()) return;
  const userId = opts.user?.id || null;
  const sessionToken = userId ? `u:${userId}` : "anon";
  try {
    if (sessionStorage.getItem(SESSION_VISIT_KEY) === sessionToken) {
      return;
    }
  } catch {
    // ignore
  }

  const visitorId = await ensureStableVisitorId();
  try {
    sessionStorage.setItem(SESSION_VISIT_KEY, sessionToken);
  } catch {
    // ignore
  }

  await sendAnalyticsPayload({
    kind: "visit",
    visitor_id: visitorId,
    user_id: userId,
    display_name: opts.user ? getUserDisplayName(opts.user) : "",
    subject: opts.subjectCode,
    view: opts.view,
    device_type: detectClientDeviceType(),
    is_pwa: isStandaloneMode(),
    origin_host: typeof window !== "undefined" ? window.location.host : ""
  });
}

export interface VideoProgressTracker {
  onPlay: (currentSec: number, durationSec: number) => void;
  onTick: (currentSec: number, durationSec: number, isPlaying: boolean) => void;
  onSeek: (targetSec: number, durationSec: number) => void;
  onPause: (currentSec: number, durationSec: number) => void;
  onEnded: (durationSec: number) => void;
  onDownloaded: (durationSec: number) => void;
  flush: (useBeacon?: boolean) => void;
}

/**
 * Tracks exact video watch progress (furthest point, stop point, and 20-slice 5% bitmask)
 * with ultra-low metered-network overhead (throttled every 20s + pause/end/close).
 */
export function createVideoProgressTracker(opts: {
  slug: string;
  subjectCode: string;
  durationSec: number;
  userId?: string | null;
}): VideoProgressTracker {
  const prevLocal = getVideoResumePosition(opts.slug);
  let durationSec = Math.max(opts.durationSec || 0, prevLocal?.durationSec || 0);
  let currentSec = prevLocal?.lastSec || 0;
  let maxSec = prevLocal?.maxSec || 0;
  let segmentsMask = prevLocal?.segmentsMask || 0;
  let downloaded = false;
  let hasOpenedPlay = false;
  let lastTickSec: number | null = null;
  let lastLocalSaveAt = 0;
  let lastRemoteSentAt = 0;
  let lastSentMask = -1;
  let lastSentSec = -1;
  let lastSentDownloaded = false;

  const markSlice = (sec: number) => {
    if (durationSec <= 0) return;
    const idx = Math.max(0, Math.min(19, Math.floor((sec / durationSec) * 20)));
    segmentsMask |= 1 << idx;
  };

  const persistLocal = (force = false) => {
    const now = Date.now();
    if (!force && now - lastLocalSaveAt < 3000) return;
    lastLocalSaveAt = now;
    saveVideoResumePosition(opts.slug, {
      lastSec: currentSec,
      maxSec,
      durationSec,
      segmentsMask
    });
  };

  const sendRemote = (force: boolean, isNewOpen: boolean, useBeacon: boolean) => {
    const now = Date.now();
    const changedEnough =
      segmentsMask !== lastSentMask ||
      Math.abs(currentSec - lastSentSec) >= 5 ||
      (downloaded && !lastSentDownloaded);

    if (!force) {
      if (!changedEnough || now - lastRemoteSentAt < 20000) return;
    } else if (!isNewOpen && !changedEnough && lastRemoteSentAt > 0) {
      return;
    }

    lastRemoteSentAt = now;
    lastSentMask = segmentsMask;
    lastSentSec = currentSec;
    lastSentDownloaded = downloaded;

    const visitorId = getVisitorIdSync();
    void sendAnalyticsPayload(
      {
        kind: "video",
        visitor_id: visitorId,
        user_id: opts.userId || null,
        video_slug: opts.slug,
        subject_code: opts.subjectCode,
        duration_sec: durationSec,
        current_sec: Math.round(currentSec * 10) / 10,
        max_sec: Math.round(maxSec * 10) / 10,
        segments_mask: segmentsMask,
        downloaded,
        is_new_open: isNewOpen
      },
      useBeacon
    );
  };

  return {
    onPlay(cur, dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = Math.max(0, cur);
      lastTickSec = currentSec;
      markSlice(currentSec);
      const isNew = !hasOpenedPlay;
      hasOpenedPlay = true;
      persistLocal(true);
      sendRemote(true, isNew, false);
    },

    onTick(cur, dur, isPlaying) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      if (!Number.isFinite(cur) || cur < 0) return;
      currentSec = cur;
      if (isPlaying) {
        // Count as genuinely watched ONLY during continuous playback (ignore giant scrubs!)
        if (lastTickSec !== null) {
          const delta = cur - lastTickSec;
          if (delta > 0 && delta <= 2.8) {
            maxSec = Math.max(maxSec, cur);
            markSlice(cur);
          }
        } else {
          markSlice(cur);
        }
        lastTickSec = cur;
        persistLocal(false);
        sendRemote(false, false, false);
      }
    },

    onSeek(target, dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = Math.max(0, target);
      lastTickSec = currentSec;
      persistLocal(true);
    },

    onPause(cur, dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = Math.max(0, cur);
      lastTickSec = null;
      persistLocal(true);
      if (hasOpenedPlay) sendRemote(true, false, false);
    },

    onEnded(dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = durationSec;
      maxSec = durationSec;
      markSlice(durationSec);
      if (durationSec > 0) segmentsMask |= 1 << 19;
      lastTickSec = null;
      persistLocal(true);
      sendRemote(true, !hasOpenedPlay, false);
      hasOpenedPlay = true;
    },

    onDownloaded(dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      downloaded = true;
      sendRemote(true, false, false);
    },

    flush(useBeacon = false) {
      persistLocal(true);
      if (hasOpenedPlay || downloaded) {
        sendRemote(true, false, useBeacon);
      }
    }
  };
}
