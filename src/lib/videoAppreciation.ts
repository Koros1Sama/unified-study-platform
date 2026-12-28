// ==============================================================================
// المنصة التعليمية الموحدة — نظام رسالة الشكر الخاصة لمن شاهد 80% بمشاهدة حقيقية
// Strictly Anti-Scrub (20-Slice Continuous Playback Bitmask) · Shown Once/Subject
// Direct Pre-Filled Telegram (@Korossama) & WhatsApp (+967 738 314 517) Contact
// ==============================================================================

import { getAllVideoResumePositions } from "./analyticsService";
import { getSubjectVideoGroups, type VideoExplainerManifest } from "./videoExplainers";

export const OWNER_CONTACT = {
  telegramUsername: "Korossama",
  whatsappDigits: "967738314517",
  whatsappDisplay: "+967 738 314 517"
} as const;

const APPRECIATION_SEEN_KEY = "usp_video_appreciation_seen_v1";
const MIN_VIDEO_REAL_SLICES = 16; // 16 / 20 slices = 80% genuine continuous playback per video
const SUBJECT_THRESHOLD_PCT = 80; // >= 80% of subject's videos genuinely watched

export interface SubjectGenuineWatchSummary {
  subjectCode: string;
  totalVideos: number;
  genuinelyWatchedVideos: number;
  requiredVideos: number;
  overallGenuinePct: number;
  qualified: boolean;
}

/** Counts lit 5% watch slices inside a 20-bit bitmask (0..20). */
export function popcount20(mask: number): number {
  let n = Math.max(0, Math.min(0xfffff, Math.trunc(mask || 0)));
  let count = 0;
  while (n > 0) {
    n &= n - 1;
    count++;
  }
  return count;
}

/**
 * Evaluates whether a student has GENUINELY watched >= 80% of a subject's videos
 * using only verified continuous-playback slices (immune to scrubbing to the end!).
 */
export function evaluateSubjectGenuineWatch(
  manifest: VideoExplainerManifest | null,
  subjectCode: string
): SubjectGenuineWatchSummary {
  const groups = getSubjectVideoGroups(manifest, subjectCode);
  const totalVideos = groups.length;
  const requiredVideos = totalVideos > 0 ? Math.ceil(totalVideos * 0.8) : 0;

  if (totalVideos === 0) {
    return {
      subjectCode,
      totalVideos: 0,
      genuinelyWatchedVideos: 0,
      requiredVideos: 0,
      overallGenuinePct: 0,
      qualified: false
    };
  }

  const resumeMap = getAllVideoResumePositions();
  let genuinelyWatchedVideos = 0;
  let totalDurationWeight = 0;
  let watchedDurationWeight = 0;

  for (const g of groups) {
    const entry = resumeMap[g.video.slug];
    const slices = popcount20(entry?.segmentsMask || 0);
    if (slices >= MIN_VIDEO_REAL_SLICES) {
      genuinelyWatchedVideos++;
    }
    const weight = Math.max(30, g.video.duration_sec || entry?.durationSec || 60);
    totalDurationWeight += weight;
    watchedDurationWeight += (slices / 20) * weight;
  }

  const overallGenuinePct =
    totalDurationWeight > 0
      ? Math.min(100, Math.round((watchedDurationWeight / totalDurationWeight) * 100))
      : 0;

  // Qualifies if student genuinely watched >= 80% of the subject's videos (at >= 80% real slices each)
  // OR achieved >= 80% duration-weighted genuine playback across at least floor(80%) of the videos.
  const qualified =
    genuinelyWatchedVideos >= requiredVideos ||
    (overallGenuinePct >= SUBJECT_THRESHOLD_PCT &&
      genuinelyWatchedVideos >= Math.max(1, Math.floor(totalVideos * 0.8)));

  return {
    subjectCode,
    totalVideos,
    genuinelyWatchedVideos,
    requiredVideos,
    overallGenuinePct,
    qualified
  };
}

export function getAppreciationSeenSubjects(): string[] {
  try {
    const raw = localStorage.getItem(APPRECIATION_SEEN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function hasSeenAppreciationForSubject(subjectCode: string): boolean {
  if (!subjectCode) return false;
  return getAppreciationSeenSubjects().includes(subjectCode.toLowerCase());
}

export function markAppreciationSeenForSubject(subjectCode: string): void {
  if (!subjectCode) return;
  const code = subjectCode.toLowerCase();
  const list = getAppreciationSeenSubjects();
  if (!list.includes(code)) {
    list.push(code);
    try {
      localStorage.setItem(APPRECIATION_SEEN_KEY, JSON.stringify(list));
    } catch {}
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("usp-cloud-sync-dirty", { detail: { source: "video-appreciation" } })
      );
    }
  }
}

export function writeAppreciationSeenSubjects(codes: string[]): void {
  const unique = Array.from(
    new Set(codes.filter((c): c is string => typeof c === "string" && c.trim().length > 0).map((c) => c.toLowerCase()))
  );
  try {
    localStorage.setItem(APPRECIATION_SEEN_KEY, JSON.stringify(unique));
  } catch {}
}

export function clearAppreciationSeenForSubject(subjectCode: string): void {
  if (!subjectCode) return;
  const code = subjectCode.toLowerCase();
  const next = getAppreciationSeenSubjects().filter((c) => c !== code);
  writeAppreciationSeenSubjects(next);
}

export function buildOwnerFeedbackLinks(subjectName: string, genuinePct: number): {
  telegramUrl: string;
  whatsappUrl: string;
} {
  const cleanSubject = (subjectName || "المنصة").trim();
  const text = `السلام عليكم، تابعت شروحات مادة ${cleanSubject} على المنصة (${genuinePct}%) وحبيت أشاركك رأيي وملاحظاتي لتحسين الشرح:`;
  const encoded = encodeURIComponent(text);
  return {
    telegramUrl: `https://t.me/${OWNER_CONTACT.telegramUsername}?text=${encoded}`,
    whatsappUrl: `https://wa.me/${OWNER_CONTACT.whatsappDigits}?text=${encoded}`
  };
}

export function notifyVideoMilestoneCheck(subjectCode: string, reason: "ended-final" | "closed"): void {
  if (typeof window === "undefined" || !subjectCode) return;
  window.dispatchEvent(
    new CustomEvent("usp-video-milestone-check", {
      detail: { subjectCode, reason }
    })
  );
}
