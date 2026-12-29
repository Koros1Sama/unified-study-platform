// ==============================================================================
// المنصة التعليمية الموحدة — التوبار الحركي الممتد (Authentic Kinetic Topbar)
// Identical styling to RM_Viewer and TOC_Slides_Viewer · 11 Themes · Zero Emojis
// ==============================================================================

import React, { useEffect, useState, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  getUserDisplayName,
  getUserInitials,
  type CloudSyncStatus
} from "../../lib/authSyncService";
import type { SubjectMeta, ActiveView, ZenZoomLevel, ExplanationMode, QuestionSmartMode } from "../../types";
import { DEFAULT_DISPLAY_SIZING, type DisplaySizingPrefs } from "../../lib/displayPrefs";
import { DisplaySizingSection } from "./DisplaySizingSection";
import { PipQualitySettings } from "./PipQualitySettings";
import { usePipPrefs } from "../../lib/pipPrefs";

export const THEME_LIST = [
  { id: "obsidian", name: "أوبسيديان Pip" },
  { id: "ocean", name: "المحيط الكحلي" },
  { id: "neon", name: "نيون سايبر" },
  { id: "amber", name: "كهرماني دافئ" },
  { id: "amber-classic", name: "كهرماني كلاسيكي" },
  { id: "emerald", name: "زمردي ليلي" },
  { id: "amethyst", name: "جمشت بنفسجي" },
  { id: "crimson", name: "قرمزي داكن" },
  { id: "mist", name: "ضباب النهار" },
  { id: "sage", name: "مريمية الصباح" },
  { id: "rose", name: "وردي مخملي" }
];

interface UnifiedAppHeaderProps {
  currentSubject: SubjectMeta;
  linkedTrackSubject?: SubjectMeta | null;
  onSwitchSubject?: (code: string) => void;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  onOpenPortal: () => void;
  zenLevel: ZenZoomLevel;
  onZenChange: (level: ZenZoomLevel) => void;
  languageMode: "smart" | "en" | "ar" | "both";
  onLanguageChange: (lang: "smart" | "en" | "ar" | "both") => void;
  questionSmartMode?: QuestionSmartMode;
  onQuestionSmartModeChange?: (mode: QuestionSmartMode) => void;
  autoTranslateSlides: boolean;
  onToggleAutoTranslate: () => void;
  autoExplainSlides: boolean;
  onToggleAutoExplain: () => void;
  availableViews?: Partial<Record<ActiveView, boolean>>;
  shuffleChoices?: boolean;
  onToggleShuffleChoices?: () => void;
  shuffleQuestions?: boolean;
  onToggleShuffleQuestions?: () => void;
  syncTwins?: boolean;
  onToggleSyncTwins?: () => void;
  showBookmarks?: boolean;
  onToggleShowBookmarks?: (show: boolean) => void;
  onOpenBmLabelModal?: () => void;
  expMode?: ExplanationMode;
  onChangeExpMode?: (mode: ExplanationMode) => void;
  progressPct?: number;
  onResetProgress?: () => void;
  onOpenGlobalSearch?: () => void;
  onOpenShortcuts?: () => void;
  onOpenOfflineModal?: () => void;
  displaySizing?: DisplaySizingPrefs;
  onChangeDisplaySizing?: (patch: Partial<DisplaySizingPrefs>) => void;
  onResetDisplaySizing?: () => void;
  onExportProgress?: () => void;
  onImportProgress?: (file: File) => void;
  mode: "dark" | "light";
  onChangeMode: (next: "dark" | "light") => void;
  theme: string;
  onChangeTheme: (next: string) => void;
  isPwaInstalled?: boolean;
  onPromptPwaInstall?: () => void;
  isIos?: boolean;
  isDesktop?: boolean;
  openSettingsRequest?: { group: string; highlightId?: string; nonce: number } | null;
  user?: User | null;
  syncStatus?: CloudSyncStatus;
  onOpenAuth?: () => void;
  isAdminDevice?: boolean;
  onOpenAdmin?: () => void;
  onSettingsOpenChange?: (open: boolean) => void;
}

export const UnifiedAppHeader: React.FC<UnifiedAppHeaderProps> = ({
  currentSubject,
  linkedTrackSubject = null,
  onSwitchSubject,
  activeView,
  onSelectView,
  onOpenPortal,
  zenLevel,
  onZenChange,
  languageMode,
  onLanguageChange,
  questionSmartMode = "context",
  onQuestionSmartModeChange,
  autoTranslateSlides,
  onToggleAutoTranslate,
  autoExplainSlides,
  onToggleAutoExplain,
  availableViews,
  shuffleChoices = false,
  onToggleShuffleChoices,
  shuffleQuestions = false,
  onToggleShuffleQuestions,
  syncTwins = false,
  onToggleSyncTwins,
  showBookmarks = true,
  onToggleShowBookmarks,
  onOpenBmLabelModal,
  expMode = "always",
  onChangeExpMode,
  progressPct = 0,
  onResetProgress,
  onOpenGlobalSearch,
  onOpenShortcuts,
  onOpenOfflineModal,
  displaySizing = DEFAULT_DISPLAY_SIZING,
  onChangeDisplaySizing,
  onResetDisplaySizing,
  onExportProgress,
  onImportProgress,
  mode,
  onChangeMode,
  theme,
  onChangeTheme,
  isPwaInstalled = false,
  onPromptPwaInstall,
  isIos = false,
  isDesktop = false,
  openSettingsRequest = null,
  user = null,
  syncStatus = "idle",
  onOpenAuth,
  isAdminDevice = false,
  onOpenAdmin,
  onSettingsOpenChange
}) => {
  const [isHidden, setIsHidden] = useState(false);
  const [isSetOpen, setIsSetOpen] = useState(false);

  useEffect(() => {
    onSettingsOpenChange?.(isSetOpen);
  }, [isSetOpen, onSettingsOpenChange]);
  const [openSettingGroup, setOpenSettingGroup] = useState<string | null>(null);
  const [isSliderPeeking, setIsSliderPeeking] = useState(false);
  const [pipPrefs] = usePipPrefs();
  const pipQualityShort =
    pipPrefs.quality === "auto"
      ? "تلقائي"
      : pipPrefs.quality === "3d"
        ? "3D"
        : pipPrefs.quality === "2.5d"
          ? "2.5D"
          : "ثابت";
  const pipPresenceShort = pipPrefs.alwaysFollow ? "مرافق دائم" : "فوق فقط";
  const setHoldTimerRef = useRef<number | null>(null);
  const setHoldTriggeredRef = useRef(false);

  const clearSetHold = () => {
    if (setHoldTimerRef.current !== null) {
      window.clearTimeout(setHoldTimerRef.current);
      setHoldTimerRef.current = null;
    }
  };

  useEffect(() => clearSetHold, []);
  const importInputRef = useRef<HTMLInputElement>(null);
  const isBookLayout = currentSubject.page_layout === "book";
  const isArabicOnly = Boolean(
    currentSubject.arabic_only || currentSubject.source_language === "ar"
  );
  const lastScrollY = useRef(0);
  const anchorScrollY = useRef(0);
  const scrollDirRef = useRef<"up" | "down" | null>(null);
  const setPanelRef = useRef<HTMLDivElement>(null);
  const btnSetRef = useRef<HTMLButtonElement>(null);
  const navWrapRef = useRef<HTMLDivElement>(null);
  const [navOverflow, setNavOverflow] = useState<{ canStart: boolean; canEnd: boolean }>({
    canStart: false,
    canEnd: false
  });

  const updateNavOverflow = () => {
    const el = navWrapRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    let nextStart = false;
    let nextEnd = false;
    if (maxScroll > 4) {
      const isRtl = getComputedStyle(el).direction === "rtl";
      const sl = el.scrollLeft;
      if (isRtl) {
        const distFromStart = Math.abs(sl);
        nextStart = distFromStart > 4;
        nextEnd = distFromStart < maxScroll - 4;
      } else {
        nextStart = sl > 4;
        nextEnd = sl < maxScroll - 4;
      }
    }
    setNavOverflow((prev) =>
      prev.canStart === nextStart && prev.canEnd === nextEnd
        ? prev
        : { canStart: nextStart, canEnd: nextEnd }
    );
  };

  useEffect(() => {
    updateNavOverflow();
    const el = navWrapRef.current;
    window.addEventListener("resize", updateNavOverflow);
    el?.addEventListener("scroll", updateNavOverflow, { passive: true });
    return () => {
      window.removeEventListener("resize", updateNavOverflow);
      el?.removeEventListener("scroll", updateNavOverflow);
    };
  }, [currentSubject.code, activeView, availableViews]);

  useEffect(() => {
    const el = navWrapRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      const activeEl = el.querySelector(".seg-pill.active") as HTMLElement | null;
      if (activeEl) {
        activeEl.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
      }
      updateNavOverflow();
    });
    const id = window.setTimeout(updateNavOverflow, 240);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(id);
    };
  }, [activeView, currentSubject.code, availableViews]);

  // مستمع wheel أصلي غير سلبي (passive: false) لتحويل التمرير العمودي إلى أفقي داخل شريط الأقسام
  useEffect(() => {
    const el = navWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 4) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const isRtl = getComputedStyle(el).direction === "rtl";
        el.scrollLeft += isRtl ? -e.deltaY : e.deltaY;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const scrollNavBy = (dir: "start" | "end") => {
    const el = navWrapRef.current;
    if (!el) return;
    const isRtl = getComputedStyle(el).direction === "rtl";
    const step = 220;
    const delta = dir === "end" ? (isRtl ? -step : step) : (isRtl ? step : -step);
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  const can = (view: ActiveView) => availableViews?.[view] !== false;

  const toggleSettingGroup = (group: string) => {
    setOpenSettingGroup((curr) => (curr === group ? null : group));
  };

  // إغلاق لوحة الإعدادات عند النقر بالخارج أو الضغط على زر ESC
  useEffect(() => {
    if (!openSettingsRequest) return;
    setIsHidden(false);
    setIsSetOpen(true);
    setOpenSettingGroup(openSettingsRequest.group);
    if (openSettingsRequest.highlightId) {
      const targetId = openSettingsRequest.highlightId;
      const t = window.setTimeout(() => {
        const grp = document.getElementById(targetId);
        if (grp) {
          grp.scrollIntoView({ behavior: "smooth", block: "center" });
          grp.classList.remove("glow-pulse");
          void grp.offsetWidth;
          grp.classList.add("glow-pulse");
        }
      }, 90);
      return () => window.clearTimeout(t);
    }
  }, [openSettingsRequest]);

  // إغلاق لوحة الإعدادات عند النقر بالخارج أو الضغط على زر ESC
  useEffect(() => {
    if (!isSetOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        setPanelRef.current &&
        !setPanelRef.current.contains(target) &&
        btnSetRef.current &&
        !btnSetRef.current.contains(target)
      ) {
        setIsSetOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSetOpen(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSetOpen]);

  // إظهار الهيدر عند تبديل القسم أو المادة
  useEffect(() => {
    setIsHidden(false);
    const curY = typeof window !== "undefined" ? window.scrollY : 0;
    lastScrollY.current = curY;
    anchorScrollY.current = curY;
    scrollDirRef.current = null;
  }, [activeView, currentSubject.code]);

  // مزامنة كلاس body.header-hidden لتحريك السايدبار والهيدر بسلاسة على سطح المكتب والجوال
  useEffect(() => {
    document.body.classList.toggle("header-hidden", isHidden);
    return () => {
      document.body.classList.remove("header-hidden");
    };
  }, [isHidden]);

  // إخفاء ذكي غير مزعج للتوبار (Hysteresis لمنع الاهتزاز + استجابة للحركة الهادئة + إظهار عند قرب المؤشر من الحافة العليا)
  useEffect(() => {
    let ticking = false;

    const updateOnScroll = () => {
      ticking = false;
      const curY = window.scrollY;
      if (isSetOpen) {
        setIsHidden(false);
        lastScrollY.current = curY;
        anchorScrollY.current = curY;
        scrollDirRef.current = null;
        return;
      }

      const prevY = lastScrollY.current;
      if (curY <= 24) {
        setIsHidden(false);
        scrollDirRef.current = null;
        anchorScrollY.current = curY;
      } else if (curY > prevY) {
        if (scrollDirRef.current !== "down") {
          scrollDirRef.current = "down";
          anchorScrollY.current = prevY;
        }
        if (curY > 96 && curY - anchorScrollY.current >= 40) {
          setIsHidden(true);
          anchorScrollY.current = curY;
        }
      } else if (curY < prevY) {
        if (scrollDirRef.current !== "up") {
          scrollDirRef.current = "up";
          anchorScrollY.current = prevY;
        }
        if (anchorScrollY.current - curY >= 28 || curY <= 48) {
          setIsHidden(false);
          anchorScrollY.current = curY;
        }
      }
      lastScrollY.current = curY;
    };

    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateOnScroll);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 12) {
        setIsHidden(false);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [isSetOpen]);

  const toggleMode = () => {
    onChangeMode(mode === "dark" ? "light" : "dark");
  };

  const currentThemeObj = THEME_LIST.find((t) => t.id === theme);
  const currentThemeName = currentThemeObj ? currentThemeObj.name : theme;

  return (
    <div className={`topbar ${isHidden ? "topbar-hidden" : ""}`}>
      <div className="topbar-in">
        {/* Brand with Subject Switcher */}
        <div
          className="brand"
          role="button"
          tabIndex={0}
          aria-label={`تبديل المقرر الدراسي — ${currentSubject.name_ar}`}
          onClick={onOpenPortal}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenPortal();
            }
          }}
          style={{ cursor: "pointer" }}
          title="انقر لتبديل المادة الدراسية (المقررات)"
        >
          <span className="lm lm-pip-brand" id="brandHome" title="بوابة المقررات — هوية المنصة" aria-label="المقررات">
            <img
              src={resolveLocalAssetUrl("icons/icon.svg")}
              alt=""
              width={32}
              height={32}
              className="brand-pip-img"
              decoding="async"
            />
          </span>
          <span className="brand-copy">
            <span id="brandName" className="brand-name-row">
              <span className="brand-name-txt">{currentSubject.name_ar}</span>
              <svg className="svg-ic brand-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </span>
            <small id="brandSub">
              {currentSubject.professor_name ? `${currentSubject.professor_name} · ` : ""}
              {currentSubject.track === "practical" ? "عملي · " : ""}
              {currentSubject.term === 1 ? "أرشيف ت1" : `ترم ${currentSubject.term}`}
            </small>
          </span>
        </div>

        {/* Central Segmented Pills Navigation — تمرير سلس بدون قص أي تبويب */}
        <div className="top-nav-shell">
          {/* مبدّل فوري بين المسار النظري والمسار العملي عندما تملك المادة مسارين مرتبطين */}
          {linkedTrackSubject && onSwitchSubject && (
            <div
              className="track-switch-pill"
              role="group"
              aria-label="التبديل بين المسار النظري والمسار العملي"
            >
              <button
                type="button"
                className={`track-switch-btn ${currentSubject.track !== "practical" ? "active" : ""}`}
                onClick={() => {
                  if (currentSubject.track === "practical") {
                    onSwitchSubject(linkedTrackSubject.code);
                  }
                }}
                title={
                  currentSubject.track === "practical"
                    ? `التبديل إلى النظري — ${linkedTrackSubject.professor_name}`
                    : "المسار النظري (مفتوح الآن)"
                }
              >
                نظري
              </button>
              <button
                type="button"
                className={`track-switch-btn is-lab ${currentSubject.track === "practical" ? "active" : ""}`}
                onClick={() => {
                  if (currentSubject.track !== "practical") {
                    onSwitchSubject(linkedTrackSubject.code);
                  }
                }}
                title={
                  currentSubject.track !== "practical"
                    ? `التبديل إلى العملي — ${linkedTrackSubject.professor_name}`
                    : "المسار العملي (مفتوح الآن)"
                }
              >
                عملي
              </button>
            </div>
          )}

          {navOverflow.canStart && (
            <button
              type="button"
              className="nav-scroll-btn"
              onClick={() => scrollNavBy("start")}
              aria-label="التمرير لبداية الأقسام"
              title="التمرير لبداية الأقسام"
            >
              <Icons.ChevronRight size={14} />
            </button>
          )}
          <div className="top-nav-wrap" ref={navWrapRef}>
          <div className="seg-pills">
            <button
              type="button"
              className={`seg-pill ${activeView === "slides" ? "active" : ""}`}
              style={{ display: can("slides") ? undefined : "none" }}
              onClick={() => onSelectView("slides")}
              title={isBookLayout ? "عرض صفحات الكتاب المرجعي والشروح" : "عرض سلايدات المحاضرات والشروح"}
            >
              {isBookLayout ? <Icons.BookOpen size={16} /> : <Icons.Slides size={16} />}
              <span>{isBookLayout ? "الكتاب" : "السلايدات"}</span>
            </button>

            <button
              type="button"
              className={`seg-pill ${activeView === "summary" ? "active" : ""}`}
              style={{ display: can("summary") ? undefined : "none" }}
              onClick={() => onSelectView("summary")}
              title={currentSubject.track === "practical" ? "الملخص العملي الشامل" : "الملخص النظري الشامل"}
            >
              <Icons.Summary size={16} />
              <span>الملخص</span>
            </button>

            <button
              type="button"
              className={`seg-pill ${activeView === "emergency" ? "active" : ""}`}
              style={{ display: can("emergency") ? undefined : "none" }}
              onClick={() => onSelectView("emergency")}
              title="ملخص الملخص — الكبسولات المركزة واختبار الفخاخ"
            >
              <Icons.Emergency size={16} />
              <span>ملخص الملخص</span>
            </button>

            <button
              type="button"
              className={`seg-pill ${activeView === "tables" ? "active" : ""}`}
              style={{ display: can("tables") ? undefined : "none" }}
              onClick={() => onSelectView("tables")}
              title="جداول المقارنات الشارحة المفصلة"
            >
              <Icons.Table size={16} />
              <span>الجداول</span>
            </button>

            <button
              type="button"
              className={`seg-pill ${activeView === "questions" ? "active" : ""}`}
              style={{ display: can("questions") ? undefined : "none" }}
              onClick={() => onSelectView("questions")}
              title="بنك النماذج والأسئلة"
            >
              <Icons.Questions size={16} />
              <span>النماذج</span>
            </button>

            {can("explorer") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "explorer" ? "active" : ""}`}
                onClick={() => onSelectView("explorer")}
                title="مستكشف وباحث بنك الأسئلة المتقدم"
              >
                <Icons.Explorer size={16} />
                <span>المستكشف</span>
              </button>
            )}

            {can("exam") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "exam" ? "active" : ""}`}
                onClick={() => onSelectView("exam")}
                title="محاكي الاختبار النهائي بوقت ودرجة"
              >
                <Icons.Exam size={16} />
                <span>الاختبار</span>
              </button>
            )}

            {can("definitions") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "definitions" ? "active" : ""}`}
                onClick={() => onSelectView("definitions")}
                title="بنك التعاريف والمصطلحات ونظام الأهمية الثلاثي"
              >
                <Icons.Definitions size={16} />
                <span>التعاريف</span>
              </button>
            )}

            {can("glossary") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "glossary" ? "active" : ""}`}
                onClick={() => onSelectView("glossary")}
                title="المعجم الأكاديمي ثنائي اللغة"
              >
                <Icons.Glossary size={16} />
                <span>المعجم</span>
              </button>
            )}

            {can("patterns") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "patterns" ? "active" : ""}`}
                onClick={() => onSelectView("patterns")}
                title="مختبر الأنماط وقواعد الحسم السريع"
              >
                <Icons.Patterns size={16} />
                <span>الأنماط</span>
              </button>
            )}

            {can("videos") && (
              <button
                type="button"
                className={`seg-pill seg-pill-pip ${activeView === "videos" ? "active" : ""}`}
                onClick={() => onSelectView("videos")}
                title="قسم جميع فيديوهات شرح Pip المتحركة"
              >
                <span className="pip-static-emblem pip-nav-ic" aria-hidden="true">
                  <img
                    src={resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg")}
                    alt=""
                    className="pip-svg-dark"
                    width={18}
                    height={18}
                  />
                  <img
                    src={resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg")}
                    alt=""
                    className="pip-svg-light"
                    width={18}
                    height={18}
                  />
                </span>
                <span>فيديوهات Pip</span>
              </button>
            )}

            {can("boards") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "boards" ? "active" : ""}`}
                onClick={() => onSelectView("boards")}
                title="معرض صور السبورة الموثقة مع التفريغ وفلتر الوضوح"
              >
                <Icons.BoardImage size={16} />
                <span>السبورة</span>
              </button>
            )}

            {can("interactive") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "interactive" ? "active" : ""}`}
                onClick={() => onSelectView("interactive")}
                title="الاستوديوهات والمحاكيات التفاعلية"
              >
                <Icons.Interactive size={16} />
                <span>التفاعلي</span>
              </button>
            )}

            {can("lab") && (
              <button
                type="button"
                className={`seg-pill ${activeView === "lab" ? "active" : ""}`}
                onClick={() => onSelectView("lab")}
                title="الملحق العملي المعزول"
              >
                <Icons.Lab size={16} />
                <span>العملي</span>
              </button>
            )}
          </div>

          {/* أدوات السلايدات المساعدة في التوبار */}
          {activeView === "slides" && (
            <div className="slide-actions-wrap" style={{ display: "inline-flex" }}>
              <span className="nav-divider"></span>
              <button
                type="button"
                className={`top-btn slide-action-btn ${autoExplainSlides ? "on" : ""}`}
                onClick={onToggleAutoExplain}
                title="إظهار أو إخفاء الشروح التلقائية"
              >
                <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18h6"/>
                  <path d="M10 22h4"/>
                  <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/>
                </svg>
                <span className="txt">شرح</span>
              </button>
            </div>
          )}
          </div>
          {navOverflow.canEnd && (
            <button
              type="button"
              className="nav-scroll-btn"
              onClick={() => scrollNavBy("end")}
              aria-label="التمرير لبقية الأقسام"
              title="التمرير لبقية الأقسام"
            >
              <Icons.ChevronLeft size={14} />
            </button>
          )}
        </div>

        {/* Top Actions: Portal Switcher, Zen Toggle, Mode Toggle, Settings */}
        <div className="top-actions">
          {/* زر البحث الشامل في كامل المقرر */}
          {onOpenGlobalSearch && (
            <button
              type="button"
              className="top-btn"
              id="btnGlobalSearch"
              onClick={onOpenGlobalSearch}
              title="البحث الشامل في المقرر (Ctrl+K أو /)"
            >
              <Icons.Search size={15} />
              <span className="txt">بحث</span>
            </button>
          )}

          {/* زر البوابة الشاملة والمقررات وحاسبة المعدل */}
          <button
            type="button"
            className="top-btn desktop-only"
            id="btnPortal"
            onClick={onOpenPortal}
            title="البوابة الشاملة للمقررات وحاسبة الدرجات والمعدل"
          >
            <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7"/>
              <rect x="14" y="3" width="7" height="7"/>
              <rect x="14" y="14" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/>
            </svg>
            <span className="txt">البوابة</span>
          </button>

          {/* زر تبديل التكبير المدمج للهواتف (S2: يحرر مساحة لظهور اسم المادة كاملاً) */}
          <button
            type="button"
            className={`top-btn mobile-zen-btn ${zenLevel > 0 ? "on" : ""}`}
            onClick={() => onZenChange(zenLevel === 0 ? 2 : 0)}
            title={zenLevel === 0 ? "تفعيل وضع التكبير الكامل" : "العودة للوضع العادي"}
            aria-label={zenLevel === 0 ? "تكبير العرض" : "الوضع العادي"}
          >
            {zenLevel === 0 ? <Icons.Maximize size={15} /> : <Icons.Minimize size={15} />}
          </button>

          {/* كبسولة الأوضاع الثلاثية (Zen Toggle) */}
          <div className="zen-toggle-group" id="zenToggleGroup" role="group" aria-label="أوضاع العرض والتكبير">
            <button
              type="button"
              data-zen="0"
              className={`zen-opt ${zenLevel === 0 ? "active" : ""}`}
              onClick={() => onZenChange(0)}
              title="الوضع العادي (عرض السايدبار والمحتوى الطبيعي)"
            >
              <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
                <line x1="9" y1="3" x2="9" y2="21"/>
              </svg>
              <span className="zen-txt">عادي</span>
            </button>
            <button
              type="button"
              data-zen="1"
              className={`zen-opt ${zenLevel === 1 ? "active" : ""}`}
              onClick={() => onZenChange(1)}
              title="وضع التركيز (توسيط المحتوى بدون تشتت)"
            >
              <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="4"/>
              </svg>
              <span className="zen-txt">تركيز</span>
            </button>
            <button
              type="button"
              data-zen="2"
              className={`zen-opt ${zenLevel === 2 ? "active" : ""}`}
              onClick={() => onZenChange(2)}
              title="وضع التكبير الكامل (ملء الشاشة)"
            >
              <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3"/>
                <path d="M21 8V5a2 2 0 0 0-2-2h-3"/>
                <path d="M3 16v3a2 2 0 0 0 2 2h3"/>
                <path d="M16 21h3a2 2 0 0 0 2-2v-3"/>
              </svg>
              <span className="zen-txt">تكبير</span>
            </button>
          </div>

          {/* تبديل النمط النهاري / المسائي */}
          <button
            type="button"
            className="top-btn"
            id="btnModeToggle"
            onClick={toggleMode}
            title={mode === "dark" ? "التبديل إلى النمط النهاري" : "التبديل إلى النمط المسائي"}
          >
            <span className="mode-ic" style={{ display: "inline-flex", alignItems: "center" }}>
              {mode === "dark" ? (
                <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5"/>
                  <line x1="12" y1="1" x2="12" y2="3"/>
                  <line x1="12" y1="21" x2="12" y2="23"/>
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                  <line x1="1" y1="12" x2="3" y2="12"/>
                  <line x1="21" y1="12" x2="23" y2="12"/>
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              ) : (
                <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )}
            </span>
            <span className="txt">{mode === "dark" ? "نهاري" : "مسائي"}</span>
          </button>

          {/* زر الحساب والمزامنة السحابية الاختيارية */}
          {onOpenAuth && (
            <button
              type="button"
              className={`top-btn usp-top-auth-btn ${user ? "is-logged" : ""}`}
              id="btnAccount"
              onClick={onOpenAuth}
              title={
                user
                  ? `الحساب المتزامن: ${getUserDisplayName(user)}`
                  : "تسجيل الدخول الاختياري لحفظ التقدم والمزامنة السحابية"
              }
              aria-label={user ? "إدارة الحساب والمزامنة" : "تسجيل الدخول"}
            >
              {user ? (
                <>
                  <span className="usp-top-avatar">
                    {getUserInitials(user)}
                    <i className={`usp-top-sync-dot is-${syncStatus}`} />
                  </span>
                  <span className="txt">{getUserDisplayName(user).split(" ")[0]}</span>
                </>
              ) : (
                <>
                  <Icons.User size={15} />
                  <span className="txt">دخول</span>
                </>
              )}
            </button>
          )}

          {/* زر دخول سريع للمشرف في التوبار العلوي (يظهر تلقائياً فقط على أجهزتك بعد أول تسجيل دخول للمشرف!) */}
          {isAdminDevice && onOpenAdmin && (
            <button
              type="button"
              className="top-btn usp-top-admin-btn"
              id="btnAdminQuick"
              onClick={() => {
                setIsSetOpen(false);
                onOpenAdmin();
              }}
              title="لوحة المشرف والإحصائيات (Ctrl+. أو Ctrl+Shift+L)"
              aria-label="فتح لوحة المشرف"
            >
              <Icons.Shield size={15} />
              <span className="txt">المشرف</span>
            </button>
          )}

          {/* زر فتح قائمة الإعدادات والثيمات (يدعم الضغط المطوّل 0.6s أو النقر الأيمن لفتح لوحة المشرف مباشرة من الأعلى) */}
          <button
            ref={btnSetRef}
            type="button"
            className={`top-btn ${isSetOpen ? "on" : ""}`}
            id="btnSet"
            onPointerDown={(e) => {
              if (!onOpenAdmin || e.button !== 0) return;
              setHoldTriggeredRef.current = false;
              clearSetHold();
              setHoldTimerRef.current = window.setTimeout(() => {
                setHoldTimerRef.current = null;
                setHoldTriggeredRef.current = true;
                setIsSetOpen(false);
                onOpenAdmin();
              }, 600);
            }}
            onPointerUp={clearSetHold}
            onPointerLeave={clearSetHold}
            onPointerCancel={clearSetHold}
            onContextMenu={(e) => {
              if (!onOpenAdmin) return;
              e.preventDefault();
              clearSetHold();
              setIsSetOpen(false);
              onOpenAdmin();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (setHoldTriggeredRef.current) {
                setHoldTriggeredRef.current = false;
                return;
              }
              setIsSetOpen((prev) => !prev);
            }}
            title="الإعدادات والثيمات"
          >
            <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            <span className="txt">إعدادات</span>
          </button>
        </div>
      </div>

      {/* لوحة الإعدادات المنسدلة المنظمة بقوائم أكورديون قابلة للطي (.setwrap) */}
      {isSetOpen && (
        <div
          ref={setPanelRef}
          className={`setwrap ${isSliderPeeking ? "is-slider-peeking" : ""}`}
          id="setPanel"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="set-acc-list">
            {/* 1. المظهر والثيمات والخطوط */}
            <div className={`set-acc-item ${openSettingGroup === "appearance" ? "is-open" : ""} ${isSliderPeeking && openSettingGroup === "appearance" ? "has-peeking-slider" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("appearance")}
                aria-expanded={openSettingGroup === "appearance"}
              >
                <div className="set-acc-head-title">
                  <Icons.Sun size={17} />
                  <span>المظهر والثيمات والأحجام</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {mode === "dark" ? "مسائي" : "نهاري"} · {currentThemeName} · {displaySizing.fontScale}%
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "appearance" && (
                <div className="set-acc-body">
                  {/* نمط الإضاءة */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="5"/>
                        <line x1="12" y1="1" x2="12" y2="3"/>
                        <line x1="12" y1="21" x2="12" y2="23"/>
                      </svg>
                      <span>نمط الإضاءة (نهاري / مسائي)</span>
                    </div>
                    <div className="setopts">
                      <button
                        type="button"
                        className={`set-opt ${mode === "dark" ? "on" : ""}`}
                        onClick={() => onChangeMode("dark")}
                      >
                        <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                        </svg>
                        <span>مسائي (داكن)</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${mode === "light" ? "on" : ""}`}
                        onClick={() => onChangeMode("light")}
                      >
                        <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="5"/>
                          <line x1="12" y1="1" x2="12" y2="3"/>
                          <line x1="12" y1="21" x2="12" y2="23"/>
                        </svg>
                        <span>نهاري (فاتح)</span>
                      </button>
                    </div>
                  </div>

                  {/* الثيمات الـ 11 مع الأقراص المقسومة 135 درجة */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                      </svg>
                      <span>الثيم — 11 ثيماً أصيلاً</span>
                    </div>
                    <div className="setopts" id="themeRow">
                      {THEME_LIST.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`set-opt ${theme === t.id ? "on" : ""}`}
                          data-t={t.id}
                          onClick={() => onChangeTheme(t.id)}
                        >
                          <span className="tdot" data-t={t.id}></span>
                          <span>{t.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* التحكم الحر بحجم الخط وعرض وحجم وكثافة الصفحة */}
                  <DisplaySizingSection
                    sizing={displaySizing}
                    onChange={onChangeDisplaySizing}
                    onReset={onResetDisplaySizing}
                    onSliderPeekChange={setIsSliderPeeking}
                  />
                </div>
              )}
            </div>

            {/* 2. قسم إعدادات الأستاذ Pip المستقل */}
            <div className={`set-acc-item ${openSettingGroup === "pip" ? "is-open" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("pip")}
                aria-expanded={openSettingGroup === "pip"}
              >
                <div className="set-acc-head-title">
                  <span className="pip-static-emblem pip-nav-ic" aria-hidden="true">
                    <img
                      src={resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg")}
                      alt=""
                      className="pip-svg-dark"
                      width={18}
                      height={18}
                    />
                    <img
                      src={resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg")}
                      alt=""
                      className="pip-svg-light"
                      width={18}
                      height={18}
                    />
                  </span>
                  <span>الأستاذ Pip (الشخصية الحية)</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {pipQualityShort} · {pipPresenceShort}
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "pip" && (
                <div className="set-acc-body">
                  <PipQualitySettings />
                </div>
              )}
            </div>

            {/* 2. تجربة بنك الأسئلة والحل */}
            <div className={`set-acc-item ${openSettingGroup === "qbank" ? "is-open" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("qbank")}
                aria-expanded={openSettingGroup === "qbank"}
              >
                <div className="set-acc-head-title">
                  <Icons.Questions size={17} />
                  <span>تجربة بنك الأسئلة والحل</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {isArabicOnly
                      ? `${expMode === "always" ? "شرح دائم" : expMode === "wrong_only" ? "عند الخطأ" : "يدوي"}`
                      : `${languageMode === "smart" ? (questionSmartMode === "word" ? "ذكي (كلمات)" : "ذكي (سياقي)") : languageMode === "en" ? "English" : languageMode === "ar" ? "عربي" : "الاثنين"} · ${expMode === "always" ? "شرح دائم" : expMode === "wrong_only" ? "عند الخطأ" : "يدوي"}`}
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "qbank" && (
                <div className="set-acc-body">
                  {/* لغة أسئلة البنك */}
                  {!isArabicOnly && (
                    <div className="setgroup">
                      <div className="setlabel">
                        <Icons.Translate size={16} />
                        <span>لغة أسئلة البنك</span>
                      </div>
                      <div className="setopts">
                        <button
                          type="button"
                          className={`set-opt ${languageMode === "ar" ? "on" : ""}`}
                          onClick={() => onLanguageChange("ar")}
                        >
                          عربي
                        </button>
                        <button
                          type="button"
                          className={`set-opt ${languageMode === "en" ? "on" : ""}`}
                          onClick={() => onLanguageChange("en")}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          className={`set-opt ${languageMode === "both" ? "on" : ""}`}
                          onClick={() => onLanguageChange("both")}
                        >
                          الاثنين
                        </button>
                        <button
                          type="button"
                          className={`set-opt ${languageMode === "smart" ? "on" : ""}`}
                          onClick={() => onLanguageChange("smart")}
                        >
                          <svg className="svg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.04z"/>
                            <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.04z"/>
                          </svg>
                          <span>ذكي (سياقي أو كلمات)</span>
                        </button>
                      </div>
                      {languageMode === "smart" && onQuestionSmartModeChange && (
                        <div className="setopts" style={{ marginTop: "8px" }}>
                          <button
                            type="button"
                            className={`set-opt ${questionSmartMode === "context" ? "on" : ""}`}
                            onClick={() => onQuestionSmartModeChange("context")}
                            title="تمرير أو ضغط على نص السؤال أو الخيار لإظهار ترجمته السياقية الكاملة"
                          >
                            <Icons.Translate size={13} />
                            <span>سياقي (جملة كاملة)</span>
                          </button>
                          <button
                            type="button"
                            className={`set-opt ${questionSmartMode === "word" ? "on" : ""}`}
                            onClick={() => onQuestionSmartModeChange("word")}
                            title="تمرير أو ضغط على أي كلمة مفردة لترجمتها حرفياً مع عباراتها ومعانيها وزر كشف الجملة"
                          >
                            <Icons.WordFocus size={13} />
                            <span>كلمات (ترجمة مفردة)</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ظهور الشرح والتعليل في البنك */}
                  <div className="setgroup" id="setGroupExp">
                    <div className="setlabel">
                      <Icons.Eye size={16} />
                      <span>ظهور الشرح والتعليل في البنك</span>
                    </div>
                    <div className="setopts" id="expModeOpts">
                      <button
                        type="button"
                        className={`set-opt ${expMode === "always" ? "on" : ""}`}
                        onClick={() => onChangeExpMode && onChangeExpMode("always")}
                        title="يفتح الشرح والتعليل تلقائياً فور الإجابة سواء كانت صائبة أو خاطئة"
                      >
                        <Icons.Check size={14} />
                        <span>دائماً (صواب وخطأ) [افتراضي]</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${expMode === "wrong_only" ? "on" : ""}`}
                        onClick={() => onChangeExpMode && onChangeExpMode("wrong_only")}
                        title="يعرض نتيجة الحل فوراً، ويفتح الشرح المفصل تلقائياً فقط إذا كانت الإجابة خاطئة"
                      >
                        <Icons.Cross size={14} />
                        <span>عند الخطأ فقط</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${expMode === "manual" ? "on" : ""}`}
                        onClick={() => onChangeExpMode && onChangeExpMode("manual")}
                        title="يكتفي بعرض صح/خطأ فوراً، ويبقى الشرح مغلقاً حتى تضغط زر عرض الشرح"
                      >
                        <Icons.Eye size={14} />
                        <span>يدوي فقط (عند النقر)</span>
                      </button>
                    </div>
                  </div>

                  {/* الترتيب واللخبطة العشوائية (داخل الإعدادات فقط) */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <Icons.Shuffle size={16} />
                      <span>اللخبطة العشوائية والمكررات</span>
                    </div>
                    <div className="setopts" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <button
                        type="button"
                        className={`set-opt ${shuffleChoices ? "on" : ""}`}
                        onClick={onToggleShuffleChoices}
                        title="خلط ترتيب خيارات كل سؤال عشوائياً بسيد متجدد عند كل إعادة تحميل للصفحة"
                      >
                        <Icons.Shuffle size={14} />
                        <span>لخبطة خيارات السؤال (عشوائي عند كل تحديث)</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${shuffleQuestions ? "on" : ""}`}
                        onClick={onToggleShuffleQuestions}
                        title="خلط ترتيب الأسئلة عشوائياً بسيد مستقل يتجدد عند كل إعادة تحميل للصفحة"
                      >
                        <Icons.List size={14} />
                        <span>لخبطة ترتيب الأسئلة (عشوائي عند كل تحديث)</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${syncTwins ? "on" : ""}`}
                        onClick={onToggleSyncTwins}
                        title="عند التفعيل، تتزامن إجابتك تلقائياً بين الأسئلة المتطابقة في النماذج المختلفة؛ وعند الإيقاف تذاكر كل سؤال على حدة"
                      >
                        <Icons.Twin size={14} />
                        <span>مزامنة حل الأسئلة المتطابقة تلقائياً</span>
                      </button>
                    </div>
                  </div>

                  {/* ميزة العلامات الملونة (Bookmarks) */}
                  <div className="setgroup" id="setGroupBookmarks">
                    <div className="setlabel">
                      <Icons.Bookmark size={16} />
                      <span>ميزة العلامات الملونة (Bookmarks)</span>
                    </div>
                    <div className="setopts" id="bmModeOpts">
                      <button
                        type="button"
                        className={`set-opt ${showBookmarks ? "on" : ""}`}
                        onClick={() => onToggleShowBookmarks && onToggleShowBookmarks(true)}
                      >
                        <Icons.Check size={14} />
                        <span>إظهار العلامات (مفعلة)</span>
                      </button>
                      <button
                        type="button"
                        className={`set-opt ${!showBookmarks ? "on" : ""}`}
                        onClick={() => onToggleShowBookmarks && onToggleShowBookmarks(false)}
                      >
                        <Icons.Cross size={14} />
                        <span>إخفاء العلامات (واجهة مبسطة)</span>
                      </button>
                    </div>
                    {onOpenBmLabelModal && (
                      <div style={{ marginTop: "8px" }}>
                        <button
                          type="button"
                          className="fchip"
                          onClick={onOpenBmLabelModal}
                          style={{ fontSize: "0.75rem" }}
                        >
                          <Icons.Pen size={12} style={{ marginInlineEnd: 4 }} />
                          <span>تخصيص أسماء ألوان العلامات (أحمر، أصفر، أخضر، أزرق)</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 3. خيارات السلايدات والشروح */}
            <div className={`set-acc-item ${openSettingGroup === "slides" ? "is-open" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("slides")}
                aria-expanded={openSettingGroup === "slides"}
              >
                <div className="set-acc-head-title">
                  <Icons.Slides size={17} />
                  <span>خيارات السلايدات والشروح</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {isArabicOnly
                      ? `${autoExplainSlides ? "شرح تلقائي" : "شرح يدوي"}`
                      : `${autoTranslateSlides ? "ترجمة تلقائية" : "الأصل الإنجليزي"} · ${autoExplainSlides ? "شرح تلقائي" : "شرح يدوي"}`}
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "slides" && (
                <div className="set-acc-body">
                  <div className="setgroup">
                    <div className="setlabel">
                      <Icons.Slides size={16} />
                      <span>عرض وتخصيص السلايدات</span>
                    </div>
                    <div className="setopts">
                      {!isArabicOnly && (
                        <button
                          type="button"
                          className={`set-opt ${autoTranslateSlides ? "on" : ""}`}
                          onClick={onToggleAutoTranslate}
                        >
                          <Icons.Translate size={14} />
                          <span>ترجمة تلقائية</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className={`set-opt ${autoExplainSlides ? "on" : ""}`}
                        onClick={onToggleAutoExplain}
                      >
                        <Icons.Tip size={14} />
                        <span>شرح تلقائي</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 4. تطبيق المنصة والأوفلاين */}
            <div className={`set-acc-item ${openSettingGroup === "app" ? "is-open" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("app")}
                aria-expanded={openSettingGroup === "app"}
              >
                <div className="set-acc-head-title">
                  <Icons.Download size={17} />
                  <span>تطبيق المنصة والأوفلاين</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {isPwaInstalled ? "مثبت أوفلاين" : "تطبيق PWA"}
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "app" && (
                <div className="set-acc-body">
                  {/* تثبيت تطبيق المنصة (PWA) */}
                  <div className="setgroup" id="setGroupPwa">
                    <div className="setlabel">
                      <Icons.Download size={16} />
                      <span>تطبيق المنصة (PWA)</span>
                    </div>
                    <div className="setopts">
                      {isPwaInstalled ? (
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 12px", background: "color-mix(in srgb, #10b981 12%, transparent)", border: "1px solid #10b981", borderRadius: "8px", color: "var(--ink)", width: "100%" }}>
                          <Icons.Check size={16} style={{ color: "#10b981" }} />
                          <span style={{ fontSize: "0.82rem", fontWeight: 700 }}>التطبيق مثبت على جهازك ويعمل أوفلاين</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          style={{ display: "inline-flex", alignItems: "center", gap: "8px", width: "100%", justifyContent: "center", padding: "8px 14px", borderRadius: "var(--r-pill)", fontWeight: 800 }}
                          onClick={onPromptPwaInstall}
                          title={isDesktop ? "تثبيت المنصة على اللابتوب (PWA)" : isIos ? "طريقة تثبيت المنصة على الشاشة الرئيسية للآيفون والآيباد" : "تثبيت المنصة كتطبيق أصيل على جهازك"}
                        >
                          <Icons.Download size={15} />
                          <span>{isDesktop ? "تثبيت المنصة على اللابتوب (PWA)" : isIos ? "طريقة التثبيت على الآيفون والآيباد" : "تثبيت المنصة كتطبيق على جهازك (PWA)"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* أدوات مساعدة: الأوفلاين والاختصارات والنسخ الاحتياطي */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <Icons.Layers size={16} />
                      <span>حزم الأوفلاين والنسخ الاحتياطي</span>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {onOpenOfflineModal && (
                        <button
                          type="button"
                          className="fchip"
                          onClick={onOpenOfflineModal}
                          style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                        >
                          <Icons.Download size={14} style={{ marginInlineEnd: 4 }} />
                          <span>حزمة الدراسة بدون إنترنت (Offline Pack)</span>
                        </button>
                      )}
                      {onOpenShortcuts && (
                        <button
                          type="button"
                          className="fchip"
                          onClick={onOpenShortcuts}
                          style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                        >
                          <Icons.Tip size={14} style={{ marginInlineEnd: 4 }} />
                          <span>دليل اختصارات لوحة المفاتيح (?)</span>
                        </button>
                      )}
                      {onExportProgress && (
                        <button
                          type="button"
                          className="fchip"
                          onClick={onExportProgress}
                          style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                        >
                          <Icons.Share size={14} style={{ marginInlineEnd: 4 }} />
                          <span>تصدير نسخة احتياطية (JSON)</span>
                        </button>
                      )}
                      {onOpenAuth && (
                        <button
                          type="button"
                          className={`fchip ${user ? "on" : ""}`}
                          onClick={() => {
                            setIsSetOpen(false);
                            onOpenAuth();
                          }}
                          style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                        >
                          {user ? (
                            <Icons.CloudCheck size={14} style={{ marginInlineEnd: 4 }} />
                          ) : (
                            <Icons.Cloud size={14} style={{ marginInlineEnd: 4 }} />
                          )}
                          <span>
                            {user
                              ? `الحساب والمزامنة (${getUserDisplayName(user)})`
                              : "تسجيل الدخول للمزامنة السحابية (اختياري)"}
                          </span>
                        </button>
                      )}
                      {onImportProgress && (
                        <>
                          <input
                            ref={importInputRef}
                            type="file"
                            accept="application/json,.json"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) onImportProgress(file);
                              e.target.value = "";
                            }}
                          />
                          <button
                            type="button"
                            className="fchip"
                            onClick={() => importInputRef.current?.click()}
                            style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                          >
                            <Icons.Upload size={14} style={{ marginInlineEnd: 4 }} />
                            <span>استيراد نسخة احتياطية (JSON)</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 5. التقدم الإجمالي والبيانات */}
            <div className={`set-acc-item ${openSettingGroup === "progress" ? "is-open" : ""}`}>
              <button
                type="button"
                className="set-acc-head"
                onClick={() => toggleSettingGroup("progress")}
                aria-expanded={openSettingGroup === "progress"}
              >
                <div className="set-acc-head-title">
                  <Icons.Target size={17} />
                  <span>التقدم الإجمالي وعن المنصة</span>
                </div>
                <div className="set-acc-head-meta">
                  <span className="set-acc-badge">
                    {Math.round(progressPct)}%
                  </span>
                  <span className="set-acc-chevron">
                    <Icons.ChevronDown size={15} />
                  </span>
                </div>
              </button>

              {openSettingGroup === "progress" && (
                <div className="set-acc-body">
                  {/* شريط التقدم وتصفير المحفوظات */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <Icons.Target size={16} />
                      <span>التقدم الإجمالي للمقرر</span>
                    </div>
                    <div className="progress-line">
                      <div className="progress-bar">
                        <i style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }} />
                      </div>
                      <span className="progress-txt">{Math.round(progressPct)}%</span>
                      {onResetProgress && (
                        <button
                          type="button"
                          className="set-opt set-danger"
                          onClick={() => {
                            if (window.confirm("هل أنت متأكد من تصفير كافة إجابات البنك والمحفوظات وعلامات المراجعة لهذا المقرر؟")) {
                              onResetProgress();
                            }
                          }}
                          title="تصفير كل المحفوظات وعلامات المراجعة"
                        >
                          <Icons.Reset size={14} />
                          <span>تصفير التقدم</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* معلومات المنصة والمطور */}
                  <div className="setgroup">
                    <div className="setlabel">
                      <Icons.Definitions size={16} />
                      <span>عن المنصة</span>
                    </div>
                    <div className="about-box">
                      <span>المنصة التعليمية الموحدة · {currentSubject.name_ar} ({currentSubject.code.toUpperCase()})</span>
                      <br />
                      <span>إعداد وتطوير: </span>
                      <a href="https://t.me/KorosSama" target="_blank" rel="noopener noreferrer">
                        <b>عبدالرحمن اسماعيل المخلافي</b>
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* مدخل علوي هادئ داخل الإعدادات بدون تمرير للتذييل — متاح من أي جهاز جديد */}
            {onOpenAdmin && (
              <div className="set-admin-strip">
                <button
                  type="button"
                  className="set-admin-trigger"
                  onClick={() => {
                    setIsSetOpen(false);
                    onOpenAdmin();
                  }}
                  title="لوحة المشرف والإحصائيات (Ctrl+. أو Ctrl+Shift+L)"
                >
                  <Icons.Shield size={13} />
                  <span>لوحة المشرف</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
