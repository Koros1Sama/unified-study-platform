// ==============================================================================
// المنصة التعليمية الموحدة — شريط أوضاع ترجمة السلايدات (ذكي [تمرير | ضغط] / عربي / إنجليزي)
// Nested subordinate trigger switch inside the active Smart pill · Zero Emojis
// ==============================================================================

import React from "react";
import { Icons } from "../icons/SvgIcons";
import type { SlideImageMode, SmartBandTrigger } from "../../types";

export interface SlideTranslationModeBarProps {
  mode: SlideImageMode;
  onChangeMode: (mode: SlideImageMode) => void;
  smartTrigger?: SmartBandTrigger;
  onChangeSmartTrigger?: (trigger: SmartBandTrigger) => void;
  variant?: "toolbar" | "lightbox";
  isFlipped?: boolean;
  onToggleFlip?: () => void;
}

export const SlideTranslationModeBar: React.FC<SlideTranslationModeBarProps> = ({
  mode,
  onChangeMode,
  smartTrigger = "scroll",
  onChangeSmartTrigger,
  variant = "toolbar",
  isFlipped = false,
  onToggleFlip
}) => {
  const isLb = variant === "lightbox";
  const isSmartActive = mode === "hover";

  return (
    <div
      className={`tsl-mode-bar ${isLb ? "is-lb" : ""}`}
      role="group"
      aria-label={isLb ? "وضع ترجمة الصورة" : "وضع ترجمة السلايدات"}
    >
      {!isLb && (
        <span className="tsl-mode-label" aria-hidden="true">
          <Icons.Translate size={12} />
        </span>
      )}

      {/* خيار الترجمة الذكية مع المبدّل الفرعي (تمرير / ضغط) مدمجاً بداخله كخيار تابع له حصراً */}
      <div className={`tsl-smart-pill ${isSmartActive ? "active" : ""}`}>
        <button
          type="button"
          className={`tsl-smart-main ${isSmartActive ? "active" : ""}`}
          aria-pressed={isSmartActive}
          title="الترجمة الذكية: شريط ترجمة أفقي فوق السطر المطلوب فقط"
          onClick={() => onChangeMode("hover")}
        >
          <span>ذكي</span>
        </button>

        {isSmartActive && onChangeSmartTrigger && (
          <div
            className="tsl-smart-sub"
            role="radiogroup"
            aria-label="طريقة تفعيل الشريط الذكي"
          >
            <button
              type="button"
              role="radio"
              aria-checked={smartTrigger === "scroll"}
              className={`tsl-smart-sub-btn ${smartTrigger === "scroll" ? "is-on" : ""}`}
              title="يتحرّك شريط الترجمة تلقائياً مع التمرير أو المؤشر"
              onClick={() => onChangeSmartTrigger("scroll")}
            >
              <Icons.ScrollVertical size={10} />
              <span>تمرير</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={smartTrigger === "tap"}
              className={`tsl-smart-sub-btn ${smartTrigger === "tap" ? "is-on" : ""}`}
              title="يظهر شريط الترجمة فقط عند الضغط على السطر الذي تريده"
              onClick={() => onChangeSmartTrigger("tap")}
            >
              <Icons.TapRipple size={10} />
              <span>ضغط</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className={`tsl-mode-btn ${mode === "ar" ? "active" : ""}`}
        aria-pressed={mode === "ar"}
        title="عرض جميع السلايدات مترجمة للعربية مع زر عكس فردي للإنجليزية"
        onClick={() => onChangeMode("ar")}
      >
        عربي
      </button>

      <button
        type="button"
        className={`tsl-mode-btn ${mode === "en" ? "active" : ""}`}
        aria-pressed={mode === "en"}
        title="عرض جميع السلايدات بالإنجليزية مع زر ترجمة فردي للعربية"
        onClick={() => onChangeMode("en")}
      >
        {isLb ? "EN" : "إنجليزي"}
      </button>

      {isLb && !isSmartActive && onToggleFlip && (
        <button
          type="button"
          className={`tsl-mode-btn ${isFlipped ? "active" : ""}`}
          onClick={onToggleFlip}
          title="عكس لغة هذه الشريحة فقط"
          aria-pressed={isFlipped}
        >
          <Icons.Translate size={12} />
        </button>
      )}
    </div>
  );
};
