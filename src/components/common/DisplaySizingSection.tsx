// ==============================================================================
// المنصة التعليمية الموحدة — قسم التحكم الحر بحجم الخط وأبعاد وكثافة الصفحة
// Reusable controls inside Settings Panel · Zero Emojis · Western Digits
// Supports temporary transparent live-preview mode while dragging any slider.
// ==============================================================================

import React, { useCallback, useEffect, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import {
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  PAGE_WIDTH_MAX,
  PAGE_WIDTH_MIN,
  SLIDE_SCALE_MAX,
  SLIDE_SCALE_MIN,
  clampFontScale,
  clampPageWidth,
  clampSlideScale,
  isDefaultDisplaySizing,
  type DisplaySizingPrefs,
  type PageDensity
} from "../../lib/displayPrefs";

interface DisplaySizingSectionProps {
  sizing: DisplaySizingPrefs;
  onChange?: (patch: Partial<DisplaySizingPrefs>) => void;
  onReset?: () => void;
  onSliderPeekChange?: (peeking: boolean) => void;
}

type SliderId = "font" | "width" | "slide";

interface SizeSliderRowProps {
  id: SliderId;
  isPeeking: boolean;
  icon: React.ReactNode;
  label: string;
  badge: string;
  min: number;
  max: number;
  step: number;
  value: number;
  decLabel: string;
  incLabel: string;
  decDisabled: boolean;
  incDisabled: boolean;
  onDec: () => void;
  onInc: () => void;
  onSlide: (val: number) => void;
  onPeekStart: (id: SliderId) => void;
  onPeekEnd: () => void;
  presets: Array<{ label: string; active: boolean; onClick: () => void }>;
}

const SizeSliderControl: React.FC<SizeSliderRowProps> = ({
  id,
  isPeeking,
  icon,
  label,
  badge,
  min,
  max,
  step,
  value,
  decLabel,
  incLabel,
  decDisabled,
  incDisabled,
  onDec,
  onInc,
  onSlide,
  onPeekStart,
  onPeekEnd,
  presets
}) => (
  <div className={`setgroup size-control ${isPeeking ? "is-peeking-active" : ""}`}>
    <div className="size-slider-capsule">
      <div className="size-label-row">
        <div className="setlabel" style={{ marginBottom: 0 }}>
          {icon}
          <span>{label}</span>
        </div>
        <span className="size-val-badge">{badge}</span>
      </div>
      <div className="size-slider-row">
        <button
          type="button"
          className="size-step-btn"
          aria-label={decLabel}
          disabled={decDisabled}
          onClick={onDec}
        >
          -
        </button>
        <input
          type="range"
          className="size-range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={() => onPeekStart(id)}
          onTouchStart={() => onPeekStart(id)}
          onPointerUp={onPeekEnd}
          onTouchEnd={onPeekEnd}
          onBlur={onPeekEnd}
          onChange={(e) => onSlide(Number(e.target.value))}
        />
        <button
          type="button"
          className="size-step-btn"
          aria-label={incLabel}
          disabled={incDisabled}
          onClick={onInc}
        >
          +
        </button>
      </div>
    </div>
    <div className="setopts">
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          className={`set-opt ${p.active ? "on" : ""}`}
          onClick={p.onClick}
        >
          <span>{p.label}</span>
        </button>
      ))}
    </div>
  </div>
);

const DENSITY_OPTIONS: Array<{ id: PageDensity; label: string }> = [
  { id: "compact", label: "مدمج (أوسع محتوى)" },
  { id: "normal", label: "متوازن (افتراضي)" },
  { id: "spacious", label: "مريح (مساحات أوسع)" }
];

export const DisplaySizingSection: React.FC<DisplaySizingSectionProps> = ({
  sizing,
  onChange,
  onReset,
  onSliderPeekChange
}) => {
  const [peekingId, setPeekingId] = useState<SliderId | null>(null);

  const startPeek = useCallback(
    (id: SliderId) => {
      setPeekingId(id);
      onSliderPeekChange?.(true);
    },
    [onSliderPeekChange]
  );

  const endPeek = useCallback(() => {
    setPeekingId((prev) => {
      if (prev !== null) onSliderPeekChange?.(false);
      return null;
    });
  }, [onSliderPeekChange]);

  // Always release live-preview transparency even if thumb/mouse leaves the slider track
  useEffect(() => {
    if (!peekingId) return;
    window.addEventListener("pointerup", endPeek);
    window.addEventListener("pointercancel", endPeek);
    window.addEventListener("touchend", endPeek, { passive: true });
    window.addEventListener("touchcancel", endPeek, { passive: true });
    window.addEventListener("blur", endPeek);
    return () => {
      window.removeEventListener("pointerup", endPeek);
      window.removeEventListener("pointercancel", endPeek);
      window.removeEventListener("touchend", endPeek);
      window.removeEventListener("touchcancel", endPeek);
      window.removeEventListener("blur", endPeek);
    };
  }, [peekingId, endPeek]);

  useEffect(() => {
    return () => onSliderPeekChange?.(false);
  }, [onSliderPeekChange]);

  return (
    <>
      <SizeSliderControl
        id="font"
        isPeeking={peekingId === "font"}
        icon={<Icons.Pen size={16} />}
        label="حجم الخط"
        badge={`${sizing.fontScale}%`}
        min={FONT_SCALE_MIN}
        max={FONT_SCALE_MAX}
        step={5}
        value={sizing.fontScale}
        decLabel="تصغير الخط"
        incLabel="تكبير الخط"
        decDisabled={sizing.fontScale <= FONT_SCALE_MIN}
        incDisabled={sizing.fontScale >= FONT_SCALE_MAX}
        onDec={() => onChange?.({ fontScale: clampFontScale(sizing.fontScale - 5) })}
        onInc={() => onChange?.({ fontScale: clampFontScale(sizing.fontScale + 5) })}
        onSlide={(v) => onChange?.({ fontScale: clampFontScale(v) })}
        onPeekStart={startPeek}
        onPeekEnd={endPeek}
        presets={[
          { val: 85, label: "85%" },
          { val: 100, label: "100% (افتراضي)" },
          { val: 115, label: "115%" },
          { val: 130, label: "130%" }
        ].map((o) => ({
          label: o.label,
          active: sizing.fontScale === o.val,
          onClick: () => onChange?.({ fontScale: o.val })
        }))}
      />

      <SizeSliderControl
        id="width"
        isPeeking={peekingId === "width"}
        icon={<Icons.Columns size={16} />}
        label="عرض الصفحة والمحتوى"
        badge={sizing.pageFullWidth ? "100% (كامل)" : `${sizing.pageWidth}px`}
        min={PAGE_WIDTH_MIN}
        max={PAGE_WIDTH_MAX}
        step={20}
        value={sizing.pageFullWidth ? PAGE_WIDTH_MAX : sizing.pageWidth}
        decLabel="تضييق عرض الصفحة"
        incLabel="توسيع عرض الصفحة"
        decDisabled={!sizing.pageFullWidth && sizing.pageWidth <= PAGE_WIDTH_MIN}
        incDisabled={sizing.pageFullWidth}
        onDec={() =>
          onChange?.({
            pageFullWidth: false,
            pageWidth: clampPageWidth(sizing.pageWidth - 40)
          })
        }
        onInc={() => {
          if (sizing.pageWidth >= PAGE_WIDTH_MAX) {
            onChange?.({ pageFullWidth: true });
          } else {
            onChange?.({
              pageFullWidth: false,
              pageWidth: clampPageWidth(sizing.pageWidth + 40)
            });
          }
        }}
        onSlide={(v) => onChange?.({ pageFullWidth: false, pageWidth: clampPageWidth(v) })}
        onPeekStart={startPeek}
        onPeekEnd={endPeek}
        presets={[
          { w: 860, full: false, label: "ضيق (860px)" },
          { w: 1120, full: false, label: "افتراضي (1120px)" },
          { w: 1380, full: false, label: "واسع (1380px)" },
          { w: 1600, full: true, label: "كامل الشاشة" }
        ].map((o) => ({
          label: o.label,
          active: o.full ? sizing.pageFullWidth : !sizing.pageFullWidth && sizing.pageWidth === o.w,
          onClick: () => onChange?.({ pageFullWidth: o.full, pageWidth: o.w })
        }))}
      />

      <SizeSliderControl
        id="slide"
        isPeeking={peekingId === "slide"}
        icon={<Icons.Slides size={16} />}
        label="حجم عرض السلايدات"
        badge={`${sizing.slideScale}%`}
        min={SLIDE_SCALE_MIN}
        max={SLIDE_SCALE_MAX}
        step={5}
        value={sizing.slideScale}
        decLabel="تصغير عرض السلايد"
        incLabel="تكبير عرض السلايد"
        decDisabled={sizing.slideScale <= SLIDE_SCALE_MIN}
        incDisabled={sizing.slideScale >= SLIDE_SCALE_MAX}
        onDec={() => onChange?.({ slideScale: clampSlideScale(sizing.slideScale - 5) })}
        onInc={() => onChange?.({ slideScale: clampSlideScale(sizing.slideScale + 5) })}
        onSlide={(v) => onChange?.({ slideScale: clampSlideScale(v) })}
        onPeekStart={startPeek}
        onPeekEnd={endPeek}
        presets={[
          { val: 75, label: "75% (مدمج)" },
          { val: 85, label: "85% (متوسط)" },
          { val: 100, label: "100% (افتراضي)" }
        ].map((o) => ({
          label: o.label,
          active: sizing.slideScale === o.val,
          onClick: () => onChange?.({ slideScale: o.val })
        }))}
      />

      <div className="setgroup">
        <div className="setlabel">
          <Icons.SinglePage size={16} />
          <span>هوامش وكثافة الصفحة</span>
        </div>
        <div className="setopts">
          {DENSITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`set-opt ${sizing.density === opt.id ? "on" : ""}`}
              onClick={() => onChange?.({ density: opt.id })}
            >
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      {!isDefaultDisplaySizing(sizing) && onReset && (
        <div className="size-reset-row">
          <button type="button" className="size-reset-btn" onClick={onReset}>
            <Icons.Rotate size={13} />
            <span>استعادة الأحجام الافتراضية</span>
          </button>
        </div>
      )}
    </>
  );
};
