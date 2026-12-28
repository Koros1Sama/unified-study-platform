// ==============================================================================
// المنصة التعليمية الموحدة — خدمة فيديوهات الشرح المتحركة + الترجمة التفاعلية
// Zero-Overhead Manifest Loader · Lazy On-Demand Kinetic Captions (~2 KB gzipped)
// ==============================================================================

import { getSlidesCdnUrl, resolveLocalAssetUrl } from "./dataService";

export interface VideoReference {
  slug: string;
  at_sec: number;
  duration_sec?: number;
  target_sec?: number;
  label_ar: string;
  kind?: "cue" | "recap";
}

export interface SlideVideoEntry {
  slug: string;
  title_ar: string;
  subtitle_ar?: string;
  duration_sec: number;
  size_mb: number;
  video_url: string;
  captions_url?: string;
  poster_url?: string;
  /** Studio v3.0 Connected Curriculum Series metadata (all optional, 100% backward-compatible) */
  series_order?: number;
  episode_code?: string;
  prerequisites?: string[];
  references?: VideoReference[];
  next_slug?: string | null;
}

export interface VideoExplainerManifest {
  version: number;
  updated_at?: string;
  /** Optional normalized video registry keyed by slug (v2 manifests avoid 10x duplication per slide!) */
  videos?: Record<string, SlideVideoEntry>;
  /** Maps subjectCode -> slideRef -> either inline SlideVideoEntry (v1) or slug string (v2) */
  subjects: Record<string, Record<string, SlideVideoEntry | string>>;
}

const WATCHED_KEY = "usp_watched_videos_v1";

export function getWatchedVideos(): Set<string> {
  try {
    const raw = localStorage.getItem(WATCHED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function markVideoWatched(slug: string): void {
  if (!slug) return;
  try {
    const set = getWatchedVideos();
    const had = set.has(slug);
    set.add(slug);
    localStorage.setItem(WATCHED_KEY, JSON.stringify(Array.from(set)));
    if (!had && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("usp-cloud-sync-dirty", { detail: { source: "video-watched" } }));
    }
  } catch {
    // ignore storage quota
  }
}

function resolveEntry(
  manifest: VideoExplainerManifest,
  raw: SlideVideoEntry | string | undefined
): SlideVideoEntry | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    return manifest.videos?.[raw] ?? null;
  }
  return raw;
}

export interface KineticCaptionCue {
  /** Start second */
  s: number;
  /** End second */
  e: number;
  /** Optional scene label */
  p?: string;
  /** Word-level timings: [word, startSec, endSec] */
  w: Array<[string, number, number]>;
}

export interface VideoChapter {
  /** Start second */
  t: number;
  /** End second */
  e: number;
  /** Short Arabic chapter title */
  title: string;
}

export interface KineticCaptionTrack {
  v: number;
  slug: string;
  dur: number;
  chapters?: VideoChapter[];
  cues: KineticCaptionCue[];
}

const OUTRO_CHAPTER_TITLE = "المنصة التعليمية الموحدة";

/**
 * Returns clean clickable video chapters from either explicit `track.chapters`
 * (exported automatically by Studio v5.5+) OR grouped consecutive `cues[].p` scene pills
 * (gives instant clickable chapters to every existing video on the platform!).
 */
export function extractVideoChapters(track: KineticCaptionTrack | null): VideoChapter[] {
  if (!track) return [];
  let raw: VideoChapter[] = [];
  if (Array.isArray(track.chapters) && track.chapters.length > 0) {
    raw = track.chapters
      .filter((c) => c && typeof c.title === "string" && c.title.trim().length > 0 && Number.isFinite(c.t))
      .map((c) => ({ t: Math.max(0, Number(c.t)), e: Math.max(0, Number(c.e ?? c.t)), title: c.title.trim() }));
  } else if (Array.isArray(track.cues) && track.cues.length > 0) {
    for (const cue of track.cues) {
      const title = (cue.p || "").trim();
      if (!title) continue;
      if (raw.length > 0 && raw[raw.length - 1].title === title) {
        raw[raw.length - 1].e = Math.max(raw[raw.length - 1].e, cue.e);
      } else {
        raw.push({ t: Math.max(0, cue.s), e: Math.max(cue.s, cue.e), title });
      }
    }
  }
  if (raw.length >= 2 && raw[raw.length - 1].title === OUTRO_CHAPTER_TITLE) {
    raw = raw.slice(0, -1);
  }
  return raw;
}

let cachedManifest: VideoExplainerManifest | null = null;
let manifestPromise: Promise<VideoExplainerManifest | null> | null = null;
const captionsCache = new Map<string, KineticCaptionTrack>();

export function getVideoVersionToken(video?: Pick<SlideVideoEntry, "duration_sec" | "size_mb"> | null): string {
  if (!video) return "";
  const dur = Math.round(Number(video.duration_sec || 0));
  const sz = Number(video.size_mb || 0).toFixed(2);
  return dur > 0 || Number(sz) > 0 ? `${dur}-${sz}` : "";
}

function appendVideoVersion(
  base: string,
  video?: Pick<SlideVideoEntry, "duration_sec" | "size_mb"> | null
): string {
  const ver = getVideoVersionToken(video);
  if (!ver || /^(data:|blob:)/i.test(base) || /[?&]v=/.test(base)) return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(ver)}`;
}

export function resolveVideoFallbackUrl(
  url?: string,
  video?: Pick<SlideVideoEntry, "duration_sec" | "size_mb"> | null
): string {
  if (!url) return "";
  const base = /^(https?:|\/\/|data:|blob:)/i.test(url) ? url : resolveLocalAssetUrl(url);
  return appendVideoVersion(base, video);
}

export function resolveVideoUrl(
  url?: string,
  video?: Pick<SlideVideoEntry, "duration_sec" | "size_mb"> | null
): string {
  if (!url) return "";
  if (/^(https?:|\/\/|data:|blob:)/i.test(url)) {
    return appendVideoVersion(url, video);
  }
  const cleanPath = url.replace(/^\/+/, "");
  const cdnUrl = getSlidesCdnUrl();
  if (
    cdnUrl &&
    cleanPath.startsWith("videos/") &&
    cleanPath !== "videos/manifest.json"
  ) {
    return appendVideoVersion(`${cdnUrl}/${cleanPath}`, video);
  }
  return appendVideoVersion(resolveLocalAssetUrl(cleanPath), video);
}

export function loadVideoExplainerManifest(
  forceRefresh = false
): Promise<VideoExplainerManifest | null> {
  if (!forceRefresh && cachedManifest) {
    return Promise.resolve(cachedManifest);
  }
  if (!forceRefresh && manifestPromise) {
    return manifestPromise;
  }

  const url = resolveLocalAssetUrl("videos/manifest.json");
  manifestPromise = fetch(url, { cache: "no-cache" })
    .then(async (res) => {
      if (!res.ok) return null;
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html")) return null;
      const data = (await res.json()) as VideoExplainerManifest;
      if (data && typeof data === "object" && data.subjects && typeof data.subjects === "object") {
        cachedManifest = data;
        return data;
      }
      return null;
    })
    .catch(() => null);

  return manifestPromise;
}

export function getSlideVideoEntry(
  manifest: VideoExplainerManifest | null,
  subjectCode: string,
  slideRef: string
): SlideVideoEntry | null {
  if (!manifest || !subjectCode || !slideRef) return null;
  const bySubject = manifest.subjects[subjectCode];
  if (!bySubject) return null;
  return resolveEntry(manifest, bySubject[slideRef]);
}

/** Lookup any live video in a subject by slug (Live-Only Guard prevents dead cross-reference links!) */
export function getVideoBySlug(
  manifest: VideoExplainerManifest | null,
  subjectCode: string,
  slug: string
): { video: SlideVideoEntry; primaryRef: string } | null {
  if (!manifest || !subjectCode || !slug) return null;
  const groups = getSubjectVideoGroups(manifest, subjectCode);
  const found = groups.find((g) => g.video.slug === slug);
  if (found) return { video: found.video, primaryRef: found.primaryRef };
  const direct = manifest.videos?.[slug];
  if (direct) return { video: direct, primaryRef: direct.episode_code || slug };
  return null;
}

export interface SubjectVideoGroup {
  video: SlideVideoEntry;
  slideRefs: string[];
  primaryRef: string;
  lectureId: string;
}

function parseSlideSortKey(ref: string): [number, number] {
  const m = ref.match(/L(\d+)-S(\d+)/i);
  if (!m) return [999, 999];
  return [Number(m[1]), Number(m[2])];
}

/**
 * Returns deduplicated list of explainer videos for a subject, grouping multiple
 * slide refs that share the same video slug (supports both v1 inline & v2 normalized manifests!).
 */
export function getSubjectVideoGroups(
  manifest: VideoExplainerManifest | null,
  subjectCode: string
): SubjectVideoGroup[] {
  if (!manifest || !subjectCode) return [];
  const bySubject = manifest.subjects[subjectCode];
  if (!bySubject) return [];

  const bySlug = new Map<string, { video: SlideVideoEntry; refs: string[] }>();
  for (const [ref, raw] of Object.entries(bySubject)) {
    const entry = resolveEntry(manifest, raw);
    if (!entry?.slug) continue;
    const existing = bySlug.get(entry.slug);
    if (existing) {
      existing.refs.push(ref);
    } else {
      bySlug.set(entry.slug, { video: entry, refs: [ref] });
    }
  }

  const groups: SubjectVideoGroup[] = [];
  for (const { video, refs } of bySlug.values()) {
    refs.sort((a, b) => {
      const [al, as] = parseSlideSortKey(a);
      const [bl, bs] = parseSlideSortKey(b);
      return al !== bl ? al - bl : as - bs;
    });
    const primaryRef = refs[0];
    const lecMatch = primaryRef.match(/^(L\d+)/i);
    groups.push({
      video,
      slideRefs: refs,
      primaryRef,
      lectureId: lecMatch ? lecMatch[1].toUpperCase() : "L1",
    });
  }

  groups.sort((a, b) => {
    const ao = a.video.series_order;
    const bo = b.video.series_order;
    if (typeof ao === "number" && typeof bo === "number" && ao !== bo) {
      return ao - bo;
    }
    const [al, as] = parseSlideSortKey(a.primaryRef);
    const [bl, bs] = parseSlideSortKey(b.primaryRef);
    return al !== bl ? al - bl : as - bs;
  });

  return groups;
}

async function fetchCaptionTrack(url: string): Promise<KineticCaptionTrack | null> {
  const isCrossOrigin =
    typeof window !== "undefined" &&
    /^https?:/i.test(url) &&
    new URL(url, window.location.href).origin !== window.location.origin;

  const res = await fetch(
    url,
    isCrossOrigin ? { mode: "cors", credentials: "omit" } : undefined
  );
  if (!res.ok) return null;
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) return null;
  const data = (await res.json()) as KineticCaptionTrack;
  return data && Array.isArray(data.cues) ? data : null;
}

/**
 * Lazily fetches the tiny (~2-3 KB gzipped) word-timed captions JSON ONLY when
 * the user turns captions ON — zero bandwidth overhead when captions remain off.
 */
export async function loadKineticCaptions(
  captionsUrl?: string,
  video?: Pick<SlideVideoEntry, "duration_sec" | "size_mb"> | null
): Promise<KineticCaptionTrack | null> {
  if (!captionsUrl) return null;
  const resolved = resolveVideoUrl(captionsUrl, video);
  if (!resolved) return null;
  const hit = captionsCache.get(resolved);
  if (hit) return hit;

  try {
    const primary = await fetchCaptionTrack(resolved);
    if (primary) {
      captionsCache.set(resolved, primary);
      return primary;
    }
  } catch {
    // Fall through to local fallback when R2 CDN is unreachable
  }

  const fallback = resolveVideoFallbackUrl(captionsUrl, video);
  if (fallback && fallback !== resolved) {
    try {
      const localTrack = await fetchCaptionTrack(fallback);
      if (localTrack) {
        captionsCache.set(resolved, localTrack);
        return localTrack;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function formatDurationCompact(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
