// ==============================================================================
// المنصة التعليمية الموحدة — فقاعة ترجمة الكلمات الذكية فوق السلايد (.wtip.tsl-word-tip)
// Portal-Rendered · Viewport-Clamped (360px Safe) · Hover Keep-Alive · Zero Emojis
// Web Speech Pronunciation · Phrase Auto-Snap · One-Tap Expand · Lens Line Bridge
// ==============================================================================

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../icons/SvgIcons";
import {
  canSpeakEnglish,
  speakEnglishText,
  type ResolvedPhraseHint,
  type ResolvedWordLookup
} from "../../lib/wordTranslation";

export interface WordAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface WordTranslatePopoverProps {
  visible: boolean;
  anchorRect: WordAnchorRect | null;
  lookup: ResolvedWordLookup | null;
  isPinned: boolean;
  isTouch: boolean;
  canExpandPrev: boolean;
  canExpandNext: boolean;
  canRevealLine: boolean;
  lineBandRevealed: boolean;
  onExpandPrev: () => void;
  onExpandNext: () => void;
  onSelectPhrase: (phrase: ResolvedPhraseHint) => void;
  onToggleRevealLine: () => void;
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
  canRevealLine,
  lineBandRevealed,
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

  useEffect(() => {
    if (!visible) return;
    openTimeRef.current = Date.now();

    const openScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    const handleScroll = () => {
      if (Math.abs(window.scrollY - openScrollY) > 28) {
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
      // السماح بالنقر على كلمة أخرى فوق السلايد ليُعالجه السلايد نفسه دون إغلاق مزدوج
      if (target instanceof HTMLElement && target.closest("[data-tsl-stage='true']")) return;
      onClose();
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutsidePointerDown, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
    };
  }, [visible, onClose]);

  if (!visible || !anchorRect || !lookup || typeof document === "undefined") {
    return null;
  }

  const vw = window.innerWidth || 1000;
  const vh = window.innerHeight || 800;
  const safeMargin = 10;
  const maxWidth = Math.min(340, Math.max(220, vw - safeMargin * 2));
  const anchorCenterX = (anchorRect.left + anchorRect.right) * 0.5;
  const left = Math.min(
    Math.max(safeMargin, anchorCenterX - maxWidth * 0.5),
    Math.max(safeMargin, vw - maxWidth - safeMargin)
  );

  // نفضّل العرض أسفل الكلمة مباشرة، وننقلها أعلى الكلمة إذا اقتربت من أسفل الشاشة حتى لا تُغطيها
  const estimatedHeight =
    118 +
    (lookup.altSenses ? 22 : 0) +
    (lookup.subjectContext ? 32 : 0) +
    (lookup.detectedPhrase ? 38 : 0);
  const spaceBelow = vh - anchorRect.bottom;
  const spaceAbove = anchorRect.top;
  const placeAbove = spaceBelow < estimatedHeight + 14 && spaceAbove > spaceBelow;
  const top = placeAbove
    ? Math.max(safeMargin, anchorRect.top - estimatedHeight - 4)
    : Math.min(vh - estimatedHeight - safeMargin, Math.max(safeMargin, anchorRect.bottom + 4));

  const showSpeaker = canSpeakEnglish();
  const hasFooterActions = canExpandPrev || canExpandNext || canRevealLine;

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
        className={`wtip tsl-word-tip ${isPinned ? "is-pinned" : ""} ${placeAbove ? "is-above" : "is-below"}`}
        style={{
          left: `${left}px`,
          top: `${top}px`,
          width: `${maxWidth}px`,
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
        <div className="tsl-word-tip-scroll">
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
            title="اضغط لتحديد العبارة الكاملة على الصفحة"
            onClick={() => onSelectPhrase(lookup.detectedPhrase!)}
          >
            <span className="tsl-word-phrase-lbl">في العبارة:</span>
            <span className="tsl-word-phrase-en" dir="ltr">
              {lookup.detectedPhrase.text}
            </span>
            <span className="tsl-word-phrase-ar">{lookup.detectedPhrase.arabic}</span>
          </button>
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
            {canRevealLine && (
              <button
                type="button"
                className={`tsl-word-act-btn is-line-btn ${lineBandRevealed ? "is-on" : ""}`}
                onClick={onToggleRevealLine}
                title="إظهار أو إخفاء ترجمة Google Lens للسطر كاملاً"
              >
                <Icons.Translate size={11} />
                <span>{lineBandRevealed ? "إخفاء السطر" : "كشف السطر"}</span>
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
