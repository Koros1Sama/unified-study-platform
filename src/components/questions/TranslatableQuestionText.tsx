// ==============================================================================
// المنصة التعليمية الموحدة — محرك الترجمة الحرفية على مستوى الكلمة لنصوص الأسئلة والخيارات
// Reuses Offline EN->AR Lexicon (6,902 Words + 1,406 Phrases) + Lemmatizer + Phrase Snap
// Desktop Hover (Warm Dwell) · Mobile Safe-Tap (No Accidental Answer Submit) · Zero Emojis
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cleanArabicOnly } from "../../lib/textUtils";
import {
  buildWordLineFromText,
  getCachedGlobalLexicon,
  loadGlobalLexicon,
  resolveWordRangeTranslation,
  type GlobalLexiconPayload,
  type ResolvedPhraseHint
} from "../../lib/wordTranslation";
import {
  WordTranslatePopover,
  type WordAnchorRect
} from "../slides/WordTranslatePopover";
import type { GlossaryData } from "../../types";

export interface TranslatableQuestionTextProps {
  text: string;
  fullArabic?: string;
  subjectGlossary?: GlossaryData | null;
  insideOptionButton?: boolean;
  className?: string;
}

interface TextWordSel {
  startIdx: number;
  endIdx: number;
  pinned: boolean;
  isTouch: boolean;
}

export const TranslatableQuestionText: React.FC<TranslatableQuestionTextProps> = ({
  text,
  fullArabic,
  subjectGlossary = null,
  insideOptionButton = false,
  className
}) => {
  const rootRef = useRef<HTMLSpanElement>(null);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCloseRef = useRef<number>(0);
  const insidePopoverRef = useRef<boolean>(false);
  const lastPointerTypeRef = useRef<string>("mouse");

  const [lexicon, setLexicon] = useState<GlobalLexiconPayload | null>(() => getCachedGlobalLexicon());
  const [sel, setSel] = useState<TextWordSel | null>(null);
  const [anchorRect, setAnchorRect] = useState<WordAnchorRect | null>(null);

  const tokenized = useMemo(() => buildWordLineFromText(text), [text]);
  const cleanCtxAr = useMemo(() => (fullArabic ? cleanArabicOnly(fullArabic) : ""), [fullArabic]);

  const clearTimers = useCallback(() => {
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimers();
    insidePopoverRef.current = false;
    lastCloseRef.current = Date.now();
    setSel(null);
    setAnchorRect(null);
  }, [clearTimers]);

  useEffect(() => {
    if (lexicon) return;
    let active = true;
    loadGlobalLexicon().then((loaded) => {
      if (active && loaded) setLexicon(loaded);
    });
    return () => {
      active = false;
    };
  }, [lexicon]);

  useEffect(() => {
    dismiss();
  }, [text, dismiss]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (insidePopoverRef.current) return;
      setSel((prev) => {
        if (!prev || prev.pinned) return prev;
        lastCloseRef.current = Date.now();
        return null;
      });
    }, 180);
  }, []);

  const activeMeta = useMemo(() => {
    if (!sel || tokenized.wordLine.words.length === 0) return null;
    const maxIdx = tokenized.wordLine.words.length - 1;
    const sIdx = Math.max(0, Math.min(sel.startIdx, maxIdx));
    const eIdx = Math.max(sIdx, Math.min(sel.endIdx, maxIdx));

    const lookup = resolveWordRangeTranslation({
      line: tokenized.wordLine,
      startIdx: sIdx,
      endIdx: eIdx,
      subjectGlossary,
      lexicon
    });

    return {
      startIdx: sIdx,
      endIdx: eIdx,
      lookup,
      canExpandPrev: sIdx > 0,
      canExpandNext: eIdx < maxIdx
    };
  }, [sel, tokenized.wordLine, subjectGlossary, lexicon]);

  // حساب المستطيل الجامع للكلمة أو العبارة المحددة ومزامنته مع التكبير والتمرير
  useEffect(() => {
    if (!activeMeta) {
      setAnchorRect(null);
      return;
    }

    let rafId = 0;
    const syncRect = () => {
      rafId = 0;
      const container = rootRef.current;
      if (!container) return;
      let left = Number.POSITIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      let foundAny = false;

      for (let i = activeMeta.startIdx; i <= activeMeta.endIdx; i++) {
        const el = container.querySelector<HTMLElement>(`[data-widx="${i}"]`);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        foundAny = true;
        if (r.left < left) left = r.left;
        if (r.top < top) top = r.top;
        if (r.right > right) right = r.right;
        if (r.bottom > bottom) bottom = r.bottom;
      }

      if (foundAny) {
        setAnchorRect({ left, right, top, bottom });
      }
    };
    const scheduleSync = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncRect);
    };

    syncRect();
    const vv = window.visualViewport;
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    vv?.addEventListener("resize", scheduleSync, { passive: true });
    vv?.addEventListener("scroll", scheduleSync, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
    };
  }, [activeMeta]);

  const readWordIdx = (target: EventTarget | null): number | null => {
    if (!(target instanceof HTMLElement)) return null;
    const wordEl = target.closest<HTMLElement>("[data-widx]");
    if (!wordEl || !rootRef.current?.contains(wordEl)) return null;
    const raw = wordEl.getAttribute("data-widx");
    if (raw === null) return null;
    const idx = Number(raw);
    return Number.isInteger(idx) && idx >= 0 ? idx : null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    lastPointerTypeRef.current = e.pointerType || "mouse";
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse" || insidePopoverRef.current) return;
    if (sel?.pinned) return;

    const idx = readWordIdx(e.target);
    if (idx === null) {
      if (dwellTimerRef.current) {
        clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
      if (sel && !sel.pinned) scheduleHide();
      return;
    }

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (sel && sel.startIdx === idx && sel.endIdx === idx) return;

    if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    const isWarm = Boolean(sel) || Date.now() - lastCloseRef.current < 320;
    dwellTimerRef.current = setTimeout(() => {
      setSel({ startIdx: idx, endIdx: idx, pinned: false, isTouch: false });
    }, isWarm ? 25 : 85);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse") return;
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (sel && !sel.pinned && !insidePopoverRef.current) {
      scheduleHide();
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    const idx = readWordIdx(e.target);
    const isTouch =
      lastPointerTypeRef.current !== "mouse" ||
      (typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches);

    // على الحاسوب داخل زر الخيار: نترك النقر يختار الإجابة مباشرة لأن التمرير بالماوس يترجم الكلمة بالفعل
    if (insideOptionButton && !isTouch) {
      return;
    }

    if (idx === null) return;

    e.stopPropagation();
    if (insideOptionButton && isTouch) {
      e.preventDefault();
    }

    clearTimers();
    if (sel && sel.pinned && sel.startIdx === idx && sel.endIdx === idx) {
      dismiss();
      return;
    }

    setSel({ startIdx: idx, endIdx: idx, pinned: true, isTouch });
  };

  const handleSelectPhrase = useCallback((phrase: ResolvedPhraseHint) => {
    setSel((prev) =>
      prev
        ? { ...prev, startIdx: phrase.startIdx, endIdx: phrase.endIdx, pinned: true }
        : { startIdx: phrase.startIdx, endIdx: phrase.endIdx, pinned: true, isTouch: false }
    );
  }, []);

  const phraseRange =
    activeMeta && activeMeta.startIdx === activeMeta.endIdx && activeMeta.lookup.detectedPhrase
      ? {
          start: activeMeta.lookup.detectedPhrase.startIdx,
          end: activeMeta.lookup.detectedPhrase.endIdx
        }
      : null;

  return (
    <>
      <span
        ref={rootRef}
        data-qt-word-root="true"
        className={`qt-word-root ${className || ""}`}
        dir="ltr"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
      >
        {tokenized.segments.map((seg, i) => {
          if (seg.kind !== "word" || seg.wordIdx === undefined) {
            return <React.Fragment key={i}>{seg.text}</React.Fragment>;
          }
          const wIdx = seg.wordIdx;
          const isSelected = Boolean(activeMeta && wIdx >= activeMeta.startIdx && wIdx <= activeMeta.endIdx);
          const isPhrasePreview = Boolean(
            !isSelected && phraseRange && wIdx >= phraseRange.start && wIdx <= phraseRange.end
          );

          return (
            <span
              key={i}
              data-widx={wIdx}
              className={`qt-word ${isSelected ? "is-active" : ""} ${
                isSelected && sel?.pinned ? "is-pinned" : ""
              } ${isPhrasePreview ? "is-phrase-preview" : ""}`}
            >
              {seg.text}
            </span>
          );
        })}
      </span>

      {activeMeta && sel && (
        <WordTranslatePopover
          visible={Boolean(anchorRect)}
          anchorRect={anchorRect}
          lookup={activeMeta.lookup}
          isPinned={sel.pinned}
          isTouch={sel.isTouch}
          canExpandPrev={activeMeta.canExpandPrev}
          canExpandNext={activeMeta.canExpandNext}
          contextTextAr={cleanCtxAr || undefined}
          ownerRef={rootRef}
          onExpandPrev={() =>
            setSel((prev) =>
              prev && prev.startIdx > 0 ? { ...prev, startIdx: prev.startIdx - 1, pinned: true } : prev
            )
          }
          onExpandNext={() =>
            setSel((prev) =>
              prev && activeMeta.canExpandNext ? { ...prev, endIdx: prev.endIdx + 1, pinned: true } : prev
            )
          }
          onSelectPhrase={handleSelectPhrase}
          onClose={dismiss}
          onMouseEnterPopover={() => {
            insidePopoverRef.current = true;
            clearTimers();
          }}
          onMouseLeavePopover={() => {
            insidePopoverRef.current = false;
            if (!sel.pinned) {
              scheduleHide();
            }
          }}
        />
      )}
    </>
  );
};
