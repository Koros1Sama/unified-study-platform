// ==============================================================================
// المنصة التعليمية الموحدة — عارض صورة السلايد بالترجمة الذكية (Smart / AR / EN)
// Scroll-Synced & Tap-Anchored Band · Native Pinch-Zoom (visualViewport) Safe
// Mobile Lightbox Scale/Pan/Transition Safe · Pure GPU clip-path (%) · Zero Emojis
// ==============================================================================

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import { resolveOriginalSlideUrl, resolveTranslatedSlideUrl } from "../../lib/slideTranslation";
import {
  getCachedGlobalLexicon,
  hitTestSlideWord,
  loadGlobalLexicon,
  loadSlideWordIndex,
  resolveWordRangeTranslation,
  type GlobalLexiconPayload,
  type ResolvedPhraseHint,
  type SlideWordIndex
} from "../../lib/wordTranslation";
import { WordTranslatePopover, type WordAnchorRect } from "./WordTranslatePopover";
import type { GlossaryData, SlideImageMode, SmartBandTrigger } from "../../types";

export interface TranslatableSlideImageProps {
  imageUrl: string;
  alt: string;
  mode: SlideImageMode;
  smartTrigger?: SmartBandTrigger;
  isFlipped: boolean;
  canTranslate: boolean;
  disableTranslation?: boolean;
  subjectGlossary?: GlossaryData | null;
  smartPaused?: boolean;
  onResumeSmart?: () => void;
  onToggleFlip?: () => void;
  stageStyle?: React.CSSProperties;
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
  draggable?: boolean;
  loading?: "lazy" | "eager";
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
  onErrorFallback?: React.ReactEventHandler<HTMLImageElement>;
  onOpenLightbox?: () => void;
  isLightbox?: boolean;
  lightboxViewportRef?: React.RefObject<HTMLDivElement | null>;
  syncKey?: string;
}

interface WordSelectionState {
  lineIdx: number;
  startIdx: number;
  endIdx: number;
  pinned: boolean;
  isTouch: boolean;
}

interface BandState {
  active: boolean;
  topPct: number;
  bottomPct: number;
  heightPct: number;
}

const INACTIVE_BAND: BandState = { active: false, topPct: 50, bottomPct: 50, heightPct: 0 };

// متتبع مشترك خفيف لموضع المؤشر لتحديث شريط القراءة أثناء التمرير على الحاسوب
const sharedPointer = { x: -1, y: -1, insideViewport: false };
let globalPointerAttached = false;

function ensureGlobalPointerTracker() {
  if (globalPointerAttached || typeof window === "undefined") return;
  globalPointerAttached = true;
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        sharedPointer.x = e.clientX;
        sharedPointer.y = e.clientY;
        sharedPointer.insideViewport = true;
      }
    },
    { passive: true }
  );
  document.addEventListener(
    "mouseleave",
    () => {
      sharedPointer.insideViewport = false;
    },
    { passive: true }
  );
}

function isCoarsePointerDevice(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches;
}

/**
 * يحسب المركز والارتفاع المرئيين الفعليين بإحداثيات الـ Layout Viewport
 * (نفس نظام إحداثيات getBoundingClientRect و clientY)، حتى أثناء التكبير الأصلي بإصبعين (visualViewport)
 * أو داخل عارض التكبير (Lightbox).
 */
function getVisibleViewportMetrics(stageEl?: HTMLDivElement | null) {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  const vvScale = vv && vv.scale > 0 ? vv.scale : 1;
  const vvTop = vv ? vv.offsetTop : 0;
  const vvHeight =
    vv && vv.height > 40 ? vv.height : typeof window !== "undefined" ? window.innerHeight || 720 : 720;
  const vvWidth =
    vv && vv.width > 40 ? vv.width : typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
  const vvBottom = vvTop + vvHeight;

  if (stageEl) {
    const sr = stageEl.getBoundingClientRect();
    if (sr.height > 60) {
      const visTop = Math.max(sr.top, vvTop);
      const visBottom = Math.min(sr.bottom, vvBottom);
      if (visBottom - visTop > 40) {
        return {
          centerY: (visTop + visBottom) * 0.5,
          visibleH: visBottom - visTop,
          vvWidth,
          vvScale
        };
      }
      return {
        centerY: sr.top + sr.height * 0.5,
        visibleH: sr.height,
        vvWidth,
        vvScale
      };
    }
  }

  return {
    centerY: vvTop + vvHeight * 0.5,
    visibleH: vvHeight,
    vvWidth,
    vvScale
  };
}

export const TranslatableSlideImage: React.FC<TranslatableSlideImageProps> = ({
  imageUrl,
  alt,
  mode,
  smartTrigger = "scroll",
  isFlipped,
  canTranslate,
  disableTranslation = false,
  subjectGlossary = null,
  smartPaused = false,
  onResumeSmart,
  onToggleFlip,
  stageStyle,
  imgClassName,
  imgStyle,
  draggable,
  loading = "lazy",
  onLoad,
  onErrorFallback,
  onOpenLightbox,
  isLightbox = false,
  lightboxViewportRef,
  syncKey
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tapStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const hadMultiTouchRef = useRef(false);
  const customTouchYRef = useRef<number | null>(null);

  // مؤقتات التمرير الدافئ لوضع ترجمة الكلمات (Hover Dwell + 180ms Safe Grace)
  const wordDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wordHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWordCloseTimeRef = useRef<number>(0);
  const isInsideWordPopoverRef = useRef<boolean>(false);

  const [arBroken, setArBroken] = useState(false);
  const [useLocalEnFallback, setUseLocalEnFallback] = useState(false);
  const [band, setBand] = useState<BandState>(INACTIVE_BAND);
  // في وضع «بالضغط» نثبّت الشريط بنسبة مئوية على السلايد نفسه حتى يبقى على نفس السطر أثناء التمرير أو التكبير
  const [pinnedRelPct, setPinnedRelPct] = useState<number | null>(null);

  // حالة وضع ترجمة الكلمات
  const [wordIndex, setWordIndex] = useState<SlideWordIndex | null>(null);
  const [wordIndexLoaded, setWordIndexLoaded] = useState(false);
  const [globalLexicon, setGlobalLexicon] = useState<GlobalLexiconPayload | null>(() => getCachedGlobalLexicon());
  const [wordSel, setWordSel] = useState<WordSelectionState | null>(null);
  const [wordAnchorRect, setWordAnchorRect] = useState<WordAnchorRect | null>(null);
  const [isOverWord, setIsOverWord] = useState(false);
  const [lineRevealedFromWord, setLineRevealedFromWord] = useState(false);

  const clearWordTimers = useCallback(() => {
    if (wordDwellTimerRef.current) {
      clearTimeout(wordDwellTimerRef.current);
      wordDwellTimerRef.current = null;
    }
    if (wordHideTimerRef.current) {
      clearTimeout(wordHideTimerRef.current);
      wordHideTimerRef.current = null;
    }
  }, []);

  const dismissWordSelection = useCallback(() => {
    clearWordTimers();
    isInsideWordPopoverRef.current = false;
    lastWordCloseTimeRef.current = Date.now();
    setWordSel(null);
    setWordAnchorRect(null);
    setLineRevealedFromWord(false);
    setPinnedRelPct(null);
    setBand(INACTIVE_BAND);
  }, [clearWordTimers]);

  useEffect(() => {
    ensureGlobalPointerTracker();
    return () => clearWordTimers();
  }, [clearWordTimers]);

  useEffect(() => {
    setArBroken(false);
    setUseLocalEnFallback(false);
    setBand(INACTIVE_BAND);
    customTouchYRef.current = null;
    setPinnedRelPct(null);
    setWordIndex(null);
    setWordIndexLoaded(false);
    dismissWordSelection();
  }, [imageUrl, dismissWordSelection]);

  useEffect(() => {
    customTouchYRef.current = null;
    setPinnedRelPct(null);
    if (smartTrigger === "tap" || smartTrigger === "word") {
      setBand(INACTIVE_BAND);
    }
    if (smartTrigger !== "word" || mode !== "hover") {
      dismissWordSelection();
      setIsOverWord(false);
    }
  }, [smartTrigger, mode, dismissWordSelection]);

  useEffect(() => {
    if (smartPaused) {
      customTouchYRef.current = null;
      setPinnedRelPct(null);
      setBand(INACTIVE_BAND);
      dismissWordSelection();
    }
  }, [smartPaused, dismissWordSelection]);

  const cdnEnSrc = resolveOriginalSlideUrl(imageUrl);
  const localEnSrc = resolveLocalAssetUrl(imageUrl);
  const enSrc = useLocalEnFallback ? localEnSrc : cdnEnSrc;
  const arSrc = resolveTranslatedSlideUrl(imageUrl);
  const translationReady = !disableTranslation && canTranslate && Boolean(arSrc) && !arBroken;

  const showingFullAr =
    translationReady &&
    ((mode === "ar" && !isFlipped) || (mode === "en" && isFlipped));

  const isWordMode = !disableTranslation && mode === "hover" && smartTrigger === "word";
  const isSmartMode = !disableTranslation && ((translationReady && mode === "hover") || isWordMode);

  // تحميل خريطة الكلمات والقاموس العام عند تفعيل وضع «كلمات» فقط (Lazy + Cached)
  useEffect(() => {
    if (!isWordMode || !imageUrl) return;
    let active = true;

    loadSlideWordIndex(imageUrl).then((idx) => {
      if (!active) return;
      setWordIndex(idx);
      setWordIndexLoaded(true);
    });

    if (!globalLexicon) {
      loadGlobalLexicon().then((lex) => {
        if (active && lex) setGlobalLexicon(lex);
      });
    }

    return () => {
      active = false;
    };
  }, [isWordMode, imageUrl, globalLexicon]);

  const computeBandHeightPx = useCallback(
    (rectHeight: number) => {
      const stageEl = isLightbox ? lightboxViewportRef?.current : null;
      const { visibleH, vvWidth, vvScale } = getVisibleViewportMetrics(stageEl);
      const isCompactMobile = isCoarsePointerDevice() || vvWidth * vvScale <= 768;

      if (isLightbox) {
        const minPx = (isCompactMobile ? 56 : 78) / vvScale;
        return Math.max(minPx, Math.min(visibleH * 0.22, rectHeight * 0.36));
      }

      if (isCompactMobile) {
        // الحفاظ على ارتفاع بصري متزن (~18-20% من الشاشة المرئية) حتى عند التكبير بالإصبعين 2x-4x
        const minPx = 48 / vvScale;
        const maxPx = 122 / vvScale;
        return Math.max(minPx, Math.min(rectHeight * 0.28, Math.min(maxPx, visibleH * 0.2)));
      }

      return Math.max(76 / vvScale, Math.min(visibleH * 0.2, rectHeight * 0.38));
    },
    [isLightbox, lightboxViewportRef]
  );

  const computeBandAtRelPct = useCallback(
    (relPct: number) => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
        return;
      }
      const bandH = computeBandHeightPx(rect.height);
      const halfPct = ((bandH / rect.height) * 100) * 0.5;
      const clampedCenter = Math.max(0, Math.min(100, relPct));
      const topPct = Math.max(0, clampedCenter - halfPct);
      const botPctEdge = Math.min(100, clampedCenter + halfPct);
      const heightPct = Math.max(0, botPctEdge - topPct);
      if (heightPct < 0.4) {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
        return;
      }
      setBand({
        active: true,
        topPct,
        bottomPct: Math.max(0, 100 - botPctEdge),
        heightPct
      });
    },
    [computeBandHeightPx]
  );

  const computeBandAtClientY = useCallback(
    (clientY: number) => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
        return;
      }

      const bandH = computeBandHeightPx(rect.height);
      const halfBand = bandH * 0.5;
      const relY = clientY - rect.top;

      if (relY + halfBand <= 0 || relY - halfBand >= rect.height) {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
        return;
      }

      const topPx = Math.max(0, Math.min(rect.height, relY - halfBand));
      const botEdge = Math.max(0, Math.min(rect.height, relY + halfBand));
      const heightPx = Math.max(0, botEdge - topPx);
      if (heightPx < 4) {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
        return;
      }

      const topPct = (topPx / rect.height) * 100;
      const bottomPct = Math.max(0, ((rect.height - botEdge) / rect.height) * 100);
      const heightPct = Math.max(0, 100 - topPct - bottomPct);
      setBand({ active: true, topPct, bottomPct, heightPct });
    },
    [computeBandHeightPx]
  );

  // وضع «بالضغط» أو عند كشف السطر من فقاعة الكلمة: إعادة احتساب ارتفاع الشريط المثبّت عند التكبير/التحجيم
  useEffect(() => {
    if (!isSmartMode || (smartTrigger !== "tap" && !(smartTrigger === "word" && lineRevealedFromWord))) {
      return;
    }
    if (pinnedRelPct === null || smartPaused) {
      setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
      return;
    }

    let rafId = 0;
    const syncPinned = () => {
      rafId = 0;
      computeBandAtRelPct(pinnedRelPct);
    };
    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncPinned);
    };

    syncPinned();
    const postTransitionTimer = isLightbox ? window.setTimeout(syncPinned, 180) : 0;
    const vv = window.visualViewport;
    const el = wrapRef.current;

    window.addEventListener("resize", schedule, { passive: true });
    vv?.addEventListener("resize", schedule, { passive: true });
    el?.addEventListener("transitionend", schedule, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (postTransitionTimer) window.clearTimeout(postTransitionTimer);
      window.removeEventListener("resize", schedule);
      vv?.removeEventListener("resize", schedule);
      el?.removeEventListener("transitionend", schedule);
    };
  }, [isSmartMode, smartTrigger, lineRevealedFromWord, pinnedRelPct, smartPaused, isLightbox, syncKey, computeBandAtRelPct]);

  // حساب صندوق التظليل المئوي والترجمة الفورية للكلمة/العبارة النشطة
  const activeWordMeta = useMemo(() => {
    if (!isWordMode || !wordIndex || !wordSel) return null;
    const line = wordIndex.lines[wordSel.lineIdx];
    if (!line || line.words.length === 0) return null;

    const sIdx = Math.max(0, Math.min(wordSel.startIdx, line.words.length - 1));
    const eIdx = Math.max(sIdx, Math.min(wordSel.endIdx, line.words.length - 1));
    const firstW = line.words[sIdx];
    const lastW = line.words[eIdx];
    const minX = firstW.x;
    const maxX = lastW.x + lastW.w;

    const lookup = resolveWordRangeTranslation({
      line,
      startIdx: sIdx,
      endIdx: eIdx,
      subjectGlossary,
      lexicon: globalLexicon,
      contextOverrides: wordIndex.contextOverrides
    });

    let phraseBox: { leftPct: number; topPct: number; widthPct: number; heightPct: number } | null = null;
    if (sIdx === eIdx && lookup.detectedPhrase) {
      const pf = line.words[lookup.detectedPhrase.startIdx];
      const pl = line.words[lookup.detectedPhrase.endIdx];
      if (pf && pl) {
        phraseBox = {
          leftPct: pf.x * 100,
          topPct: line.y * 100,
          widthPct: (pl.x + pl.w - pf.x) * 100,
          heightPct: line.h * 100
        };
      }
    }

    return {
      line,
      startIdx: sIdx,
      endIdx: eIdx,
      minX,
      maxX,
      leftPct: minX * 100,
      topPct: line.y * 100,
      widthPct: (maxX - minX) * 100,
      heightPct: line.h * 100,
      phraseBox,
      lookup,
      canExpandPrev: sIdx > 0,
      canExpandNext: eIdx < line.words.length - 1
    };
  }, [isWordMode, wordIndex, wordSel, subjectGlossary, globalLexicon]);

  // مزامنة موقع فقاعة الترجمة مع إحداثيات الكلمة المحددة (آمن مع التكبير واللايت بوكس والتمرير)
  useEffect(() => {
    if (!activeWordMeta) {
      setWordAnchorRect(null);
      return;
    }

    let rafId = 0;
    const syncAnchor = () => {
      rafId = 0;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      setWordAnchorRect({
        left: rect.left + activeWordMeta.minX * rect.width,
        right: rect.left + activeWordMeta.maxX * rect.width,
        top: rect.top + activeWordMeta.line.y * rect.height,
        bottom: rect.top + (activeWordMeta.line.y + activeWordMeta.line.h) * rect.height
      });
    };
    const scheduleSync = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncAnchor);
    };

    syncAnchor();
    const postTransitionTimer = isLightbox ? window.setTimeout(syncAnchor, 180) : 0;
    const stageEl = isLightbox ? lightboxViewportRef?.current : null;
    const el = wrapRef.current;
    const vv = window.visualViewport;
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    vv?.addEventListener("resize", scheduleSync, { passive: true });
    vv?.addEventListener("scroll", scheduleSync, { passive: true });
    stageEl?.addEventListener("scroll", scheduleSync, { passive: true });
    el?.addEventListener("transitionend", scheduleSync, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (postTransitionTimer) window.clearTimeout(postTransitionTimer);
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      stageEl?.removeEventListener("scroll", scheduleSync);
      el?.removeEventListener("transitionend", scheduleSync);
    };
  }, [activeWordMeta, syncKey, isLightbox, lightboxViewportRef]);

  const scheduleHideWordPopover = useCallback(() => {
    if (wordHideTimerRef.current) clearTimeout(wordHideTimerRef.current);
    wordHideTimerRef.current = setTimeout(() => {
      if (isInsideWordPopoverRef.current) return;
      setWordSel((prev) => {
        if (!prev || prev.pinned) return prev;
        lastWordCloseTimeRef.current = Date.now();
        return null;
      });
    }, 180);
  }, []);

  // إغلاق الشريط المكشوف من وضع «كلمات» بزر Escape
  useEffect(() => {
    if (!lineRevealedFromWord) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLineRevealedFromWord(false);
        setPinnedRelPct(null);
        setBand(INACTIVE_BAND);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lineRevealedFromWord]);

  // وضع «بالتمرير»: مزامنة دقيقة مع تمرير الصفحة + التكبير الأصلي بإصبعين (visualViewport) + اللايت بوكس (scale/pan/transition)
  const prevSyncKeyRef = useRef(syncKey);
  useEffect(() => {
    if (!isSmartMode || smartTrigger !== "scroll" || smartPaused) {
      if (smartTrigger === "scroll") setBand(INACTIVE_BAND);
      return;
    }

    if (prevSyncKeyRef.current !== syncKey) {
      prevSyncKeyRef.current = syncKey;
      if (isLightbox) {
        customTouchYRef.current = null;
      }
    }

    let rafId = 0;

    const syncBand = () => {
      rafId = 0;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const stageEl = isLightbox ? lightboxViewportRef?.current : null;
      const { centerY } = getVisibleViewportMetrics(stageEl);

      if (isCoarsePointerDevice()) {
        const targetY = customTouchYRef.current !== null ? customTouchYRef.current : centerY;
        computeBandAtClientY(targetY);
      } else if (
        sharedPointer.insideViewport &&
        sharedPointer.x >= rect.left &&
        sharedPointer.x <= rect.right &&
        sharedPointer.y >= rect.top &&
        sharedPointer.y <= rect.bottom
      ) {
        computeBandAtClientY(sharedPointer.y);
      } else {
        setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
      }
    };

    const onViewportOrScroll = () => {
      if (isCoarsePointerDevice() && customTouchYRef.current !== null) {
        customTouchYRef.current = null;
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncBand);
      }
    };

    const rafInit = window.requestAnimationFrame(syncBand);
    // في اللايت بوكس عند التكبير بزر + أو النقر المزدوج يوجد انتقال CSS مدته 150ms، فنعيد المزامنة فور انتهائه
    const postTransitionTimer = isLightbox ? window.setTimeout(syncBand, 180) : 0;

    const stageEl = isLightbox ? lightboxViewportRef?.current : null;
    const el = wrapRef.current;
    const vv = window.visualViewport;

    window.addEventListener("scroll", onViewportOrScroll, { passive: true, capture: true });
    window.addEventListener("resize", onViewportOrScroll, { passive: true });
    vv?.addEventListener("scroll", onViewportOrScroll, { passive: true });
    vv?.addEventListener("resize", onViewportOrScroll, { passive: true });
    stageEl?.addEventListener("scroll", onViewportOrScroll, { passive: true });
    el?.addEventListener("transitionend", onViewportOrScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && el) {
      ro = new ResizeObserver(onViewportOrScroll);
      ro.observe(el);
      if (stageEl) ro.observe(stageEl);
    }

    return () => {
      window.cancelAnimationFrame(rafInit);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (postTransitionTimer) window.clearTimeout(postTransitionTimer);
      window.removeEventListener("scroll", onViewportOrScroll, true);
      window.removeEventListener("resize", onViewportOrScroll);
      vv?.removeEventListener("scroll", onViewportOrScroll);
      vv?.removeEventListener("resize", onViewportOrScroll);
      stageEl?.removeEventListener("scroll", onViewportOrScroll);
      el?.removeEventListener("transitionend", onViewportOrScroll);
      ro?.disconnect();
    };
  }, [
    isSmartMode,
    smartTrigger,
    smartPaused,
    isLightbox,
    lightboxViewportRef,
    syncKey,
    computeBandAtClientY
  ]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;

    // وضع ترجمة الكلمات على الحاسوب: نفس سلاسة Hover الاختبارات مع تأخير دافئ لمنع الوميض
    if (isWordMode) {
      // عند كشف السطر السياقي يدوياً نجمّد التمرير المؤقت حتى لا تعود الفقاعة لتغطية السطر العربي أثناء قراءته
      if (lineRevealedFromWord) {
        if (isOverWord) setIsOverWord(false);
        return;
      }
      if (!wordIndex || isInsideWordPopoverRef.current) return;
      if ((e.target as HTMLElement | null)?.closest(".tsl-word-tip")) return;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const hit = hitTestSlideWord(wordIndex, nx, ny, "mouse");

      setIsOverWord(Boolean(hit));

      // إذا ثبّت المستخدم كلمة بالضغط، لا نبدّلها تلقائياً بمجرد تحريك الماوس
      if (wordSel?.pinned) return;

      if (hit) {
        if (smartPaused) onResumeSmart?.();
        if (wordHideTimerRef.current) {
          clearTimeout(wordHideTimerRef.current);
          wordHideTimerRef.current = null;
        }
        if (
          wordSel &&
          wordSel.lineIdx === hit.lineIdx &&
          wordSel.startIdx === hit.wordIdx &&
          wordSel.endIdx === hit.wordIdx
        ) {
          return;
        }
        if (wordDwellTimerRef.current) clearTimeout(wordDwellTimerRef.current);
        const isWarm = Boolean(wordSel) || Date.now() - lastWordCloseTimeRef.current < 320;
        const delayMs = isWarm ? 28 : 95;
        wordDwellTimerRef.current = setTimeout(() => {
          setLineRevealedFromWord(false);
          setPinnedRelPct(null);
          setBand(INACTIVE_BAND);
          setWordSel({
            lineIdx: hit.lineIdx,
            startIdx: hit.wordIdx,
            endIdx: hit.wordIdx,
            pinned: false,
            isTouch: false
          });
        }, delayMs);
      } else {
        if (wordDwellTimerRef.current) {
          clearTimeout(wordDwellTimerRef.current);
          wordDwellTimerRef.current = null;
        }
        if (wordSel && !wordSel.pinned && !isInsideWordPopoverRef.current) {
          scheduleHideWordPopover();
        }
      }
      return;
    }

    if (!isSmartMode || smartTrigger !== "scroll") return;
    if (smartPaused) onResumeSmart?.();
    computeBandAtClientY(e.clientY);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    if (isWordMode) {
      setIsOverWord(false);
      if (wordDwellTimerRef.current) {
        clearTimeout(wordDwellTimerRef.current);
        wordDwellTimerRef.current = null;
      }
      if (wordSel && !wordSel.pinned) {
        scheduleHideWordPopover();
      }
      return;
    }
    if (!isSmartMode || smartTrigger !== "scroll") return;
    setBand(INACTIVE_BAND);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.add(e.pointerId);
    if (activePointersRef.current.size > 1) {
      // إيماءة تكبير بإصبعين: نلغي أي ضغطة معلّقة حتى لا يثبت الشريط على موضع أحد الإصبعين
      hadMultiTouchRef.current = true;
      tapStartRef.current = null;
      return;
    }
    tapStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    tapStartRef.current = null;
    if (activePointersRef.current.size === 0) {
      hadMultiTouchRef.current = false;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (hadMultiTouchRef.current) {
      tapStartRef.current = null;
      if (activePointersRef.current.size === 0) {
        hadMultiTouchRef.current = false;
      }
      return;
    }

    if (!tapStartRef.current) return;
    const dx = e.clientX - tapStartRef.current.x;
    const dy = e.clientY - tapStartRef.current.y;
    const elapsed = Date.now() - tapStartRef.current.time;
    tapStartRef.current = null;
    // لا نحتسب التمرير أو السحب أو اللمس الطويل كضغطة أبداً
    if (Math.hypot(dx, dy) >= 10 || elapsed > 500) return;

    if (!isSmartMode) return;

    // وضع «كلمات»: الضغط على كلمة يثبّت ترجمتها على الحاسوب أو يفتحها على الجوال، والضغط في الفراغ يُخفيها
    if (smartTrigger === "word") {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;

      if (smartPaused) onResumeSmart?.();

      if (wordIndex) {
        // إذا كان السطر العربي مكشوفاً وضغط المستخدم داخله أو على زر الإخفاء، نطوي السطر أولاً ليعود للإنجليزية بسلاسة
        if (lineRevealedFromWord && band.active) {
          const relPct = ny * 100;
          if (relPct >= band.topPct && relPct <= band.topPct + band.heightPct) {
            clearWordTimers();
            setLineRevealedFromWord(false);
            setPinnedRelPct(null);
            setBand(INACTIVE_BAND);
            return;
          }
        }

        const isTouch = e.pointerType !== "mouse";
        const hit = hitTestSlideWord(wordIndex, nx, ny, isTouch ? "touch" : "mouse");
        clearWordTimers();

        if (!hit) {
          dismissWordSelection();
          return;
        }

        if (
          wordSel &&
          wordSel.pinned &&
          wordSel.lineIdx === hit.lineIdx &&
          wordSel.startIdx === hit.wordIdx &&
          wordSel.endIdx === hit.wordIdx
        ) {
          dismissWordSelection();
          return;
        }

        setLineRevealedFromWord(false);
        setPinnedRelPct(null);
        setBand(INACTIVE_BAND);
        setWordSel({
          lineIdx: hit.lineIdx,
          startIdx: hit.wordIdx,
          endIdx: hit.wordIdx,
          pinned: true,
          isTouch
        });
        return;
      }

      // احتياطي ذكي للصفحات التي لم تُولّد خريطة كلماتها بعد: يعمل الضغط كشريط سطر حتى لا تتعطل الصفحة
      if (translationReady) {
        const relPct = ny * 100;
        if (band.active && relPct >= band.topPct && relPct <= band.topPct + band.heightPct) {
          setPinnedRelPct(null);
          setBand(INACTIVE_BAND);
        } else {
          setLineRevealedFromWord(true);
          setPinnedRelPct(relPct);
          computeBandAtRelPct(relPct);
        }
      }
      return;
    }

    // وضع «بالضغط»: يعمل على الجوال والحاسوب، وداخل اللايت بوكس وخارجه
    if (smartTrigger === "tap") {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return;
      const relPct = ((e.clientY - rect.top) / rect.height) * 100;
      if (relPct < 0 || relPct > 100) return;

      if (smartPaused) onResumeSmart?.();

      // إذا ضغط المستخدم داخل نفس الشريط المفتوح حالياً نُخفيه بلطف، وإلا ننقله للسطر الجديد
      if (band.active && relPct >= band.topPct && relPct <= band.topPct + band.heightPct) {
        setPinnedRelPct(null);
        setBand(INACTIVE_BAND);
      } else {
        setPinnedRelPct(relPct);
        computeBandAtRelPct(relPct);
      }
      return;
    }

    // وضع «بالتمرير» على الجوال: اللمسة السريعة تحرك الشريط لموضع الإصبع أو تستأنفه بعد الإخفاء
    if (e.pointerType !== "mouse") {
      if (smartPaused) {
        customTouchYRef.current = null;
        onResumeSmart?.();
      } else {
        customTouchYRef.current = e.clientY;
        computeBandAtClientY(e.clientY);
      }
    }
  };

  const handleWrapClick = () => {
    // في وضعي «بالضغط» أو «كلمات» أو على الجوال في الوضع الذكي، الضغط مخصص للترجمة والتكبير يتم بزر التكبير السفلي
    if (isSmartMode && (smartTrigger === "tap" || smartTrigger === "word" || isCoarsePointerDevice())) return;
    onOpenLightbox?.();
  };

  const handleToggleRevealLineFromWord = useCallback(() => {
    if (!activeWordMeta || !translationReady) return;
    if (lineRevealedFromWord) {
      setLineRevealedFromWord(false);
      setPinnedRelPct(null);
      setBand(INACTIVE_BAND);
    } else {
      const centerPct = (activeWordMeta.line.y + activeWordMeta.line.h * 0.5) * 100;
      // نغلق فقاعة الكلمة فوراً حتى لا تغطي السطر العربي المكشوف، ونبقي شريط Google Lens مفتوحاً بوضوح كامل
      clearWordTimers();
      isInsideWordPopoverRef.current = false;
      lastWordCloseTimeRef.current = Date.now();
      setWordSel(null);
      setWordAnchorRect(null);
      setIsOverWord(false);
      setLineRevealedFromWord(true);
      setPinnedRelPct(centerPct);
      computeBandAtRelPct(centerPct);
    }
  }, [activeWordMeta, translationReady, lineRevealedFromWord, computeBandAtRelPct, clearWordTimers]);

  const handleSelectDetectedPhrase = useCallback((phrase: ResolvedPhraseHint) => {
    setWordSel((prev) =>
      prev
        ? {
            ...prev,
            startIdx: phrase.startIdx,
            endIdx: phrase.endIdx,
            pinned: true
          }
        : null
    );
  }, []);

  const primarySrc = showingFullAr ? arSrc : enSrc;

  return (
    <>
    <div
      ref={wrapRef}
      data-tsl-stage="true"
      className={`tsl-stage ${isSmartMode && !smartPaused && !isWordMode ? "is-hover-mode" : ""} ${
        isWordMode ? "is-word-mode" : ""
      } ${isWordMode && isOverWord ? "is-over-word" : ""} ${band.active ? "is-band-active" : ""} ${
        isLightbox ? "is-lightbox" : ""
      }`}
      style={stageStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onClick={handleWrapClick}
    >
      <img
        src={primarySrc}
        alt={alt}
        className={imgClassName}
        style={imgStyle}
        draggable={draggable}
        loading={loading}
        decoding="async"
        crossOrigin={primarySrc.startsWith("http") ? "anonymous" : undefined}
        onLoad={(e) => {
          onLoad?.(e);
          if (isSmartMode && smartTrigger === "scroll" && !smartPaused && isCoarsePointerDevice()) {
            const stageEl = isLightbox ? lightboxViewportRef?.current : null;
            const { centerY } = getVisibleViewportMetrics(stageEl);
            computeBandAtClientY(centerY);
          } else if (isSmartMode && smartTrigger === "tap" && pinnedRelPct !== null && !smartPaused) {
            computeBandAtRelPct(pinnedRelPct);
          }
        }}
        onError={(e) => {
          if (showingFullAr) {
            setArBroken(true);
            return;
          }
          if (!useLocalEnFallback && cdnEnSrc !== localEnSrc) {
            setUseLocalEnFallback(true);
            return;
          }
          onErrorFallback?.(e);
        }}
      />

      {/* طبقة شريط الترجمة الذكي الأفقي */}
      {translationReady && mode === "hover" && (
        <>
          <img
            src={arSrc}
            alt=""
            aria-hidden="true"
            className={`tsl-hover-overlay ${imgClassName || ""}`}
            style={{
              ...imgStyle,
              opacity: band.active ? 1 : 0,
              clipPath: band.active
                ? `inset(${band.topPct}% 0% ${band.bottomPct}% 0%)`
                : "inset(50% 0% 50% 0%)"
            }}
            draggable={false}
            loading={isLightbox ? "eager" : "lazy"}
            decoding="async"
            crossOrigin={arSrc.startsWith("http") ? "anonymous" : undefined}
            onError={() => setArBroken(true)}
          />

          {band.active && (
            <div
              className={`tsl-hover-frame ${lineRevealedFromWord && isWordMode ? "has-dismiss" : ""}`}
              style={{
                top: `${band.topPct}%`,
                height: `${band.heightPct}%`
              }}
              aria-hidden={!(lineRevealedFromWord && isWordMode)}
            >
              {lineRevealedFromWord && isWordMode && (
                <button
                  type="button"
                  className={`tsl-band-dismiss-btn ${band.topPct < 11 ? "is-below-edge" : ""}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLineRevealedFromWord(false);
                    setPinnedRelPct(null);
                    setBand(INACTIVE_BAND);
                  }}
                  title="إخفاء السطر العربي والعودة لترجمة الكلمات (Esc)"
                  aria-label="إخفاء السطر العربي"
                >
                  <Icons.Cross size={11} />
                  <span>إخفاء السطر</span>
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* طبقة تظليل الكلمة/العبارة النشطة في وضع «كلمات» (عنصر DOM واحد فقط بلا ثقل) */}
      {isWordMode && activeWordMeta && !lineRevealedFromWord && (
        <>
          {activeWordMeta.phraseBox && (
            <div
              className="tsl-word-phrase-hl"
              style={{
                left: `${activeWordMeta.phraseBox.leftPct}%`,
                top: `${activeWordMeta.phraseBox.topPct}%`,
                width: `${activeWordMeta.phraseBox.widthPct}%`,
                height: `${activeWordMeta.phraseBox.heightPct}%`
              }}
              aria-hidden="true"
            />
          )}
          <div
            className={`tsl-word-hl ${wordSel?.pinned ? "is-pinned" : ""}`}
            style={{
              left: `${activeWordMeta.leftPct}%`,
              top: `${activeWordMeta.topPct}%`,
              width: `${activeWordMeta.widthPct}%`,
              height: `${activeWordMeta.heightPct}%`
            }}
            aria-hidden="true"
          />
        </>
      )}

      {/* شارة إرشادية خفيفة في وضع «كلمات» تميّز الصفحة المفعّلة عن بقية الصفحات */}
      {isWordMode && wordIndex && !activeWordMeta && !lineRevealedFromWord && !isLightbox && (
        <span className="tsl-word-ready-badge">
          <Icons.WordFocus size={11} />
          <span>{isCoarsePointerDevice() ? "اضغط على أي كلمة للترجمة" : "مرّر الماوس على أي كلمة للترجمة"}</span>
        </span>
      )}

      {isWordMode && wordIndexLoaded && !wordIndex && !isLightbox && (
        <span
          className="tsl-word-unindexed-badge"
          title="خريطة الكلمات غير جاهزة لهذه الصفحة بعد؛ يمكنك الضغط على أي سطر لكشف ترجمته السياقية"
        >
          اضغط على أي سطر لكشف الترجمة
        </span>
      )}

      {/* زر عكس لغة السلايد الفردي (سفلي صغير بوضعي عربي/إنجليزي فقط، مخفي في الوضع الذكي) */}
      {translationReady && mode !== "hover" && !isLightbox && onToggleFlip && (
        <button
          type="button"
          className={`tsl-flip-btn ${isFlipped ? "is-flipped" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlip();
          }}
          title={
            showingFullAr
              ? "إرجاع هذه الشريحة إلى الإنجليزية"
              : "ترجمة صورة هذه الشريحة إلى العربية"
          }
          aria-pressed={isFlipped}
        >
          <Icons.Translate size={12} />
          <span>{showingFullAr ? "EN" : "عربي"}</span>
        </button>
      )}
    </div>

    {/* فقاعة ترجمة الكلمة/العبارة كشقيق مستقل خارج .tsl-stage لمنع تسرب أحداث React Portal */}
    {isWordMode && activeWordMeta && wordSel && (
      <WordTranslatePopover
        visible={Boolean(wordAnchorRect)}
        anchorRect={wordAnchorRect}
        lookup={activeWordMeta.lookup}
        isPinned={wordSel.pinned}
        isTouch={wordSel.isTouch}
        canExpandPrev={activeWordMeta.canExpandPrev}
        canExpandNext={activeWordMeta.canExpandNext}
        canRevealLine={translationReady}
        lineBandRevealed={lineRevealedFromWord}
        ownerRef={wrapRef}
        onExpandPrev={() =>
          setWordSel((prev) =>
            prev && prev.startIdx > 0 ? { ...prev, startIdx: prev.startIdx - 1, pinned: true } : prev
          )
        }
        onExpandNext={() =>
          setWordSel((prev) =>
            prev && activeWordMeta.canExpandNext ? { ...prev, endIdx: prev.endIdx + 1, pinned: true } : prev
          )
        }
        onSelectPhrase={handleSelectDetectedPhrase}
        onToggleRevealLine={handleToggleRevealLineFromWord}
        onClose={dismissWordSelection}
        onMouseEnterPopover={() => {
          isInsideWordPopoverRef.current = true;
          clearWordTimers();
        }}
        onMouseLeavePopover={() => {
          isInsideWordPopoverRef.current = false;
          if (!wordSel.pinned) {
            scheduleHideWordPopover();
          }
        }}
      />
    )}
    </>
  );
};
