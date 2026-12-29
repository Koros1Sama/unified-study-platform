// ==============================================================================
// المنصة التعليمية الموحدة — خدمة الإحصائيات بدون تكرار + تتبع تقدّم الفيديوهات
// Persistent Visitor Identity (LS + Cookie + IDB) · Verified JWT · Zero Repeats
// Ultra-Lean Metered-Net Pings (~220 B) · 20-Slice Video Watch Heatmap · Auto-Resume
// ==============================================================================

import type { User } from "@supabase/supabase-js";
import { getUserDisplayName } from "./authSyncService";
import {
  getSupabaseClient,
  hasStoredSupabaseSession,
  isSupabaseConfigured
} from "./supabaseLoader";

const VISITOR_STORAGE_KEY = "usp_vid_v1";
const VISITOR_COOKIE_NAME = "usp_vid_v1";
const EXCLUDE_SELF_KEY = "usp_analytics_exclude_me_v1";
const SESSION_VISIT_KEY = "usp_analytics_visit_sent_v1";
const SESSION_API_HINT_KEY = "usp_analytics_api_ok_v1";
const VIDEO_RESUME_KEY = "usp_video_resume_v1";

const IDB_NAME = "usp_identity_v1";
const IDB_STORE = "kv";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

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

// Module-level cached auth session token (updated synchronously via App / onAuthStateChange)
let cachedAuthAccessToken = "";
let cachedAuthUserId: string | null = null;
let authSessionListenerBound = false;

export function getCachedAnalyticsAuthUserId(): string | null {
  return cachedAuthUserId;
}

export function syncAnalyticsAuthSession(userId: string | null, accessToken?: string): void {
  cachedAuthUserId = userId;
  if (typeof accessToken === "string") {
    cachedAuthAccessToken = accessToken;
  } else if (!userId) {
    cachedAuthAccessToken = "";
  }
}

function ensureAuthTokenCache(): void {
  if (authSessionListenerBound || !isSupabaseConfigured || !hasStoredSupabaseSession()) return;
  authSessionListenerBound = true;
  void getSupabaseClient().then((supabase) => {
    if (!supabase) return;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        cachedAuthUserId = data.session?.user?.id ?? null;
        cachedAuthAccessToken = data.session?.access_token ?? "";
      })
      .catch(() => {});
    supabase.auth.onAuthStateChange((_ev, session) => {
      cachedAuthUserId = session?.user?.id ?? null;
      cachedAuthAccessToken = session?.access_token ?? "";
    });
  });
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
 * Synchronous read-only lookup for already-resolved visitor ID (NEVER overwrites IndexedDB
 * before ensureStableVisitorId() checks IDB — prevents iOS 7-day ITP identity loss!).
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
  } catch {}
  const ck = readCookie(VISITOR_COOKIE_NAME);
  if (ck) {
    cachedVisitorId = ck;
    try {
      localStorage.setItem(VISITOR_STORAGE_KEY, ck);
    } catch {}
    return ck;
  }
  return "";
}

export async function ensureStableVisitorId(): Promise<string> {
  if (cachedVisitorId) return cachedVisitorId;
  if (visitorInitPromise) return visitorInitPromise;
  visitorInitPromise = (async () => {
    const syncHit = getVisitorIdSync();
    if (syncHit) {
      void writeIdbVisitorId(syncHit);
      return syncHit;
    }
    const idb = await readIdbVisitorId();
    if (idb) {
      cachedVisitorId = idb;
      try {
        localStorage.setItem(VISITOR_STORAGE_KEY, idb);
      } catch {}
      writeCookie(VISITOR_COOKIE_NAME, idb);
      return idb;
    }
    const fresh = generateVisitorId();
    cachedVisitorId = fresh;
    try {
      localStorage.setItem(VISITOR_STORAGE_KEY, fresh);
    } catch {}
    writeCookie(VISITOR_COOKIE_NAME, fresh);
    void writeIdbVisitorId(fresh);
    return fresh;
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
  } catch {}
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
  // Keep maxSec strictly equal to genuine watched furthest point (never inflated by random scrub!)
  const maxSec = Math.max(prev?.maxSec || 0, entry.maxSec ?? 0);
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
  } catch {}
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
  } catch {}
}

// ==============================================================================
// Transport: Vercel /api/analytics + Static-Host Direct Keepalive Supabase RPC
// ==============================================================================
function readApiSupportedHint(): boolean | null {
  if (typeof window === "undefined") return false;
  if (/\.github\.io$/i.test(window.location.hostname)) return false;
  try {
    const v = sessionStorage.getItem(SESSION_API_HINT_KEY);
    if (v === "1") return true;
    if (v === "0") return false;
  } catch {}
  return null;
}

let apiSupportedHint: boolean | null = readApiSupportedHint();

function setApiSupportedHint(val: boolean): void {
  apiSupportedHint = val;
  try {
    sessionStorage.setItem(SESSION_API_HINT_KEY, val ? "1" : "0");
  } catch {}
}

function buildRpcRequest(payload: Record<string, unknown>): { fn: string; params: Record<string, unknown> } | null {
  if (payload.kind === "visit") {
    return {
      fn: "record_site_visit",
      params: {
        p_visitor_id: payload.visitor_id,
        p_user_id: null,
        p_display_name: payload.display_name || "",
        p_subject: payload.subject || "",
        p_view: payload.view || "",
        p_device_type: payload.device_type || "unknown",
        p_is_pwa: Boolean(payload.is_pwa),
        p_origin_host: payload.origin_host || ""
      }
    };
  }
  if (payload.kind === "video") {
    return {
      fn: "record_video_progress",
      params: {
        p_visitor_id: payload.visitor_id,
        p_user_id: null,
        p_video_slug: payload.video_slug,
        p_subject_code: payload.subject_code || "",
        p_duration_sec: Number(payload.duration_sec || 0),
        p_current_sec: Number(payload.current_sec || 0),
        p_max_sec: Number(payload.max_sec || 0),
        p_segments_mask: Number(payload.segments_mask || 0),
        p_downloaded: Boolean(payload.downloaded),
        p_is_new_open: Boolean(payload.is_new_open)
      }
    };
  }
  return null;
}

async function sendDirectSupabaseRpc(payload: Record<string, unknown>, keepalive: boolean): Promise<boolean> {
  if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  const rpcReq = buildRpcRequest(payload);
  if (!rpcReq) return false;
  const bearer = cachedAuthAccessToken || SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpcReq.fn}`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(rpcReq.params),
      keepalive
    });
    if (res.ok) return true;
    // If cached JWT expired (401), retry cleanly as anonymous with anon key
    if (res.status === 401 && cachedAuthAccessToken) {
      const retry = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpcReq.fn}`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(rpcReq.params),
        keepalive
      });
      return retry.ok;
    }
    return false;
  } catch {
    return false;
  }
}

async function sendAnalyticsPayload(
  payload: Record<string, unknown>,
  isPageUnloading = false
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (isAnalyticsExcluded()) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;

  ensureAuthTokenCache();
  const bodyObj = cachedAuthAccessToken
    ? { ...payload, access_token: cachedAuthAccessToken }
    : payload;
  const json = JSON.stringify(bodyObj);

  // Only use sendBeacon when we ALREADY verified /api/analytics exists (never black-hole on GitHub Pages!)
  if (isPageUnloading && apiSupportedHint === true && typeof navigator.sendBeacon === "function") {
    try {
      const blob = new Blob([json], { type: "text/plain;charset=UTF-8" });
      if (navigator.sendBeacon("/api/analytics", blob)) {
        return true;
      }
    } catch {}
  }

  // On page unload for static hosts (or unknown host), use keepalive fetch straight to Supabase RPC!
  if (isPageUnloading && apiSupportedHint !== true) {
    return sendDirectSupabaseRpc(payload, true);
  }

  if (apiSupportedHint !== false) {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cachedAuthAccessToken) {
        headers.Authorization = `Bearer ${cachedAuthAccessToken}`;
      }
      const res = await fetch("/api/analytics", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        keepalive: isPageUnloading
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ct.includes("application/json")) {
        setApiSupportedHint(true);
        return true;
      }
      if (res.status === 404 || res.status === 405 || !ct.includes("application/json")) {
        setApiSupportedHint(false);
      } else {
        return false;
      }
    } catch {
      if (apiSupportedHint === true) return false;
    }
  }

  return sendDirectSupabaseRpc(payload, isPageUnloading);
}

// Synchronous in-flight guard stops React 19 StrictMode / rapid re-renders from double-firing!
let inFlightVisitToken: string | null = null;

/**
 * Records a unique site visit ONCE per browser session (or once more on auth sign-in so
 * anonymous `v:` history merges cleanly into `u:` without duplicating).
 */
export async function trackSiteVisit(opts: {
  subjectCode: string;
  view: string;
  user?: User | null;
}): Promise<void> {
  if (isAnalyticsExcluded()) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  ensureAuthTokenCache();
  const userId = opts.user?.id || null;
  const sessionToken = userId ? `u:${userId}` : "anon";

  if (inFlightVisitToken === sessionToken) return;
  try {
    if (sessionStorage.getItem(SESSION_VISIT_KEY) === sessionToken) {
      return;
    }
  } catch {}

  inFlightVisitToken = sessionToken;
  try {
    const visitorId = await ensureStableVisitorId();
    const ok = await sendAnalyticsPayload({
      kind: "visit",
      visitor_id: visitorId,
      display_name: opts.user ? getUserDisplayName(opts.user) : "",
      subject: opts.subjectCode,
      view: opts.view,
      device_type: detectClientDeviceType(),
      is_pwa: isStandaloneMode(),
      origin_host: typeof window !== "undefined" ? window.location.host : ""
    });
    if (ok) {
      try {
        sessionStorage.setItem(SESSION_VISIT_KEY, sessionToken);
      } catch {}
    }
  } finally {
    if (inFlightVisitToken === sessionToken) {
      inFlightVisitToken = null;
    }
  }
}

/** Lightweight helper so card-based downloads in PipVideosView are counted in Admin Analytics too. */
export async function recordVideoDownloaded(opts: {
  slug: string;
  subjectCode: string;
  durationSec: number;
}): Promise<void> {
  if (!opts.slug || isAnalyticsExcluded()) return;
  const visitorId = await ensureStableVisitorId();
  const prev = getVideoResumePosition(opts.slug);
  await sendAnalyticsPayload({
    kind: "video",
    visitor_id: visitorId,
    video_slug: opts.slug,
    subject_code: opts.subjectCode,
    duration_sec: Math.max(opts.durationSec || 0, prev?.durationSec || 0),
    current_sec: prev?.lastSec || 0,
    max_sec: prev?.maxSec || 0,
    segments_mask: prev?.segmentsMask || 0,
    downloaded: true,
    is_new_open: false
  });
}

export interface VideoProgressTracker {
  onPlay: (currentSec: number, durationSec: number) => void;
  onTick: (currentSec: number, durationSec: number, isPlaying: boolean) => void;
  onSeek: (targetSec: number, durationSec: number) => void;
  onPause: (currentSec: number, durationSec: number) => void;
  onEnded: (durationSec: number) => void;
  onDownloaded: (durationSec: number) => void;
  flush: (isPageUnloading?: boolean) => void;
}

/**
 * Tracks exact video watch progress (furthest genuinely watched point, stop point, and
 * 20-slice 5% bitmask) with ultra-low metered-network overhead (throttled every 20s + pause/end/close).
 */
export function createVideoProgressTracker(opts: {
  slug: string;
  subjectCode: string;
  durationSec: number;
  getUserId?: () => string | null;
}): VideoProgressTracker {
  ensureAuthTokenCache();
  // Kick off async IDB check immediately without blocking
  let resolvedVisitorId = getVisitorIdSync();
  void ensureStableVisitorId().then((id) => {
    resolvedVisitorId = id;
  });

  const prevLocal = getVideoResumePosition(opts.slug);
  let durationSec = Math.max(opts.durationSec || 0, prevLocal?.durationSec || 0);
  let currentSec = prevLocal?.lastSec || 0;
  let maxSec = prevLocal?.maxSec || 0;
  let segmentsMask = prevLocal?.segmentsMask || 0;
  let downloaded = false;
  let hasOpenedPlay = false;
  let lastTickSec: number | null = null;
  let lastTickWallMs = 0;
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

  const sendRemote = (force: boolean, isNewOpen: boolean, isPageUnloading: boolean) => {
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

    const dispatch = (vid: string) => {
      if (!vid) return;
      // Keep cachedAuthUserId synced if caller supplied one
      const callerUid = opts.getUserId?.() ?? cachedAuthUserId;
      void sendAnalyticsPayload(
        {
          kind: "video",
          visitor_id: vid,
          user_id: callerUid,
          video_slug: opts.slug,
          subject_code: opts.subjectCode,
          duration_sec: durationSec,
          current_sec: Math.round(currentSec * 10) / 10,
          max_sec: Math.round(maxSec * 10) / 10,
          segments_mask: segmentsMask,
          downloaded,
          is_new_open: isNewOpen
        },
        isPageUnloading
      );
    };

    if (resolvedVisitorId) {
      dispatch(resolvedVisitorId);
    } else if (!isPageUnloading) {
      void ensureStableVisitorId().then((id) => {
        resolvedVisitorId = id;
        dispatch(id);
      });
    }
  };

  return {
    onPlay(cur, dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = Math.max(0, cur);
      lastTickSec = currentSec;
      lastTickWallMs = performance.now();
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
        const nowWall = performance.now();
        if (lastTickSec !== null) {
          const delta = cur - lastTickSec;
          const wallDeltaSec = lastTickWallMs > 0 ? (nowWall - lastTickWallMs) / 1000 : 1;
          // Allow natural playback up to 2.1x wall-clock (handles 1.5x speed + brief mobile stalls, rejects scrubs!)
          const maxLegitDelta = Math.min(8, Math.max(3.2, wallDeltaSec * 2.1));
          if (delta > 0 && delta <= maxLegitDelta) {
            maxSec = Math.max(maxSec, cur);
            // Fill any intermediate slice crossed during a brief mobile throttle
            const midSec = lastTickSec + delta * 0.5;
            markSlice(midSec);
            markSlice(cur);
          }
        } else {
          markSlice(cur);
        }
        lastTickSec = cur;
        lastTickWallMs = nowWall;
        persistLocal(false);
        sendRemote(false, false, false);
      }
    },

    onSeek(target, dur) {
      if (dur > 0) durationSec = Math.max(durationSec, dur);
      currentSec = Math.max(0, target);
      lastTickSec = currentSec;
      lastTickWallMs = performance.now();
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
      const nowWall = performance.now();
      // Only advance maxSec to full duration if user naturally played into the ending (not a 1-second scrub!)
      if (lastTickSec !== null && durationSec - lastTickSec <= Math.min(10, Math.max(4, ((nowWall - lastTickWallMs) / 1000) * 2.2))) {
        maxSec = Math.max(maxSec, durationSec);
        markSlice(durationSec);
      }
      currentSec = durationSec;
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

    flush(isPageUnloading = false) {
      persistLocal(true);
      if (hasOpenedPlay || downloaded) {
        sendRemote(true, false, isPageUnloading);
      }
    }
  };
}
