// ==============================================================================
// المنصة التعليمية الموحدة — عارض صورة السلايد بالترجمة الذكية (Smart / AR / EN)
// Supports Scroll-Synced Band AND Tap-Anchored Band · Mobile Lightbox Zoom/Pan Safe
// Pure GPU clip-path (%) · Tap-Outside Dismiss · Zero Clutter · Zero Emojis
// ==============================================================================

import React, { useState, useRef, useCallback, useEffect } from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveAssetUrl } from "../../lib/dataService";
import { resolveTranslatedSlideUrl } from "../../lib/slideTranslation";
import type { SlideImageMode, SmartBandTrigger } from "../../types";

export interface TranslatableSlideImageProps {
  imageUrl: string;
  alt: string;
  mode: SlideImageMode;
  smartTrigger?: SmartBandTrigger;
  isFlipped: boolean;
  canTranslate: boolean;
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

export const TranslatableSlideImage: React.FC<TranslatableSlideImageProps> = ({
  imageUrl,
  alt,
  mode,
  smartTrigger = "scroll",
  isFlipped,
  canTranslate,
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
  const [arBroken, setArBroken] = useState(false);
  const [band, setBand] = useState<BandState>(INACTIVE_BAND);
  const [customTouchY, setCustomTouchY] = useState<number | null>(null);
  // في وضع «بالضغط» نثبّت الشريط بنسبة مئوية على السلايد نفسه حتى يبقى على نفس السطر أثناء التمرير أو الزوم
  const [pinnedRelPct, setPinnedRelPct] = useState<number | null>(null);

  useEffect(() => {
    ensureGlobalPointerTracker();
  }, []);

  useEffect(() => {
    setArBroken(false);
    setBand(INACTIVE_BAND);
    setCustomTouchY(null);
    setPinnedRelPct(null);
  }, [imageUrl]);

  useEffect(() => {
    setCustomTouchY(null);
    setPinnedRelPct(null);
    if (smartTrigger === "tap") {
      setBand(INACTIVE_BAND);
    }
  }, [smartTrigger, mode]);

  useEffect(() => {
    if (smartPaused) {
      setPinnedRelPct(null);
      setCustomTouchY(null);
      setBand(INACTIVE_BAND);
    }
  }, [smartPaused]);

  const enSrc = resolveAssetUrl(imageUrl);
  const arSrc = resolveTranslatedSlideUrl(imageUrl);
  const translationReady = canTranslate && Boolean(arSrc) && !arBroken;

  const showingFullAr =
    translationReady &&
    ((mode === "ar" && !isFlipped) || (mode === "en" && isFlipped));

  const isSmartMode = translationReady && mode === "hover";

  const computeBandHeightPx = useCallback(
    (rectHeight: number) => {
      const stageRect = isLightbox ? lightboxViewportRef?.current?.getBoundingClientRect() : null;
      const viewportH =
        stageRect && stageRect.height > 80
          ? stageRect.height
          : window.visualViewport?.height || window.innerHeight || 720;
      const viewportW = window.visualViewport?.width || window.innerWidth || 1280;
      const isCompactMobile = isCoarsePointerDevice() || viewportW <= 768;

      if (isLightbox) {
        return isCompactMobile
          ? Math.max(64, Math.min(viewportH * 0.22, rectHeight * 0.34))
          : Math.max(82, Math.min(viewportH * 0.22, rectHeight * 0.38));
      }

      return isCompactMobile
        ? Math.max(54, Math.min(rectHeight * 0.27, Math.min(112, viewportH * 0.14)))
        : Math.max(76, Math.min(viewportH * 0.2, rectHeight * 0.38));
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
      if (heightPct < 2) {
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
      if (heightPx < 6) {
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

  // عند تغيير الزوم/السحب داخل اللايت بوكس في وضع «بالضغط»، نعيد احتساب ارتفاع الشريط بنفس الموضع المثبّت
  useEffect(() => {
    if (!isSmartMode || smartTrigger !== "tap") return;
    if (pinnedRelPct === null || smartPaused) {
      setBand((prev) => (prev.active ? INACTIVE_BAND : prev));
      return;
    }
    computeBandAtRelPct(pinnedRelPct);
  }, [isSmartMode, smartTrigger, pinnedRelPct, smartPaused, syncKey, computeBandAtRelPct]);

  // مزامنة شريط القراءة في وضع «بالتمرير» (يعمل بسلاسة في الصفحة العادية وداخل اللايت بوكس مع الزوم والسحب)
  useEffect(() => {
    if (!isSmartMode || smartTrigger !== "scroll" || smartPaused) {
      if (smartTrigger === "scroll") setBand(INACTIVE_BAND);
      return;
    }

    let rafId = 0;

    const syncBand = () => {
      rafId = 0;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const stageRect = isLightbox ? lightboxViewportRef?.current?.getBoundingClientRect() : null;
      const viewportH = window.visualViewport?.height || window.innerHeight || 720;
      const centerY =
        stageRect && stageRect.height > 80
          ? stageRect.top + stageRect.height * 0.5
          : viewportH * 0.5;

      if (isCoarsePointerDevice()) {
        const targetY = customTouchY !== null ? customTouchY : centerY;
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

    const onScrollOrResize = () => {
      if (isCoarsePointerDevice() && customTouchY !== null) {
        setCustomTouchY(null);
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncBand);
      }
    };

    // داخل اللايت بوكس: عند تغيير السحب/الزوم (syncKey) نعيد التمركز تلقائياً إن لمس المستخدم السحب
    const rafInit = window.requestAnimationFrame(syncBand);
    const stageEl = isLightbox ? lightboxViewportRef?.current : null;
    window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    stageEl?.addEventListener("scroll", onScrollOrResize, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafInit);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      stageEl?.removeEventListener("scroll", onScrollOrResize);
    };
  }, [
    isSmartMode,
    smartTrigger,
    smartPaused,
    customTouchY,
    isLightbox,
    lightboxViewportRef,
    syncKey,
    computeBandAtClientY
  ]);

  // إذا تغيّر syncKey (زوم أو سحب داخل اللايت بوكس) في وضع التمرير نُحرّر أي تثبيت لمس قديم ليواكب السحب فوراً
  const prevSyncKeyRef = useRef(syncKey);
  useEffect(() => {
    if (prevSyncKeyRef.current !== syncKey) {
      prevSyncKeyRef.current = syncKey;
      if (isLightbox && smartTrigger === "scroll" && customTouchY !== null) {
        setCustomTouchY(null);
      }
    }
  }, [syncKey, isLightbox, smartTrigger, customTouchY]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSmartMode || smartTrigger !== "scroll" || e.pointerType !== "mouse") return;
    if (smartPaused) onResumeSmart?.();
    computeBandAtClientY(e.clientY);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSmartMode || smartTrigger !== "scroll" || e.pointerType !== "mouse") return;
    setBand(INACTIVE_BAND);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    tapStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tapStartRef.current) return;
    const dx = e.clientX - tapStartRef.current.x;
    const dy = e.clientY - tapStartRef.current.y;
    const elapsed = Date.now() - tapStartRef.current.time;
    tapStartRef.current = null;
    // لا نحتسب التمرير أو السحب أو اللمس الطويل كضغطة أبداً
    if (Math.hypot(dx, dy) >= 10 || elapsed > 500) return;

    if (!isSmartMode) return;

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
        setCustomTouchY(null);
        onResumeSmart?.();
      } else {
        setCustomTouchY(e.clientY);
        computeBandAtClientY(e.clientY);
      }
    }
  };

  const handleWrapClick = () => {
    // في وضع «بالضغط» أو على الجوال في الوضع الذكي، الضغط مخصص لشريط الترجمة والتكبير يتم بزر التكبير السفلي
    if (isSmartMode && (smartTrigger === "tap" || isCoarsePointerDevice())) return;
    onOpenLightbox?.();
  };

  const primarySrc = showingFullAr ? arSrc : enSrc;

  return (
    <div
      ref={wrapRef}
      data-tsl-stage="true"
      className={`tsl-stage ${isSmartMode && !smartPaused ? "is-hover-mode" : ""} ${band.active ? "is-band-active" : ""} ${isLightbox ? "is-lightbox" : ""}`}
      style={stageStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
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
          // فور اكتمال تحميل الصورة داخل اللايت بوكس نعيد مزامنة الشريط مباشرة بأبعاد الصورة الحقيقية
          if (isSmartMode && smartTrigger === "scroll" && !smartPaused && isCoarsePointerDevice()) {
            const stageRect = isLightbox ? lightboxViewportRef?.current?.getBoundingClientRect() : null;
            const viewportH = window.visualViewport?.height || window.innerHeight || 720;
            const centerY =
              stageRect && stageRect.height > 80
                ? stageRect.top + stageRect.height * 0.5
                : viewportH * 0.5;
            computeBandAtClientY(centerY);
          }
        }}
        onError={(e) => {
          if (showingFullAr) {
            setArBroken(true);
            return;
          }
          onErrorFallback?.(e);
        }}
      />

      {/* طبقة شريط الترجمة الذكي الأفقي */}
      {isSmartMode && (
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
              className="tsl-hover-frame"
              style={{
                top: `${band.topPct}%`,
                height: `${band.heightPct}%`
              }}
              aria-hidden="true"
            />
          )}
        </>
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
  );
};
