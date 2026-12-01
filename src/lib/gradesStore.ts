// ==============================================================================
// المنصة التعليمية الموحدة — محرك رصد الدرجات وحساب المعدل (Upgraded GPA Engine)
// Term 2 (Current) · Term 1 (Archived) · Cumulative · Sana'a Univ 50% Scale
// Custom Term Courses · Needed-on-Final Helper · Lossless Cloud Sync Merge
// ==============================================================================

import type { SubjectMeta } from "../types";

export interface GradeEntry {
  work: number | null;
  final: number | null;
  total: number | null;
  isDirect: boolean;
  updatedAt?: string;
}

export interface CustomGradeCourse {
  id: string;
  name_ar: string;
  name_en?: string;
  term: 1 | 2;
  isLab?: boolean;
}

export interface GradesStoreState {
  version: number;
  grades: Record<string, GradeEntry>;
  customCourses: CustomGradeCourse[];
  prefs: {
    isCollapsed: boolean;
    allBreakdownOpen: boolean;
  };
  updatedAt: string;
}

export interface GradeCourseItem {
  id: string;
  name_ar: string;
  name_en: string;
  term: 1 | 2;
  isLab?: boolean;
  isCustom?: boolean;
  isExternalLegacy?: boolean;
  externalUrl?: string;
}

export interface ScoreStanding {
  text: string;
  tier: "" | "A" | "B" | "C" | "D" | "F" | "pending";
  letter: string;
  tag: string;
  gpa4: number | null;
}

export type GpaScope = "term2" | "term1" | "all";

export const GRADES_STORE_KEY = "unified_grades_store_v1";
const LEGACY_CS3_GRADES_KEY = "cs3_user_grades_v2";
const LEGACY_CS3_PREFS_KEY = "cs3_gpa_prefs_v2";

// مواد الترم الأول الإضافية التي كانت في بوابة CS3 القديمة (للحفاظ على دقة كشف درجات الترم الأول)
export const LEGACY_TERM1_EXTRA_COURSES: GradeCourseItem[] = [
  {
    id: "ai",
    name_ar: "الذكاء الاصطناعي",
    name_en: "Artificial Intelligence",
    term: 1,
    isExternalLegacy: true,
    externalUrl: "https://ai-viewer-24.vercel.app/"
  },
  {
    id: "hci",
    name_ar: "تفاعل الإنسان مع الحاسوب",
    name_en: "Human-Computer Interaction",
    term: 1,
    isExternalLegacy: true,
    externalUrl: "https://hci-viewer.vercel.app/"
  },
  {
    id: "ap",
    name_ar: "البرمجة المتقدمة (نظري)",
    name_en: "Advanced Programming",
    term: 1,
    isExternalLegacy: true,
    externalUrl: "https://ap-viewer.vercel.app/"
  },
  {
    id: "sec_lab",
    name_ar: "معمل أمن المعلومات",
    name_en: "InfoSec Practical Lab",
    term: 1,
    isLab: true,
    isExternalLegacy: true,
    externalUrl: "https://sec-lab-viewer.vercel.app/"
  }
];

function clampScore(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Math.round(Math.max(0, Math.min(100, val)) * 10) / 10;
}

export function normalizeNumericInput(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[^0-9.]/g, "");
}

export function sanitizeGradeEntry(raw: unknown): GradeEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const work = typeof obj.work === "number" ? clampScore(obj.work) : null;
  const final = typeof obj.final === "number" ? clampScore(obj.final) : null;
  const total = typeof obj.total === "number" ? clampScore(obj.total) : null;
  const isDirect = Boolean(obj.isDirect);
  if (work === null && final === null && total === null) return null;
  return {
    work,
    final,
    total,
    isDirect,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined
  };
}

export function createEmptyGradesStore(): GradesStoreState {
  return {
    version: 1,
    grades: {},
    customCourses: [],
    prefs: {
      isCollapsed: false,
      allBreakdownOpen: false
    },
    updatedAt: new Date(0).toISOString()
  };
}

export function loadGradesStore(): GradesStoreState {
  try {
    const raw = localStorage.getItem(GRADES_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GradesStoreState>;
      const cleanGrades: Record<string, GradeEntry> = {};
      if (parsed.grades && typeof parsed.grades === "object") {
        for (const [k, v] of Object.entries(parsed.grades)) {
          const entry = sanitizeGradeEntry(v);
          if (k.trim() && entry) cleanGrades[k.trim()] = entry;
        }
      }
      const cleanCustom: CustomGradeCourse[] = Array.isArray(parsed.customCourses)
        ? parsed.customCourses
            .filter(
              (c): c is CustomGradeCourse =>
                Boolean(c && typeof c.id === "string" && typeof c.name_ar === "string" && c.name_ar.trim())
            )
            .map((c) => ({
              id: c.id.trim(),
              name_ar: c.name_ar.trim(),
              name_en: typeof c.name_en === "string" ? c.name_en.trim() : "",
              term: c.term === 1 ? 1 : 2,
              isLab: Boolean(c.isLab)
            }))
        : [];
      return {
        version: 1,
        grades: cleanGrades,
        customCourses: cleanCustom,
        prefs: {
          isCollapsed: Boolean(parsed.prefs?.isCollapsed),
          allBreakdownOpen: Boolean(parsed.prefs?.allBreakdownOpen)
        },
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString()
      };
    }

    // ترحيل تلقائي آمن من تخزين بوابة CS3 القديمة إن وُجد على نفس المتصفح
    const legacyRaw = localStorage.getItem(LEGACY_CS3_GRADES_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as Record<string, unknown>;
      const cleanGrades: Record<string, GradeEntry> = {};
      for (const [k, v] of Object.entries(legacyParsed || {})) {
        const entry = sanitizeGradeEntry(v);
        if (k.trim() && entry) cleanGrades[k.trim()] = entry;
      }
      let prefs = { isCollapsed: false, allBreakdownOpen: false };
      try {
        const lp = JSON.parse(localStorage.getItem(LEGACY_CS3_PREFS_KEY) || "{}");
        prefs = {
          isCollapsed: Boolean(lp.isCollapsed),
          allBreakdownOpen: Boolean(lp.allBreakdownOpen)
        };
      } catch {}
      const migrated: GradesStoreState = {
        version: 1,
        grades: cleanGrades,
        customCourses: [],
        prefs,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(GRADES_STORE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // تجاهل أخطاء التخزين
  }
  return createEmptyGradesStore();
}

export function saveGradesStore(state: GradesStoreState, notifyCloud = true): GradesStoreState {
  const stamped: GradesStoreState = {
    ...state,
    version: 1,
    updatedAt: new Date().toISOString()
  };
  try {
    localStorage.setItem(GRADES_STORE_KEY, JSON.stringify(stamped));
  } catch {
    // تجاهل امتلاء التخزين
  }
  if (notifyCloud && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("usp-cloud-sync-dirty", { detail: { source: "grades" } }));
  }
  return stamped;
}

export function mergeGradesStore(
  local: GradesStoreState,
  remote?: Partial<GradesStoreState> | null
): GradesStoreState {
  if (!remote || typeof remote !== "object") return local;

  const mergedGrades: Record<string, GradeEntry> = { ...local.grades };
  if (remote.grades && typeof remote.grades === "object") {
    for (const [id, rawEntry] of Object.entries(remote.grades)) {
      const remoteEntry = sanitizeGradeEntry(rawEntry);
      if (!remoteEntry) continue;
      const localEntry = mergedGrades[id];
      if (!localEntry) {
        mergedGrades[id] = remoteEntry;
      } else {
        const localTime = Date.parse(localEntry.updatedAt || local.updatedAt || "") || 0;
        const remoteTime = Date.parse(remoteEntry.updatedAt || remote.updatedAt || "") || 0;
        if (remoteTime > localTime) {
          mergedGrades[id] = remoteEntry;
        }
      }
    }
  }

  const customMap = new Map<string, CustomGradeCourse>();
  for (const c of local.customCourses) customMap.set(c.id, c);
  if (Array.isArray(remote.customCourses)) {
    for (const c of remote.customCourses) {
      if (c && typeof c.id === "string" && typeof c.name_ar === "string" && c.name_ar.trim()) {
        if (!customMap.has(c.id)) {
          customMap.set(c.id, {
            id: c.id.trim(),
            name_ar: c.name_ar.trim(),
            name_en: typeof c.name_en === "string" ? c.name_en.trim() : "",
            term: c.term === 1 ? 1 : 2,
            isLab: Boolean(c.isLab)
          });
        }
      }
    }
  }

  const localTs = Date.parse(local.updatedAt || "") || 0;
  const remoteTs = Date.parse(remote.updatedAt || "") || 0;

  return {
    version: 1,
    grades: mergedGrades,
    customCourses: Array.from(customMap.values()),
    prefs: remoteTs > localTs && remote.prefs ? { ...local.prefs, ...remote.prefs } : local.prefs,
    updatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString()
  };
}

/**
 * مقياس درجات جامعة صنعاء (النجاح من 50%):
 * 90-100 ممتاز (4.0) | 80-89 جيد جداً (3.0-4.0) | 65-79 جيد (2.0-3.0) | 50-64 مقبول (1.0-2.0) | <50 راسب (0.0)
 */
export function getScoreStanding(score: number | null | undefined, isPending = false): ScoreStanding {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return {
      text: "غير مرصودة",
      tier: "",
      letter: "",
      tag: "لم ترصد",
      gpa4: null
    };
  }
  const n = Math.round(score * 10) / 10;

  if (isPending) {
    return {
      text: `${n} (أعمال · معلقة)`,
      tier: "pending",
      letter: "معلقة",
      tag: "بانتظار النهائي",
      gpa4: null
    };
  }

  if (n >= 90) {
    return { text: `ممتاز · ${n}`, tier: "A", letter: "A+", tag: "ممتاز", gpa4: 4.0 };
  }
  if (n >= 80) {
    return {
      text: `جيد جداً · ${n}`,
      tier: "B",
      letter: "B+",
      tag: "جيد جداً",
      gpa4: 3.0 + (n - 80) / 10
    };
  }
  if (n >= 65) {
    return {
      text: `جيد · ${n}`,
      tier: "C",
      letter: "C+",
      tag: "جيد",
      gpa4: 2.0 + (n - 65) / 15
    };
  }
  if (n >= 50) {
    return {
      text: `مقبول · ${n}`,
      tier: "D",
      letter: "D",
      tag: "مقبول",
      gpa4: 1.0 + (n - 50) / 15
    };
  }
  return { text: `راسب · ${n}`, tier: "F", letter: "F", tag: "راسب", gpa4: 0.0 };
}

export function isGradeComplete(g?: GradeEntry | null): boolean {
  if (!g) return false;
  return (g.isDirect && g.total !== null) || (g.final !== null && g.total !== null);
}

export function isGradePending(g?: GradeEntry | null): boolean {
  if (!g) return false;
  return !g.isDirect && g.work !== null && g.final === null;
}

/**
 * مساعد ذكي: عند إدخال أعمال الفصل فقط، يحسب تلقائياً كم يحتاج الطالب في النهائي للنجاح أو للتقدير الأعلى
 */
export function getNeededFinalHint(work: number | null): string | null {
  if (work === null || !Number.isFinite(work)) return null;
  const needPass = Math.max(0, Math.round((50 - work) * 10) / 10);
  const needVeryGood = Math.max(0, Math.round((80 - work) * 10) / 10);
  const needExcellent = Math.max(0, Math.round((90 - work) * 10) / 10);
  const parts: string[] = [];
  if (needPass > 0) parts.push(`للنجاح: ${needPass}`);
  if (needVeryGood <= 70) parts.push(`لجيد جداً: ${needVeryGood}`);
  if (needExcellent <= 70) parts.push(`لممتاز: ${needExcellent}`);
  return parts.length > 0 ? `المطلوب بالنهائي — ${parts.join(" · ")}` : null;
}

export function buildAllGradeCourses(
  subjects: SubjectMeta[],
  customCourses: CustomGradeCourse[]
): GradeCourseItem[] {
  const map = new Map<string, GradeCourseItem>();

  for (const s of subjects) {
    map.set(s.code, {
      id: s.code,
      name_ar: s.name_ar,
      name_en: s.name_en,
      term: s.term === 1 ? 1 : 2,
      isLab: s.track === "practical"
    });
  }

  for (const extra of LEGACY_TERM1_EXTRA_COURSES) {
    if (!map.has(extra.id)) {
      map.set(extra.id, extra);
    }
  }

  for (const c of customCourses) {
    if (!map.has(c.id)) {
      map.set(c.id, {
        id: c.id,
        name_ar: c.name_ar,
        name_en: c.name_en || "",
        term: c.term,
        isLab: c.isLab,
        isCustom: true
      });
    }
  }

  return Array.from(map.values());
}

export interface GpaSummaryMetrics {
  academicTotalCount: number;
  completedCount: number;
  pendingCount: number;
  sumTotal: number;
  sumWork: number;
  sumFinal: number;
  avgPercent: number | null;
  avgGpa4: number | null;
  standing: ScoreStanding;
  progressPct: number;
  labSummary: string | null;
}

export function computeGpaSummary(
  courses: GradeCourseItem[],
  grades: Record<string, GradeEntry>,
  scope: GpaScope
): GpaSummaryMetrics {
  const scoped = courses.filter((c) =>
    scope === "all" ? true : scope === "term2" ? c.term === 2 : c.term === 1
  );
  const academic = scoped.filter((c) => !c.isLab);
  const labs = scoped.filter((c) => c.isLab);

  let completedCount = 0;
  let pendingCount = 0;
  let sumTotal = 0;
  let sumWork = 0;
  let sumFinal = 0;
  let sumGpa4 = 0;

  for (const c of academic) {
    const g = grades[c.id];
    if (!g) continue;
    if (g.work !== null) sumWork += g.work;
    if (g.final !== null) sumFinal += g.final;

    if (isGradeComplete(g) && g.total !== null) {
      completedCount++;
      sumTotal += g.total;
      const st = getScoreStanding(g.total, false);
      if (st.gpa4 !== null) sumGpa4 += st.gpa4;
    } else if (isGradePending(g)) {
      pendingCount++;
    }
  }

  let labSummary: string | null = null;
  if (labs.length > 0) {
    const parts: string[] = [];
    for (const lb of labs) {
      const lg = grades[lb.id];
      if (lg && isGradeComplete(lg) && lg.total !== null) {
        const st = getScoreStanding(lg.total, false);
        parts.push(`${lb.name_ar}: ${lg.total}/100 (${st.tag})`);
      } else if (lg && isGradePending(lg) && lg.work !== null) {
        parts.push(`${lb.name_ar}: ${lg.work} (أعمال معلقة)`);
      }
    }
    labSummary = parts.length > 0 ? parts.join(" · ") : null;
  }

  const denom = Math.max(1, academic.length);
  const progressPct = Math.min(100, ((completedCount + pendingCount * 0.5) / denom) * 100);

  if (completedCount > 0) {
    const avgPercent = Math.round((sumTotal / completedCount) * 10) / 10;
    const avgGpa4 = Math.round((sumGpa4 / completedCount) * 100) / 100;
    return {
      academicTotalCount: academic.length,
      completedCount,
      pendingCount,
      sumTotal: Math.round(sumTotal * 10) / 10,
      sumWork: Math.round(sumWork * 10) / 10,
      sumFinal: Math.round(sumFinal * 10) / 10,
      avgPercent,
      avgGpa4,
      standing: getScoreStanding(avgPercent, false),
      progressPct,
      labSummary
    };
  }

  if (pendingCount > 0) {
    return {
      academicTotalCount: academic.length,
      completedCount: 0,
      pendingCount,
      sumTotal: Math.round(sumWork * 10) / 10,
      sumWork: Math.round(sumWork * 10) / 10,
      sumFinal: Math.round(sumFinal * 10) / 10,
      avgPercent: null,
      avgGpa4: null,
      standing: {
        text: "معلقة",
        tier: "pending",
        letter: "معلقة",
        tag: "بانتظار رصد النهائي",
        gpa4: null
      },
      progressPct,
      labSummary
    };
  }

  return {
    academicTotalCount: academic.length,
    completedCount: 0,
    pendingCount: 0,
    sumTotal: 0,
    sumWork: 0,
    sumFinal: 0,
    avgPercent: null,
    avgGpa4: null,
    standing: {
      text: "بانتظار رصد الدرجات",
      tier: "",
      letter: "",
      tag: "بانتظار رصد الدرجات",
      gpa4: null
    },
    progressPct: 0,
    labSummary
  };
}

export function buildGradesReportText(
  courses: GradeCourseItem[],
  grades: Record<string, GradeEntry>,
  scope: GpaScope
): string {
  const scopeLabel =
    scope === "term2"
      ? "الفصل الدراسي الثاني (الترم الحالي)"
      : scope === "term1"
        ? "الفصل الدراسي الأول (الأرشيف)"
        : "المستوى الثالث كاملاً (التراكمي)";
  const scoped = courses.filter((c) =>
    scope === "all" ? true : scope === "term2" ? c.term === 2 : c.term === 1
  );
  const summary = computeGpaSummary(courses, grades, scope);

  const lines = [
    `كشف درجات المستوى الثالث (CS3) — ${scopeLabel}`,
    "----------------------------------------"
  ];

  for (const c of scoped) {
    const g = grades[c.id];
    const labTag = c.isLab ? " (عملي)" : "";
    if (!g) {
      lines.push(`• ${c.name_ar}${labTag}: لم ترصد`);
      continue;
    }
    if (isGradeComplete(g) && g.total !== null) {
      const det = getScoreStanding(g.total, false);
      if (!g.isDirect && g.work !== null && g.final !== null) {
        lines.push(
          `• ${c.name_ar}${labTag}: أعمال ${g.work} | نهائي ${g.final} | المجموع ${g.total} (${det.tag})`
        );
      } else {
        lines.push(`• ${c.name_ar}${labTag}: المجموع ${g.total} (${det.tag})`);
      }
    } else if (isGradePending(g) && g.work !== null) {
      lines.push(`• ${c.name_ar}${labTag}: أعمال الفصل ${g.work} (بانتظار النهائي)`);
    } else {
      lines.push(`• ${c.name_ar}${labTag}: لم ترصد`);
    }
  }

  lines.push("----------------------------------------");
  if (summary.completedCount > 0 && summary.avgPercent !== null && summary.avgGpa4 !== null) {
    lines.push(
      `المجموع المكتمل: ${summary.sumTotal} من ${summary.completedCount * 100} (من ${summary.academicTotalCount * 100} للمقررات)`
    );
    lines.push(
      `المعدل: ${summary.avgPercent}% · ${summary.avgGpa4.toFixed(2)} / 4.0 (${summary.standing.tag})`
    );
    lines.push(
      `المواد المكتملة: ${summary.completedCount} من ${summary.academicTotalCount}` +
        (summary.pendingCount > 0 ? ` (${summary.pendingCount} معلقة)` : "")
    );
  } else if (summary.pendingCount > 0) {
    lines.push(`إجمالي أعمال الفصل المرصودة: ${summary.sumWork} لـ ${summary.pendingCount} مواد (بانتظار النهائي)`);
  } else {
    lines.push("لم يتم رصد أي درجات بعد.");
  }

  return lines.join("\n");
}
