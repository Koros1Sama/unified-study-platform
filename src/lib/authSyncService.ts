// ==============================================================================
// المنصة التعليمية الموحدة — خدمة الحساب الاختياري والمزامنة السحابية (Supabase Auth + Sync)
// 100% Optional · Lossless Local+Cloud Smart Merge · Offline Safe · Zero Nagging
// ==============================================================================

import type { User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "./supabaseLoader";
import { DataService, type FullProgressBackup } from "./dataService";
import {
  loadGradesStore,
  mergeGradesStore,
  saveGradesStore,
  type GradesStoreState
} from "./gradesStore";
import {
  getAllVideoResumePositions,
  mergeVideoResumeMaps,
  writeAllVideoResumePositions,
  type LocalVideoResumeEntry
} from "./analyticsService";
import { getWatchedVideos, markVideoWatched } from "./videoExplainers";
import {
  getAppreciationSeenSubjects,
  writeAppreciationSeenSubjects
} from "./videoAppreciation";
import type { UserStudyProgress } from "../types";

export interface CloudSyncPayload extends FullProgressBackup {
  grades_store?: GradesStoreState;
  watched_videos?: string[];
  video_resume?: Record<string, LocalVideoResumeEntry>;
  appreciation_shown?: string[];
}

export type CloudSyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

export interface CloudSyncSummary {
  answeredCount: number;
  bookmarksCount: number;
  seenSlidesCount: number;
  gradedCoursesCount: number;
  syncedAt: string;
}

export function isCloudAuthReady(): boolean {
  return isSupabaseConfigured;
}

export function getUserDisplayName(user: User | null): string {
  if (!user) return "";
  const metaName =
    typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name.trim()
        : "";
  if (metaName) return metaName;
  const email = user.email || "";
  return email.includes("@") ? email.split("@")[0] : "طالب";
}

export function getUserInitials(user: User | null): string {
  const name = getUserDisplayName(user).trim();
  if (!name) return "؟";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function translateAuthError(error: unknown): string {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message || "")
      : String(error || "");
  const msg = raw.toLowerCase();

  if (msg.includes("invalid login credentials")) {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "هذا البريد الإلكتروني مسجّل مسبقاً — جرّب تسجيل الدخول بدلاً من ذلك.";
  }
  if (msg.includes("password should be at least")) {
    return "كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.";
  }
  if (msg.includes("invalid email") || msg.includes("unable to validate email")) {
    return "صيغة البريد الإلكتروني غير صحيحة.";
  }
  if (msg.includes("email not confirmed")) {
    return "الحساب بانتظار تأكيد البريد الإلكتروني — راجع بريدك الوارد.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests") || msg.includes("for security purposes")) {
    return "تم إرسال طلبات كثيرة مؤقتاً — انتظر لحظة ثم حاول مجدداً.";
  }
  if (msg.includes("failed to fetch") || msg.includes("network") || msg.includes("fetch")) {
    return "تعذر الاتصال بالخادم — تحقق من اتصال الإنترنت (بياناتك المحلية محفوظة بأمان).";
  }
  return raw || "حدث خطأ غير متوقع — حاول مرة أخرى.";
}

function mergeStringArrays(a?: string[], b?: string[]): string[] {
  const set = new Set<string>();
  for (const item of a || []) if (typeof item === "string" && item.trim()) set.add(item);
  for (const item of b || []) if (typeof item === "string" && item.trim()) set.add(item);
  return Array.from(set);
}

function mergeSubjectProgress(
  local: UserStudyProgress | undefined,
  remote: UserStudyProgress | undefined,
  subjectCode: string
): UserStudyProgress {
  if (!local && remote) return { ...remote, subject_code: subjectCode };
  if (local && !remote) return { ...local, subject_code: subjectCode };
  const l = local!;
  const r = remote!;

  // دمج إجابات الأسئلة بالاحتفاظ بأحدث إجابة لكل سؤال
  const answered: UserStudyProgress["answered_questions"] = { ...(l.answered_questions || {}) };
  for (const [qId, rEntry] of Object.entries(r.answered_questions || {})) {
    const lEntry = answered[qId];
    if (!lEntry) {
      answered[qId] = rEntry;
    } else {
      const lt = Date.parse(lEntry.answered_at || "") || 0;
      const rt = Date.parse(rEntry.answered_at || "") || 0;
      if (rt > lt) answered[qId] = rEntry;
    }
  }

  // دمج العلامات المرجعية الملونة
  const bookmarks: Record<string, string[]> = {};
  const allBmKeys = new Set([
    ...Object.keys(l.bookmarks || {}),
    ...Object.keys(r.bookmarks || {})
  ]);
  for (const qId of allBmKeys) {
    const merged = mergeStringArrays(l.bookmarks?.[qId], r.bookmarks?.[qId]);
    if (merged.length > 0) bookmarks[qId] = merged;
  }

  // دمج سجل الامتحانات بدون تكرار
  const examMap = new Map<string, UserStudyProgress["exam_history"][number]>();
  for (const item of [...(l.exam_history || []), ...(r.exam_history || [])]) {
    const key = `${item.date}|${item.score}|${item.total}|${item.mode}`;
    if (!examMap.has(key)) examMap.set(key, item);
  }
  const examHistory = Array.from(examMap.values()).sort(
    (a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0)
  );

  const lt = Date.parse(l.updated_at || "") || 0;
  const rt = Date.parse(r.updated_at || "") || 0;

  return {
    subject_code: subjectCode,
    memorized_tables: mergeStringArrays(l.memorized_tables, r.memorized_tables),
    answered_questions: answered,
    bookmarks,
    exam_history: examHistory,
    reviewed_sections: mergeStringArrays(l.reviewed_sections, r.reviewed_sections),
    reviewed_parts: mergeStringArrays(l.reviewed_parts, r.reviewed_parts),
    reviewed_capsules: mergeStringArrays(l.reviewed_capsules, r.reviewed_capsules),
    mastered_definitions: mergeStringArrays(l.mastered_definitions, r.mastered_definitions),
    flagged_questions: mergeStringArrays(l.flagged_questions, r.flagged_questions),
    last_visited_view: rt > lt ? r.last_visited_view || l.last_visited_view : l.last_visited_view || r.last_visited_view,
    last_visited_slide: rt > lt ? r.last_visited_slide || l.last_visited_slide : l.last_visited_slide || r.last_visited_slide,
    updated_at: new Date(Math.max(lt, rt, Date.now())).toISOString()
  };
}

function mergeCloudPayloads(
  local: CloudSyncPayload,
  remote: Partial<CloudSyncPayload> | null | undefined
): CloudSyncPayload {
  if (!remote || typeof remote !== "object") return local;

  const subjectCodes = new Set([
    ...Object.keys(local.subjects || {}),
    ...Object.keys(remote.subjects || {})
  ]);
  const subjects: Record<string, UserStudyProgress> = {};
  for (const code of subjectCodes) {
    subjects[code] = mergeSubjectProgress(local.subjects?.[code], remote.subjects?.[code], code);
  }

  const seenCodes = new Set([
    ...Object.keys(local.seen_slides || {}),
    ...Object.keys(remote.seen_slides || {})
  ]);
  const seenSlides: Record<string, string[]> = {};
  for (const code of seenCodes) {
    const merged = mergeStringArrays(local.seen_slides?.[code], remote.seen_slides?.[code]);
    if (merged.length > 0) seenSlides[code] = merged;
  }

  const localTs = Date.parse(local.exported_at || "") || 0;
  const remoteTs = Date.parse(remote.exported_at || "") || 0;
  const preferences: Record<string, string> =
    remoteTs > localTs
      ? { ...(local.preferences || {}), ...(remote.preferences || {}) }
      : { ...(remote.preferences || {}), ...(local.preferences || {}) };

  const localGrades = local.grades_store || loadGradesStore();
  const mergedGrades = mergeGradesStore(localGrades, remote.grades_store);
  const mergedWatchedVideos = mergeStringArrays(local.watched_videos, remote.watched_videos);
  const mergedVideoResume = mergeVideoResumeMaps(local.video_resume, remote.video_resume);
  const mergedAppreciation = mergeStringArrays(local.appreciation_shown, remote.appreciation_shown);

  return {
    backup_version: 5,
    exported_at: new Date().toISOString(),
    subjects,
    seen_slides: seenSlides,
    preferences,
    grades_store: mergedGrades,
    watched_videos: mergedWatchedVideos,
    video_resume: mergedVideoResume,
    appreciation_shown: mergedAppreciation
  };
}

export function computeSyncSummary(payload: CloudSyncPayload, syncedAt: string): CloudSyncSummary {
  let answeredCount = 0;
  let bookmarksCount = 0;
  for (const sub of Object.values(payload.subjects || {})) {
    answeredCount += Object.keys(sub.answered_questions || {}).length;
    bookmarksCount += Object.keys(sub.bookmarks || {}).length;
  }
  let seenSlidesCount = 0;
  for (const list of Object.values(payload.seen_slides || {})) {
    seenSlidesCount += list.length;
  }
  const gradedCoursesCount = Object.values(payload.grades_store?.grades || {}).filter(
    (g) => g && (g.total !== null || g.work !== null || g.final !== null)
  ).length;

  return {
    answeredCount,
    bookmarksCount,
    seenSlidesCount,
    gradedCoursesCount,
    syncedAt
  };
}

let lastPushedFingerprint = "";

function computePayloadFingerprint(snapshot: CloudSyncPayload): string {
  const { exported_at: _ignore, ...rest } = snapshot;
  return JSON.stringify(rest);
}

export const AuthSyncService = {
  async buildLocalSnapshot(): Promise<CloudSyncPayload> {
    const base = await DataService.exportAllProgress();
    const gradesStore = loadGradesStore();
    return {
      ...base,
      backup_version: 5,
      grades_store: gradesStore,
      watched_videos: Array.from(getWatchedVideos()),
      video_resume: getAllVideoResumePositions(),
      appreciation_shown: getAppreciationSeenSubjects()
    };
  },

  async pushLocalSnapshot(user: User, force = false): Promise<CloudSyncSummary | null> {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("المزامنة السحابية غير مفعّلة في هذا البناء.");
    const snapshot = await this.buildLocalSnapshot();
    const fp = computePayloadFingerprint(snapshot);
    if (!force && fp === lastPushedFingerprint) {
      // Zero redundant bandwidth on metered connections when nothing actually changed!
      return null;
    }
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from("user_cloud_sync").upsert(
      {
        user_id: user.id,
        display_name: getUserDisplayName(user),
        payload: snapshot,
        updated_at: nowIso
      },
      { onConflict: "user_id" }
    );
    if (error) throw error;
    lastPushedFingerprint = fp;
    return computeSyncSummary(snapshot, nowIso);
  },

  async pullAndMerge(
    user: User,
    activeSubjectCode: string
  ): Promise<{
    summary: CloudSyncSummary;
    activeProgress: UserStudyProgress;
    restoredPreferences: Record<string, string>;
    mergedPayload: CloudSyncPayload;
  }> {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("المزامنة السحابية غير مفعّلة في هذا البناء.");

    const localSnapshot = await this.buildLocalSnapshot();
    const { data, error } = await supabase
      .from("user_cloud_sync")
      .select("payload, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    const remotePayload =
      data && data.payload && typeof data.payload === "object"
        ? (data.payload as Partial<CloudSyncPayload>)
        : null;

    const merged = mergeCloudPayloads(localSnapshot, remotePayload);

    // كتابة النسخة المدمجة محلياً (Dexie + localStorage) بدون إطلاق دورة مزامنة مكررة
    let activeProgress: UserStudyProgress;
    let restoredPreferences: Record<string, string> = {};

    const hasProgressData =
      Object.keys(merged.subjects || {}).length > 0 ||
      Object.keys(merged.seen_slides || {}).length > 0 ||
      Object.keys(merged.preferences || {}).length > 0;

    if (hasProgressData) {
      const res = await DataService.importProgressBackup(merged, activeSubjectCode);
      activeProgress = res.activeProgress;
      restoredPreferences = res.restoredPreferences;
    } else {
      activeProgress = await DataService.getUserProgress(activeSubjectCode);
    }

    if (merged.grades_store) {
      saveGradesStore(merged.grades_store, false);
    }
    if (Array.isArray(merged.watched_videos)) {
      for (const slug of merged.watched_videos) markVideoWatched(slug);
    }
    if (merged.video_resume) {
      writeAllVideoResumePositions(merged.video_resume);
    }
    if (Array.isArray(merged.appreciation_shown)) {
      writeAppreciationSeenSubjects(merged.appreciation_shown);
    }

    // رفع النسخة المدمجة للسحابة لضمان تطابق جميع الأجهزة
    const nowIso = new Date().toISOString();
    const { error: upsertErr } = await supabase.from("user_cloud_sync").upsert(
      {
        user_id: user.id,
        display_name: getUserDisplayName(user),
        payload: merged,
        updated_at: nowIso
      },
      { onConflict: "user_id" }
    );
    if (upsertErr) throw upsertErr;
    lastPushedFingerprint = computePayloadFingerprint(merged);

    return {
      summary: computeSyncSummary(merged, nowIso),
      activeProgress,
      restoredPreferences,
      mergedPayload: merged
    };
  },

  async signIn(email: string, password: string) {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("خدمة الحسابات غير متوفرة حالياً.");
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (error) throw error;
    return data.user;
  },

  async signUp(email: string, password: string, displayName?: string) {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("خدمة الحسابات غير متوفرة حالياً.");
    const cleanName = (displayName || "").trim();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: cleanName ? { display_name: cleanName } : undefined
      }
    });
    if (error) throw error;
    return data;
  },

  async resetPassword(email: string) {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("خدمة الحسابات غير متوفرة حالياً.");
    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}${window.location.pathname}#account`
        : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo
    });
    if (error) throw error;
  },

  async updateDisplayName(displayName: string) {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("خدمة الحسابات غير متوفرة حالياً.");
    const clean = displayName.trim();
    const { data, error } = await supabase.auth.updateUser({
      data: { display_name: clean }
    });
    if (error) throw error;
    return data.user;
  },

  async updatePassword(newPassword: string) {
    const supabase = await getSupabaseClient();
    if (!supabase) throw new Error("خدمة الحسابات غير متوفرة حالياً.");
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data.user;
  },

  async signOut() {
    lastPushedFingerprint = "";
    const supabase = await getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }
};
