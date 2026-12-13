// ==============================================================================
// المنصة التعليمية الموحدة — فقاعة ترجمة الكلمات الذكية (.wtip.tsl-word-tip)
// Portal-Rendered · Pinch-Zoom Dynamic Scaling (1/vv.scale) · Measured Height
// Hover Bridge · Web Speech Pronunciation · Phrase Auto-Snap · Contextual Bridge
// ==============================================================================

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../icons/SvgIcons";
import {
  canSpeakEnglish,
  speakEnglishText,
  type ResolvedPhraseHint,
  type ResolvedWordLookup
} from "../../lib/wordTranslation";
import {
  broadcastPopoverOpen,
  computeZoomAwarePopoverBox,
  createPopoverInstanceId,
  getVisualViewportMetrics,
  subscribeOtherPopoverOpen,
  useVisualViewportRevision,
  type PopoverAnchorRect
} from "../../lib/viewportPopover";

export type WordAnchorRect = PopoverAnchorRect;

export interface WordTranslatePopoverProps {
  visible: boolean;
  anchorRect: WordAnchorRect | null;
  lookup: ResolvedWordLookup | null;
  isPinned: boolean;
  isTouch: boolean;
  canExpandPrev: boolean;
  canExpandNext: boolean;
  canRevealLine?: boolean;
  lineBandRevealed?: boolean;
  contextTextAr?: string;
  ownerRef?: React.RefObject<HTMLElement | null>;
  onExpandPrev: () => void;
  onExpandNext: () => void;
  onSelectPhrase: (phrase: ResolvedPhraseHint) => void;
  onToggleRevealLine?: () => void;
  onClose: () => void;
  onMouseEnterPopover?: () => void;
  onMouseLeavePopover?: () => void;
}

export const WordTranslatePopover: React.FC<WordTranslatePopoverProps> = ({
  visible,
  anchorRect,
  lookup,
  isPinned,
  isTouch,
  canExpandPrev,
  canExpandNext,
  canRevealLine = false,
  lineBandRevealed = false,
  contextTextAr,
  ownerRef,
  onExpandPrev,
  onExpandNext,
  onSelectPhrase,
  onToggleRevealLine,
  onClose,
  onMouseEnterPopover,
  onMouseLeavePopover
}) => {
  const tipRef = useRef<HTMLDivElement>(null);
  const openTimeRef = useRef<number>(0);
  const instanceIdRef = useRef<number>(0);
  if (instanceIdRef.current === 0) {
    instanceIdRef.current = createPopoverInstanceId();
  }
  const [measuredH, setMeasuredH] = useState<number>(0);
  const [showInlineContext, setShowInlineContext] = useState(false);

  // إعادة الحساب تلقائياً عند التكبير بإصبعين أو تحريك نافذة التكبير
  const vvRev = useVisualViewportRevision(visible);

  useEffect(() => {
    setShowInlineContext(false);
    if (!visible) setMeasuredH(0);
  }, [lookup?.sourceText, visible]);

  useLayoutEffect(() => {
    if (!visible || !tipRef.current) return;
    const h = tipRef.current.offsetHeight;
    if (h > 0 && Math.abs(h - measuredH) > 2) {
      setMeasuredH(h);
    }
  }, [visible, lookup, showInlineContext, vvRev, measuredH]);

  useEffect(() => {
    if (!visible) return;
    openTimeRef.current = Date.now();
    broadcastPopoverOpen(instanceIdRef.current);
    const unsubOther = subscribeOtherPopoverOpen(instanceIdRef.current, onClose);

    let openScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    let lastScale = getVisualViewportMetrics().scale;
    const handleScroll = () => {
      const curScale = getVisualViewportMetrics().scale;
      // تجاهل إزاحة التمرير التلقائية التي يسببها التكبير بالإصبعين أثناء تغيّر نسبة التكبير
      if (Math.abs(curScale - lastScale) > 0.04) {
        lastScale = curScale;
        openScrollY = window.scrollY;
        return;
      }
      if (Math.abs(window.scrollY - openScrollY) > Math.max(24, 56 / curScale)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (Date.now() - openTimeRef.current < 260) return;
      const target = e.target as Node | null;
      if (tipRef.current && target && tipRef.current.contains(target)) return;
      if (ownerRef?.current && target && ownerRef.current.contains(target)) return;
      if (
        !ownerRef &&
        target instanceof HTMLElement &&
        (target.closest("[data-tsl-stage='true']") || target.closest("[data-qt-word-root='true']"))
      ) {
        return;
      }
      onClose();
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutsidePointerDown, { passive: true });

    return () => {
      unsubOther();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
    };
  }, [visible, onClose, ownerRef]);

  if (!visible || !anchorRect || !lookup || typeof document === "undefined") {
    return null;
  }

  const cleanContextAr = (contextTextAr || "").trim();
  const hasContextBridge = Boolean(cleanContextAr);

  const estimatedVisualHeight =
    118 +
    (lookup.altSenses ? 24 : 0) +
    (lookup.subjectContext ? 36 : 0) +
    (lookup.detectedPhrase ? 44 : 0) +
    (showInlineContext && hasContextBridge ? 56 : 0);

  const box = computeZoomAwarePopoverBox({
    anchorRect,
    maxVisualWidth: 340,
    measuredVisualHeight: measuredH || undefined,
    estimatedVisualHeight,
    visualMargin: 10,
    visualGap: 5,
    maxViewportHeightRatio: 0.44
  });

  const showSpeaker = canSpeakEnglish();
  const hasFooterActions = canExpandPrev || canExpandNext || canRevealLine || hasContextBridge;

  const content = (
    <>
      {isTouch && (
        <div
          className="wtip-backdrop"
          style={{ position: "fixed", inset: 0, zIndex: 99980, background: "transparent" }}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        />
      )}

      <div
        ref={tipRef}
        className={`wtip tsl-word-tip ${isPinned ? "is-pinned" : ""} ${box.placeAbove ? "is-above" : "is-below"}`}
        style={{
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.visualWidth}px`,
          transform: box.scale !== 1 ? `scale(${box.scale})` : undefined,
          transformOrigin: "top left",
          zIndex: 99990
        }}
        role="tooltip"
        dir="rtl"
        onMouseEnter={onMouseEnterPopover}
        onMouseLeave={onMouseLeavePopover}
        onPointerEnter={onMouseEnterPopover}
        onPointerLeave={onMouseLeavePopover}
        onPointerMove={(e) => {
          e.stopPropagation();
          onMouseEnterPopover?.();
        }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <div className="tsl-word-tip-scroll" style={{ maxHeight: `${box.visualMaxHeight}px` }}>
          <div className="tsl-word-tip-head">
            <div className="tsl-word-tip-en-wrap" dir="ltr">
              <span className="tsl-word-tip-en">{lookup.sourceText}</span>
              {showSpeaker && (
                <button
                  type="button"
                  className="tsl-word-tip-icon-btn"
                  title="نطق الكلمة بالإنجليزية"
                  aria-label="نطق الكلمة بالإنجليزية"
                  onClick={() => speakEnglishText(lookup.sourceText)}
                >
                  <Icons.Volume size={13} />
                </button>
              )}
            </div>

            <div className="tsl-word-tip-meta">
              {lookup.pos && (
                <span className={`tsl-word-pos ${lookup.fromSubjectGlossary ? "is-subject" : ""}`}>
                  {lookup.pos}
                </span>
              )}
              {(isTouch || isPinned) && (
                <button
                  type="button"
                  className="tsl-word-tip-icon-btn"
                  onClick={onClose}
                  aria-label="إغلاق"
                  title="إغلاق"
                >
                  <Icons.Cross size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="tsl-word-tip-ar">{lookup.arabic}</div>

          {lookup.altSenses && (
            <div className="tsl-word-tip-alt">
              <span>معانٍ أخرى:</span> {lookup.altSenses}
            </div>
          )}

          {lookup.subjectContext && (
            <div className="tsl-word-tip-ctx">{lookup.subjectContext}</div>
          )}

          {lookup.detectedPhrase && (
            <button
              type="button"
              className="tsl-word-phrase-chip"
              title="اضغط لتحديد العبارة الكاملة"
              onClick={() => onSelectPhrase(lookup.detectedPhrase!)}
            >
              <span className="tsl-word-phrase-lbl">في العبارة:</span>
              <span className="tsl-word-phrase-en" dir="ltr">
                {lookup.detectedPhrase.text}
              </span>
              <span className="tsl-word-phrase-ar">{lookup.detectedPhrase.arabic}</span>
            </button>
          )}

          {showInlineContext && hasContextBridge && (
            <div className="tsl-word-inline-context">
              <div className="tsl-word-inline-context-lbl">الترجمة السياقية الكاملة:</div>
              <div>{cleanContextAr}</div>
            </div>
          )}

          {hasFooterActions && (
            <div className="tsl-word-tip-actions">
              {canExpandPrev && (
                <button
                  type="button"
                  className="tsl-word-act-btn"
                  onClick={onExpandPrev}
                  title="ضمّ الكلمة السابقة إلى التحديد"
                >
                  + السابق
                </button>
              )}
              {canExpandNext && (
                <button
                  type="button"
                  className="tsl-word-act-btn"
                  onClick={onExpandNext}
                  title="ضمّ الكلمة التالية إلى التحديد"
                >
                  + التالي
                </button>
              )}
              {canRevealLine && onToggleRevealLine && (
                <button
                  type="button"
                  className={`tsl-word-act-btn is-line-btn ${lineBandRevealed ? "is-on" : ""}`}
                  onClick={onToggleRevealLine}
                  title="إظهار أو إخفاء ترجمة Google Lens السياقية للسطر كاملاً"
                >
                  <Icons.Translate size={11} />
                  <span>{lineBandRevealed ? "إخفاء السطر" : "كشف السطر"}</span>
                </button>
              )}
              {hasContextBridge && (
                <button
                  type="button"
                  className={`tsl-word-act-btn is-line-btn ${showInlineContext ? "is-on" : ""}`}
                  onClick={() => setShowInlineContext((v) => !v)}
                  title="إظهار أو إخفاء الترجمة السياقية الكاملة للجملة"
                >
                  <Icons.Translate size={11} />
                  <span>{showInlineContext ? "إخفاء السياق" : "ترجمة الجملة"}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );

  return createPortal(content, document.body);
};
