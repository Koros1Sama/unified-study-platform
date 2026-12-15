// ==============================================================================
// المنصة التعليمية الموحدة — خدمة فيديوهات الشرح المتحركة + الترجمة التفاعلية
// Zero-Overhead Manifest Loader · Lazy On-Demand Kinetic Captions (~2 KB gzipped)
// ==============================================================================

import { resolveLocalAssetUrl } from "./dataService";

export interface SlideVideoEntry {
  slug: string;
  title_ar: string;
  subtitle_ar?: string;
  duration_sec: number;
  size_mb: number;
  video_url: string;
  captions_url?: string;
  poster_url?: string;
}

export interface VideoExplainerManifest {
  version: number;
  updated_at?: string;
  subjects: Record<string, Record<string, SlideVideoEntry>>;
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

export interface KineticCaptionTrack {
  v: number;
  slug: string;
  dur: number;
  cues: KineticCaptionCue[];
}

let cachedManifest: VideoExplainerManifest | null = null;
let manifestPromise: Promise<VideoExplainerManifest | null> | null = null;
const captionsCache = new Map<string, KineticCaptionTrack>();

export function resolveVideoUrl(url?: string): string {
  if (!url) return "";
  if (/^(https?:|\/\/|data:|blob:)/i.test(url)) return url;
  return resolveLocalAssetUrl(url);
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
  return bySubject[slideRef] ?? null;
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
 * slide refs that share the same video slug (e.g. L6-S019..S021 -> pm-l6-cpm).
 */
export function getSubjectVideoGroups(
  manifest: VideoExplainerManifest | null,
  subjectCode: string
): SubjectVideoGroup[] {
  if (!manifest || !subjectCode) return [];
  const bySubject = manifest.subjects[subjectCode];
  if (!bySubject) return [];

  const bySlug = new Map<string, { video: SlideVideoEntry; refs: string[] }>();
  for (const [ref, entry] of Object.entries(bySubject)) {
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
    const [al, as] = parseSlideSortKey(a.primaryRef);
    const [bl, bs] = parseSlideSortKey(b.primaryRef);
    return al !== bl ? al - bl : as - bs;
  });

  return groups;
}

/**
 * Lazily fetches the tiny (~2-3 KB gzipped) word-timed captions JSON ONLY when
 * the user turns captions ON — zero bandwidth overhead when captions remain off.
 */
export async function loadKineticCaptions(
  captionsUrl?: string
): Promise<KineticCaptionTrack | null> {
  if (!captionsUrl) return null;
  const resolved = resolveVideoUrl(captionsUrl);
  if (!resolved) return null;
  const hit = captionsCache.get(resolved);
  if (hit) return hit;

  try {
    const res = await fetch(resolved);
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html")) return null;
    const data = (await res.json()) as KineticCaptionTrack;
    if (data && Array.isArray(data.cues)) {
      captionsCache.set(resolved, data);
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatDurationCompact(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
