// ==============================================================================
// المنصة التعليمية الموحدة — البوابة الشاملة المطوّرة (Unified CS3 Hub + GPA Tracker)
// Term 2 Primary Focus · Collapsible Term 1 Archive · Upgraded GPA Calculator
// Optional Cloud Sync Integration · 11-Theme & Light/Dark Aware · Zero Emojis
// ==============================================================================

import React, { useState, useEffect, useMemo, useCallback } from "react";
import type { User } from "@supabase/supabase-js";
import { Icons } from "../icons/SvgIcons";
import { PipHeadlineStage } from "./PipHeadlineStage";
import { PipQualitySettings } from "./PipQualitySettings";
import { THEME_LIST } from "./UnifiedAppHeader";
import { emitPipStudyEvent } from "../../lib/pipPrefs";
import { getAllVideoResumePositions } from "../../lib/analyticsService";
import { db } from "../../lib/db";
import {
  buildAllGradeCourses,
  buildGradesReportText,
  computeGpaSummary,
  getNeededFinalHint,
  getScoreStanding,
  isGradeComplete,
  isGradePending,
  LEGACY_TERM1_EXTRA_COURSES,
  loadGradesStore,
  normalizeNumericInput,
  saveGradesStore,
  type CustomGradeCourse,
  type GpaScope,
  type GradeEntry,
  type GradesStoreState
} from "../../lib/gradesStore";
import { getUserDisplayName, type CloudSyncStatus } from "../../lib/authSyncService";
import { GradeSheetModal } from "./GradeSheetModal";
import type { SubjectMeta } from "../../types";

interface PortalModalProps {
  isOpen: boolean;
  layout?: "modal" | "page";
  onClose: () => void;
  onOpenFullHub?: () => void;
  subjects: SubjectMeta[];
  currentSubjectCode: string;
  onSelectSubject: (code: string) => void;
  onContinueVideo?: (subjectCode: string) => void;
  onRequestSubject?: () => void;
  onOpenOfflineModal?: () => void;
  mode?: "dark" | "light";
  onChangeMode?: (next: "dark" | "light") => void;
  theme?: string;
  onChangeTheme?: (next: string) => void;
  user?: User | null;
  syncStatus?: CloudSyncStatus;
  onOpenAuth?: () => void;
  onToast?: (msg: string) => void;
}

interface SubjectLiveStats {
  answered: number;
  seenSlides: number;
}

function renderSubjectIcon(iconName?: string, code?: string, pageLayout?: "slides" | "book") {
  if (pageLayout === "book" || code === "phy") return <Icons.BookOpen size={21} />;
  const key = (iconName || code || "").toLowerCase();
  if (key.includes("shield") || code === "sec") return <Icons.Shield size={21} />;
  if (key.includes("layers") || code === "se") return <Icons.Layers size={21} />;
  if (key.includes("award") || code === "pm") return <Icons.Award size={21} />;
  if (key.includes("compass") || code === "rm") return <Icons.Explorer size={21} />;
  if (key.includes("brain") || key.includes("interactive")) return <Icons.Interactive size={21} />;
  if (key.includes("layout") || key.includes("grid")) return <Icons.Grid size={21} />;
  if (key.includes("code") || key.includes("lab")) return <Icons.Lab size={21} />;
  if (key.includes("cpu")) return <Icons.Patterns size={21} />;
  return <Icons.Slides size={21} />;
}

export const PortalModal: React.FC<PortalModalProps> = ({
  isOpen,
  layout = "modal",
  onClose,
  onOpenFullHub,
  subjects,
  currentSubjectCode,
  onSelectSubject,
  onContinueVideo,
  onRequestSubject,
  onOpenOfflineModal,
  mode = "dark",
  onChangeMode,
  theme = "obsidian",
  onChangeTheme,
  user = null,
  syncStatus = "idle",
  onOpenAuth,
  onToast
}) => {
  const isFullPage = layout === "page";
  const [gradesState, setGradesState] = useState<GradesStoreState>(() => loadGradesStore());
  const [gpaScope, setGpaScope] = useState<GpaScope>("term2");
  const [archiveOpen, setArchiveOpen] = useState<boolean>(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [isGradeSheetOpen, setIsGradeSheetOpen] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [liveProgressMap, setLiveProgressMap] = useState<Record<string, SubjectLiveStats>>({});

  // إعادة قراءة الدرجات وإحصائيات التقدم الحقيقية عند فتح البوابة أو بعد المزامنة السحابية
  useEffect(() => {
    if (!isOpen) return;
    setGradesState(loadGradesStore());
    setConfirmReset(false);

    let active = true;
    db.user_study_progress
      .toArray()
      .then((rows) => {
        if (!active) return;
        const map: Record<string, SubjectLiveStats> = {};
        for (const r of rows) {
          let seenCount = 0;
          try {
            const raw = localStorage.getItem(`unified_seen_${r.subject_code}`);
            if (raw) {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr)) seenCount = arr.length;
            }
          } catch {}
          map[r.subject_code] = {
            answered: Object.keys(r.answered_questions || {}).length,
            seenSlides: seenCount
          };
        }
        setLiveProgressMap(map);
      })
      .catch(() => null);

    const onKey = (e: KeyboardEvent) => {
      if (!isFullPage && e.key === "Escape" && !isGradeSheetOpen) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, isGradeSheetOpen, onClose]);

  const practicalByParent = useMemo(() => {
    const map = new Map<string, SubjectMeta>();
    for (const s of subjects) {
      if (s.track === "practical" && s.parent_subject_code) {
        map.set(s.parent_subject_code, s);
      }
    }
    return map;
  }, [subjects]);

  const term2Subjects = useMemo(() => {
    const t2 = subjects.filter((s) => s.term === 2);
    const parentCodes = new Set(t2.filter((s) => s.track !== "practical").map((s) => s.code));
    // إخفاء العملي المرتبط بأب موجود في نفس الترم من الشبكة الرئيسية لأنه يُعرض كشريط تبديل مدمج داخل بطاقة الأب
    return t2.filter((s) => !(s.track === "practical" && s.parent_subject_code && parentCodes.has(s.parent_subject_code)));
  }, [subjects]);

  const term2PracticalCount = useMemo(
    () => subjects.filter((s) => s.term === 2 && s.track === "practical").length,
    [subjects]
  );

  const term1Subjects = useMemo(() => {
    const t1 = subjects.filter((s) => s.term === 1);
    const parentCodes = new Set(t1.filter((s) => s.track !== "practical").map((s) => s.code));
    return t1.filter((s) => !(s.track === "practical" && s.parent_subject_code && parentCodes.has(s.parent_subject_code)));
  }, [subjects]);

  const allGradeCourses = useMemo(
    () => buildAllGradeCourses(subjects, gradesState.customCourses),
    [subjects, gradesState.customCourses]
  );

  const gpaSummary = useMemo(
    () => computeGpaSummary(allGradeCourses, gradesState.grades, gpaScope),
    [allGradeCourses, gradesState.grades, gpaScope]
  );

  const platformTotals = useMemo(() => {
    let totalQuestions = 0;
    let totalLectures = 0;
    let totalAnswered = 0;
    for (const s of subjects) {
      totalQuestions += s.questions_count || 0;
      totalLectures += s.lectures_count || 0;
      totalAnswered += liveProgressMap[s.code]?.answered || 0;
    }
    return { totalQuestions, totalLectures, totalAnswered };
  }, [subjects, liveProgressMap]);

  const updateGradesStore = useCallback(
    (updater: (prev: GradesStoreState) => GradesStoreState) => {
      setGradesState((prev) => saveGradesStore(updater(prev), true));
    },
    []
  );

  const handleUpdateCourseGrade = useCallback(
    (courseId: string, entry: GradeEntry | null) => {
      updateGradesStore((prev) => {
        const nextGrades = { ...prev.grades };
        if (!entry) delete nextGrades[courseId];
        else nextGrades[courseId] = entry;
        return { ...prev, grades: nextGrades };
      });
      if (entry) {
        emitPipStudyEvent({ kind: (entry.total ?? 0) >= 85 ? "answer-streak" : "grade-updated" });
      }
    },
    [updateGradesStore]
  );

  // Resume info for "متابعة من حيث توقفت" card in full #hub page
  const continueContext = useMemo(() => {
    if (!isOpen) return null;
    const activeSub = subjects.find((s) => s.code === currentSubjectCode) || null;
    let lastPageRef = "";
    if (activeSub) {
      try {
        lastPageRef = localStorage.getItem(`unified_last_page_${activeSub.code}`) || "";
      } catch {
        lastPageRef = "";
      }
    }
    const videoMap = getAllVideoResumePositions();
    const recentVideo =
      Object.entries(videoMap)
        .map(([slug, entry]) => {
          const pct =
            entry && entry.durationSec > 0
              ? Math.min(100, Math.round((entry.maxSec / entry.durationSec) * 100))
              : 0;
          const prefix = slug.split("-")[0]?.toLowerCase() || "";
          return { slug, pct, subjectCode: prefix, updatedAt: entry?.updatedAt || 0 };
        })
        .filter((v) => v.pct > 3 && v.pct < 98)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
    const videoSub = recentVideo
      ? subjects.find((s) => s.code.toLowerCase() === recentVideo.subjectCode) || null
      : null;
    return { activeSub, lastPageRef, recentVideo, videoSub };
  }, [isOpen, subjects, currentSubjectCode]);

  const handleAddCustomCourse = useCallback(
    (course: Omit<CustomGradeCourse, "id">) => {
      const id = `custom_${Date.now().toString(36)}`;
      updateGradesStore((prev) => ({
        ...prev,
        customCourses: [...prev.customCourses, { ...course, id }]
      }));
      onToast?.(`تمت إضافة «${course.name_ar}» إلى حاسبة الدرجات.`);
    },
    [updateGradesStore, onToast]
  );

  const handleRemoveCustomCourse = useCallback(
    (courseId: string) => {
      updateGradesStore((prev) => {
        const nextGrades = { ...prev.grades };
        delete nextGrades[courseId];
        return {
          ...prev,
          grades: nextGrades,
          customCourses: prev.customCourses.filter((c) => c.id !== courseId)
        };
      });
    },
    [updateGradesStore]
  );

  const handleToggleCollapseGpa = () => {
    updateGradesStore((prev) => ({
      ...prev,
      prefs: { ...prev.prefs, isCollapsed: !prev.prefs.isCollapsed }
    }));
  };

  const handleToggleAllBreakdown = () => {
    updateGradesStore((prev) => ({
      ...prev,
      prefs: { ...prev.prefs, allBreakdownOpen: !prev.prefs.allBreakdownOpen }
    }));
  };

  const handleCopyReport = async () => {
    const text = buildGradesReportText(allGradeCourses, gradesState.grades, gpaScope);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      onToast?.("تم نسخ تقرير الدرجات والمعدل إلى الحافظة.");
      window.setTimeout(() => setCopiedReport(false), 2400);
    } catch {
      onToast?.("تعذر النسخ التلقائي — افتح كشف الدرجات وحاول مجدداً.");
    }
  };

  const handleConfirmResetGrades = () => {
    updateGradesStore((prev) => ({
      ...prev,
      grades: {}
    }));
    setConfirmReset(false);
    onToast?.("تم تفريغ جميع الدرجات المرصودة.");
  };

  if (!isOpen) return null;

  const ringRadius = 28;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const term2Ratio = term2Subjects.length > 0 ? Math.min(1, term2Subjects.length / Math.max(term2Subjects.length, 2)) : 0;
  const ringDashOffset = ringCircumference * (1 - term2Ratio);

  const renderSubjectCard = (s: SubjectMeta, isArchived: boolean) => {
    const labTwin = s.track !== "practical" ? practicalByParent.get(s.code) || null : null;
    const isSelected = s.code === currentSubjectCode;
    const isLabSelected = Boolean(labTwin && labTwin.code === currentSubjectCode);
    const isCardActive = isSelected || isLabSelected;
    const g = gradesState.grades[s.code];
    const pending = isGradePending(g);
    const complete = isGradeComplete(g);
    const hasSubValues = Boolean(g && (g.work !== null || g.final !== null));
    const isBreakdownOpen =
      gradesState.prefs.allBreakdownOpen ||
      expandedCards[s.code] ||
      (expandedCards[s.code] === undefined && hasSubValues);
    const scoreForBadge = complete ? g?.total : g?.work ?? g?.total;
    const det = getScoreStanding(scoreForBadge, pending);
    const neededHint = pending ? getNeededFinalHint(g?.work ?? null) : null;
    const live = liveProgressMap[s.code];

    const onSubInput = (field: "work" | "final", rawVal: string) => {
      const parsed =
        rawVal.trim() === "" ? null : Math.max(0, Math.min(100, parseFloat(rawVal) || 0));
      const w = field === "work" ? parsed : g?.work ?? null;
      const f = field === "final" ? parsed : g?.final ?? null;
      if (w === null && f === null) {
        handleUpdateCourseGrade(s.code, null);
        return;
      }
      const total =
        w !== null && f !== null
          ? Math.min(100, Math.round((w + f) * 10) / 10)
          : w !== null
            ? w
            : f;
      handleUpdateCourseGrade(s.code, {
        work: w,
        final: f,
        total,
        isDirect: false,
        updatedAt: new Date().toISOString()
      });
    };

    const onDirectTotal = (rawVal: string) => {
      if (rawVal.trim() === "") {
        handleUpdateCourseGrade(s.code, null);
        return;
      }
      const tot = Math.max(0, Math.min(100, parseFloat(rawVal) || 0));
      handleUpdateCourseGrade(s.code, {
        work: g?.work ?? null,
        final: g?.final ?? null,
        total: Math.round(tot * 10) / 10,
        isDirect: true,
        updatedAt: new Date().toISOString()
      });
    };

    return (
      <div
        key={s.code}
        className={`hub-sub-card ${isCardActive ? "is-current" : ""} ${isArchived ? "is-archived" : ""}`}
        onClick={() => {
          onSelectSubject(s.code);
          onClose();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectSubject(s.code);
            onClose();
          }
        }}
      >
        <div className="hub-sub-top">
          <div
            className="hub-sub-ic"
            style={
              !isArchived && s.accent_color
                ? {
                    color: s.accent_color,
                    borderColor: `color-mix(in srgb, ${s.accent_color} 35%, transparent)`,
                    background: `color-mix(in srgb, ${s.accent_color} 12%, transparent)`
                  }
                : undefined
            }
          >
            {s.track === "practical" ? (
              <Icons.Lab size={21} />
            ) : (
              renderSubjectIcon(s.icon_name, s.code, s.page_layout)
            )}
          </div>
          <div className="hub-sub-badges">
            {isCardActive && (
              <span className="hub-pill is-active-now">
                {isLabSelected ? "مفتوحة الآن (عملي)" : "مفتوحة الآن"}
              </span>
            )}
            {s.track === "practical" && (
              <span className="hub-pill is-lab">
                <Icons.Lab size={11} />
                عملي
              </span>
            )}
            {isArchived ? (
              <span className="hub-pill is-arch">أرشيف ت1</span>
            ) : (
              <span className="hub-pill is-live">
                <i />
                الترم الثاني
              </span>
            )}
            {s.page_layout === "book" && (
              <span className="hub-pill is-book">
                <Icons.BookOpen size={11} />
                كتاب
              </span>
            )}
          </div>
        </div>

        <div className="hub-sub-titles">
          <h3>{s.name_ar}</h3>
          <div className="hub-sub-en">{s.name_en}</div>
        </div>

        <div className="hub-sub-teach">المدرس: {s.professor_name}</div>

        <div className="hub-sub-chips">
          {typeof s.lectures_count === "number" && s.lectures_count > 0 && (
            <span className="hub-chip">
              {s.lectures_count} {s.page_layout === "book" ? "فصل" : "وحدة"}
            </span>
          )}
          {typeof s.questions_count === "number" && s.questions_count > 0 && (
            <span className="hub-chip">{s.questions_count} سؤال</span>
          )}
          {typeof s.tables_count === "number" && s.tables_count > 0 && (
            <span className="hub-chip">{s.tables_count} جدول</span>
          )}
          {live && live.answered > 0 && (
            <span className="hub-chip is-done">حللت {live.answered}</span>
          )}
        </div>

        {/* شريط رصد الدرجة السريع المدمج داخل بطاقة المادة */}
        <div
          className="hub-card-grade"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div className="hub-cg-bar">
            <span className="hub-cg-lbl">الدرجة</span>
            <div className="hub-cg-tot-wrap" dir="ltr">
              <input
                type="text"
                inputMode="decimal"
                lang="en"
                className="hub-cg-input"
                placeholder={pending ? "معلقة" : "--"}
                value={complete && g?.total !== null ? String(g.total) : ""}
                onChange={(e) => onDirectTotal(normalizeNumericInput(e.target.value))}
                aria-label={`المجموع الكلي لمادة ${s.name_ar}`}
              />
              <span className="hub-cg-denom">/100</span>
            </div>
            <span className={`usp-gpa-tag ${det.tier ? `tier-${det.tier}` : ""}`}>{det.tag}</span>
            <button
              type="button"
              className={`hub-cg-tgl ${isBreakdownOpen ? "is-open" : ""}`}
              onClick={() =>
                setExpandedCards((prev) => ({
                  ...prev,
                  [s.code]: !isBreakdownOpen
                }))
              }
              title="تفصيل أعمال الفصل والنهائي"
            >
              <span>أعمال+نهائي</span>
              <Icons.ChevronDown size={11} />
            </button>
          </div>

          {isBreakdownOpen && (
            <div className="hub-cg-bd">
              <div className="hub-cg-bd-row">
                <label>
                  <span>أعمال الفصل</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    lang="en"
                    dir="ltr"
                    className="hub-cg-sub-input"
                    placeholder="--"
                    value={g?.work !== null && g?.work !== undefined ? String(g.work) : ""}
                    onChange={(e) => onSubInput("work", normalizeNumericInput(e.target.value))}
                  />
                </label>
                <span className="hub-cg-plus">+</span>
                <label>
                  <span>النهائي</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    lang="en"
                    dir="ltr"
                    className="hub-cg-sub-input"
                    placeholder="--"
                    value={g?.final !== null && g?.final !== undefined ? String(g.final) : ""}
                    onChange={(e) => onSubInput("final", normalizeNumericInput(e.target.value))}
                  />
                </label>
              </div>
              {neededHint && <div className="hub-cg-need-hint">{neededHint}</div>}
            </div>
          )}
        </div>

        {labTwin && (
          <button
            type="button"
            className={`hub-lab-link ${isLabSelected ? "is-active" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSubject(labTwin.code);
              onClose();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            title={`فتح المسار العملي المنفصل (${labTwin.professor_name})`}
          >
            <span className="hub-lab-link-info">
              <Icons.Lab size={14} />
              <strong>عملي: {labTwin.professor_name}</strong>
              <small>
                {typeof labTwin.lectures_count === "number" && labTwin.lectures_count > 0
                  ? `${labTwin.lectures_count} جلسة`
                  : ""}
                {typeof labTwin.questions_count === "number" && labTwin.questions_count > 0
                  ? ` · ${labTwin.questions_count} سؤال`
                  : ""}
              </small>
            </span>
            <span className="hub-lab-link-cta">
              <span>{isLabSelected ? "مفتوح" : "فتح العملي"}</span>
              <Icons.ArrowLeft size={13} />
            </span>
          </button>
        )}

        <div className="hub-sub-go">
          <span>
            {isSelected
              ? "متابعة المراجعة في هذا المقرر"
              : labTwin
                ? "افتح المسار النظري للمراجعة"
                : "افتح المقرر للمراجعة"}
          </span>
          <Icons.ArrowLeft size={15} />
        </div>
      </div>
    );
  };

  const shellContent = (
    <div
      className={`usp-hub-shell ${isFullPage ? "is-full-page" : ""}`}
      onClick={isFullPage ? undefined : (e) => e.stopPropagation()}
    >
      {/* شريط التحكم العلوي السريع */}
      <div className="usp-hub-topbar">
        <div className="usp-hub-kicker">
          <span className="dot" />
          <span>المستوى الثالث · علوم الحاسب · الفصل الدراسي الثاني</span>
        </div>
        <div className="usp-hub-top-actions">
          {!isFullPage && onOpenFullHub && (
            <button
              type="button"
              className="btn btn-sm usp-hub-full-btn"
              onClick={() => onOpenFullHub()}
              title="فتح صفحة البوابة الكاملة مع لوحة التفضيلات والمتابعة (#hub)"
            >
              <Icons.Maximize size={13} />
              <span>فتح البوابة كاملة</span>
            </button>
          )}
          {isFullPage && onOpenOfflineModal && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenOfflineModal()}
            >
              <Icons.Download size={14} />
              <span>إدارة الأوفلاين</span>
            </button>
          )}
          {onOpenAuth && (
            <button
              type="button"
              className={`btn btn-sm usp-hub-auth-btn ${user ? "is-logged" : ""}`}
              onClick={() => onOpenAuth()}
            >
              {user ? <Icons.CloudCheck size={14} /> : <Icons.Cloud size={14} />}
              <span>
                {user
                  ? `${getUserDisplayName(user)}${syncStatus === "syncing" ? " · مزامنة..." : ""}`
                  : "تسجيل الدخول للمزامنة"}
              </span>
            </button>
          )}
          {isFullPage ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onClose}
              title="العودة للمقرر المفتوح"
            >
              <span>متابعة المذاكرة</span>
              <Icons.ArrowLeft size={14} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={onClose}
              aria-label="إغلاق البوابة"
              title="العودة للمقرر الحالي (Esc)"
            >
              <Icons.Cross size={18} />
            </button>
          )}
        </div>
      </div>

      {/* ── الترويسة والإحصائيات الحية مع الأستاذ Pip الحر (قبعة التخرج + رمي حر) ── */}
      <header className="usp-hub-hero pip-has-free-stage">
        <PipHeadlineStage
          size={86}
          initialState="greet"
          paused={!isOpen || isGradeSheetOpen}
          ignoreBackgroundPause={!isFullPage}
          reactToStudyEvents={true}
        />
        <h1>
          بوابة <b>CS3</b> الدراسية الشاملة
        </h1>
        <p>
          مواد الفصل الثاني النشطة في الصدارة مع حاسبة المعدل والدرجات، والأستاذ Pip يرافقك في المراجعة والشروحات.
        </p>

        {/* شريط المتابعة السريع (في صفحة البوابة الكاملة #hub) */}
        {isFullPage && continueContext && (continueContext.activeSub || continueContext.recentVideo) && (
          <div className="usp-hub-continue-row" data-pip-obstacle="true">
            {continueContext.activeSub && (
              <button
                type="button"
                className="usp-hub-continue-card"
                onClick={() => {
                  onSelectSubject(continueContext.activeSub!.code);
                  onClose();
                }}
              >
                <span className="usp-hc-ic">
                  <Icons.BookOpen size={17} />
                </span>
                <span className="usp-hc-copy">
                  <small>متابعة من حيث توقفت</small>
                  <strong>{continueContext.activeSub.name_ar}</strong>
                  {continueContext.lastPageRef && (
                    <span>آخر شريحة: <bdi dir="ltr">{continueContext.lastPageRef}</bdi></span>
                  )}
                </span>
                <Icons.ArrowLeft size={15} />
              </button>
            )}
            {continueContext.recentVideo && continueContext.videoSub && onContinueVideo && (
              <button
                type="button"
                className="usp-hub-continue-card is-video"
                onClick={() => {
                  onContinueVideo(continueContext.videoSub!.code);
                  onClose();
                }}
              >
                <span className="usp-hc-ic">
                  <Icons.Video size={17} />
                </span>
                <span className="usp-hc-copy">
                  <small>إكمال شرح Pip ({continueContext.recentVideo.pct}%)</small>
                  <strong>{continueContext.videoSub.name_ar}</strong>
                  <span><bdi dir="ltr">{continueContext.recentVideo.slug}</bdi></span>
                </span>
                <Icons.Play size={14} />
              </button>
            )}
          </div>
        )}

            <div className="usp-hub-topline">
              <div className="usp-hub-ring-wrap">
                <div className="usp-hub-ring-box">
                  <svg className="usp-hub-ring" viewBox="0 0 66 66" width="66" height="66">
                    <circle className="bgc" cx="33" cy="33" r={ringRadius} fill="none" strokeWidth="5" />
                    <circle
                      className="fgc"
                      cx="33"
                      cy="33"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="5"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                    />
                  </svg>
                  <span className="usp-hub-ring-txt" dir="ltr">
                    {term2Subjects.length}/{subjects.length}
                  </span>
                </div>
                <div className="usp-hub-ring-lbl">
                  <b>{term2Subjects.length} مواد ترم 2</b>
                  <span>+{term1Subjects.length} بأرشيف ت1</span>
                </div>
              </div>

              <div className="usp-hub-stats-grid">
                <div className="usp-hub-stat">
                  <div className="v" dir="ltr">{platformTotals.totalQuestions}</div>
                  <div className="l">سؤال محلول ومشروح</div>
                </div>
                <div className="usp-hub-stat">
                  <div className="v" dir="ltr">{platformTotals.totalLectures}</div>
                  <div className="l">وحدة وفصل دراسي</div>
                </div>
                <div className="usp-hub-stat">
                  <div className="v" dir="ltr">{platformTotals.totalAnswered}</div>
                  <div className="l">إجاباتك المسجلة</div>
                </div>
              </div>
            </div>
          </header>

          {/* ── لوحة حاسبة الدرجات والمعدل المطوّرة (Term 2 / Term 1 / Cumulative) ── */}
          <section className={`usp-gpa-panel ${gradesState.prefs.isCollapsed ? "is-collapsed" : ""}`}>
            <div className="usp-gpa-head">
              <div className="usp-gpa-title-wrap">
                <div className="usp-gpa-emblem">
                  <Icons.GraduationCap size={19} />
                </div>
                <div>
                  <div className="usp-gpa-title-row">
                    <h2>حاسبة الدرجات والمعدل</h2>
                    <span className="usp-gpa-sync-badge">
                      {user ? "حفظ سحابي + محلي" : "حفظ محلي 100%"}
                    </span>
                  </div>
                  <p className="usp-gpa-sub">
                    رصد أعمال الفصل والنهائي أو المجموع المباشر · مقياس النجاح 50% مع حساب المطلوب بالنهائي تلقائياً
                  </p>
                </div>
              </div>

              <div className="usp-gpa-actions">
                <div className="usp-gpa-scope-pills" role="tablist" aria-label="نطاق حساب المعدل">
                  {(
                    [
                      { id: "term2", label: "الترم الثاني" },
                      { id: "term1", label: "أرشيف ت1" },
                      { id: "all", label: "التراكمي" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={gpaScope === opt.id}
                      className={`usp-gpa-scope-btn ${gpaScope === opt.id ? "active" : ""}`}
                      onClick={() => setGpaScope(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleToggleAllBreakdown}
                  title="إظهار أو إخفاء حقول أعمال الفصل والنهائي على جميع البطاقات"
                >
                  <Icons.Grid size={13} />
                  <span>{gradesState.prefs.allBreakdownOpen ? "إيجاز للكل" : "تفصيل للكل"}</span>
                </button>

                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setIsGradeSheetOpen(true)}
                >
                  <Icons.Summary size={13} />
                  <span>كشف الدرجات</span>
                </button>

                <button type="button" className="btn btn-sm" onClick={handleCopyReport}>
                  {copiedReport ? <Icons.Check size={13} /> : <Icons.Copy size={13} />}
                  <span>{copiedReport ? "تم النسخ" : "نسخ التقرير"}</span>
                </button>

                <button
                  type="button"
                  className="btn btn-sm usp-gpa-danger-btn"
                  onClick={() => setConfirmReset((v) => !v)}
                  title="تفريغ جميع الدرجات"
                >
                  <Icons.Trash size={13} />
                  <span>تفريغ</span>
                </button>

                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  onClick={handleToggleCollapseGpa}
                  aria-label={gradesState.prefs.isCollapsed ? "توسيع حاسبة المعدل" : "طي حاسبة المعدل"}
                  title={gradesState.prefs.isCollapsed ? "توسيع" : "طي"}
                >
                  {gradesState.prefs.isCollapsed ? (
                    <Icons.ChevronDown size={15} />
                  ) : (
                    <Icons.ChevronUp size={15} />
                  )}
                </button>
              </div>
            </div>

            {confirmReset && (
              <div className="usp-gpa-confirm-bar">
                <span>هل تريد بالتأكيد تفريغ جميع درجات المواد المحفوظة؟</span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className="btn btn-sm usp-gpa-danger-solid"
                    onClick={handleConfirmResetGrades}
                  >
                    نعم، تفريغ الكل
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {!gradesState.prefs.isCollapsed && (
              <div className="usp-gpa-body">
                <div className="usp-gpa-grid">
                  <div className="usp-gpa-box is-prime">
                    <span className="lbl">
                      {gpaScope === "term2"
                        ? "معدل الترم الثاني"
                        : gpaScope === "term1"
                          ? "معدل الترم الأول (أرشيف)"
                          : "المعدل التراكمي"}
                    </span>
                    <div className="val" dir="ltr">
                      {gpaSummary.avgPercent !== null ? `${gpaSummary.avgPercent}%` : "--"}
                    </div>
                    <div className="sub">
                      <span
                        className={`usp-gpa-tag ${gpaSummary.standing.tier ? `tier-${gpaSummary.standing.tier}` : ""}`}
                      >
                        {gpaSummary.standing.tag}
                      </span>
                      {gpaSummary.avgGpa4 !== null && (
                        <span className="pts" dir="ltr">
                          · {gpaSummary.avgGpa4.toFixed(2)} / 4.0
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="usp-gpa-box">
                    <span className="lbl">المجموع الكلي</span>
                    <div className="val" dir="ltr">{gpaSummary.sumTotal}</div>
                    <div className="sub">
                      {gpaSummary.completedCount > 0
                        ? `من ${gpaSummary.completedCount * 100} مكتملة (إجمالي ${gpaSummary.academicTotalCount * 100})`
                        : gpaSummary.pendingCount > 0
                          ? `أعمال فصل لـ ${gpaSummary.pendingCount} مواد معلقة`
                          : `من ${gpaSummary.academicTotalCount * 100} درجة (${gpaSummary.academicTotalCount} مواد)`}
                    </div>
                  </div>

                  <div className="usp-gpa-box">
                    <span className="lbl">المواد المرصودة</span>
                    <div className="val" dir="ltr">
                      {gpaSummary.completedCount} / {gpaSummary.academicTotalCount}
                      {gpaSummary.pendingCount > 0 && (
                        <small className="pend-note"> ({gpaSummary.pendingCount} معلقة)</small>
                      )}
                    </div>
                    <div className="usp-gpa-track">
                      <div
                        className="usp-gpa-fill"
                        style={{ width: `${gpaSummary.progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="usp-gpa-box">
                    <span className="lbl">تفصيل المجاميع المرصودة</span>
                    <div className="usp-gpa-split">
                      <span>
                        أعمال: <b dir="ltr">{gpaSummary.sumWork}</b>
                      </span>
                      <span className="sep">+</span>
                      <span>
                        نهائي: <b dir="ltr">{gpaSummary.sumFinal}</b>
                      </span>
                    </div>
                    <div className="sub">
                      {gpaSummary.labSummary || "أضف بقية مواد الترم الثاني من «كشف الدرجات»"}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ── القسم الأساسي: مواد الفصل الدراسي الثاني (الترم الحالي) ── */}
          <section className="usp-hub-section">
            <div className="usp-hub-sec-head">
              <div className="usp-hub-sec-title">
                <span className="sic is-live">
                  <Icons.GraduationCap size={17} />
                </span>
                <h2>مواد الفصل الدراسي الثاني (الترم الحالي)</h2>
                <span className="count-pill">
                  {term2PracticalCount > 0
                    ? `${term2Subjects.length} مواد · ${term2PracticalCount} مسار عملي`
                    : `${term2Subjects.length} مواد جاهزة`}
                </span>
              </div>
              {onRequestSubject && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onRequestSubject();
                  }}
                >
                  <Icons.Plus size={14} />
                  <span>طلب إضافة مادة للترم الثاني</span>
                </button>
              )}
            </div>

            <div className="usp-hub-cards-grid">
              {term2Subjects.map((s) => renderSubjectCard(s, false))}

              {/* بطاقة خفيفة لإضافة بقية مواد الترم الثاني */}
              {onRequestSubject && (
                <button
                  type="button"
                  className="hub-add-card"
                  onClick={() => {
                    onClose();
                    onRequestSubject();
                  }}
                >
                  <div className="hub-add-ic">
                    <Icons.Plus size={22} />
                  </div>
                  <strong>إضافة مادة جديدة للترم الثاني</strong>
                  <span>أرسل رابط محاضرات المادة على تيليجرام ليتم بناؤها وضمها هنا</span>
                </button>
              )}
            </div>
          </section>

          {/* ── القسم المؤرشف: أرشيف الفصل الدراسي الأول (مطوي افتراضياً لتوضيح انتهائه) ── */}
          <section className={`usp-hub-archive ${archiveOpen ? "is-open" : ""}`}>
            <button
              type="button"
              className="usp-hub-archive-toggle"
              onClick={() => setArchiveOpen((v) => !v)}
              aria-expanded={archiveOpen}
            >
              <div className="usp-hub-archive-left">
                <span className="arch-ic">
                  <Icons.Archive size={17} />
                </span>
                <div>
                  <div className="arch-title-row">
                    <h3>أرشيف الفصل الدراسي الأول</h3>
                    <span className="arch-tag">فصل منتهٍ · للمراجعة فقط</span>
                  </div>
                  <p>
                    {term1Subjects.length} مواد داخل المنصة + {LEGACY_TERM1_EXTRA_COURSES.length} روابط عارضات مستقلة محفوظة للأرشيف
                  </p>
                </div>
              </div>
              <span className="arch-chevron">
                <span>{archiveOpen ? "إخفاء الأرشيف" : "عرض الأرشيف"}</span>
                {archiveOpen ? <Icons.ChevronUp size={16} /> : <Icons.ChevronDown size={16} />}
              </span>
            </button>

            {archiveOpen && (
              <div className="usp-hub-archive-body">
                <div className="usp-hub-cards-grid">
                  {term1Subjects.map((s) => renderSubjectCard(s, true))}
                </div>

                {/* روابط عارضات الترم الأول المستقلة من بوابة CS3 القديمة */}
                <div className="usp-hub-legacy-strip">
                  <span className="legacy-lbl">عارضات الترم الأول المستقلة (أرشيف خارجي):</span>
                  <div className="legacy-links">
                    {LEGACY_TERM1_EXTRA_COURSES.map((item) => (
                      <a
                        key={item.id}
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="legacy-link-chip"
                      >
                        <span>{item.name_ar}</span>
                        <Icons.ExternalLink size={12} />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ── لوحة التفضيلات السريعة وقسم الأستاذ Pip المستقل (تظهر داخل صفحة البوابة الكاملة #hub فقط) ── */}
          {isFullPage && onChangeMode && onChangeTheme && (
            <>
              <section className="usp-hub-prefs-panel" aria-label="الإضاءة والثيمات">
                <div className="usp-hub-prefs-head">
                  <Icons.Sun size={17} />
                  <h3>الإضاءة والثيمات</h3>
                </div>

                <div className="setgroup">
                  <div className="setopts" style={{ marginBottom: 10 }}>
                    <button
                      type="button"
                      className={`set-opt ${mode === "dark" ? "on" : ""}`}
                      onClick={() => onChangeMode("dark")}
                    >
                      <Icons.Moon size={14} />
                      <span>مسائي</span>
                    </button>
                    <button
                      type="button"
                      className={`set-opt ${mode === "light" ? "on" : ""}`}
                      onClick={() => onChangeMode("light")}
                    >
                      <Icons.Sun size={14} />
                      <span>نهاري</span>
                    </button>
                  </div>
                  <div className="setopts">
                    {THEME_LIST.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`set-opt ${theme === t.id ? "on" : ""}`}
                        data-t={t.id}
                        onClick={() => onChangeTheme(t.id)}
                      >
                        <span className="tdot" data-t={t.id} />
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="usp-hub-prefs-panel usp-hub-pip-panel" aria-label="إعدادات الأستاذ Pip">
                <div className="usp-hub-prefs-head">
                  <Icons.Interactive size={17} />
                  <h3>إعدادات الأستاذ Pip</h3>
                </div>
                <PipQualitySettings />
              </section>
            </>
          )}
        </div>
  );

  return (
    <>
      {isFullPage ? (
        <main id="hubPage" className="usp-hub-page" dir="rtl" lang="ar" aria-label="البوابة الرئيسية للمقررات">
          {shellContent}
        </main>
      ) : (
        <div
          id="portalModal"
          className="usp-hub-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="بوابة المقررات الشاملة وحاسبة المعدل"
          onClick={onClose}
        >
          {shellContent}
        </div>
      )}

      {/* نافذة كشف الدرجات الكامل */}
      <GradeSheetModal
        isOpen={isGradeSheetOpen}
        onClose={() => setIsGradeSheetOpen(false)}
        scope={gpaScope}
        onChangeScope={setGpaScope}
        courses={allGradeCourses}
        grades={gradesState.grades}
        onUpdateGrade={handleUpdateCourseGrade}
        onAddCustomCourse={handleAddCustomCourse}
        onRemoveCustomCourse={handleRemoveCustomCourse}
        onCopySuccess={onToast}
      />
    </>
  );
};
