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
  hasLineTranslation?: boolean;
  variant?: "toolbar" | "lightbox";
  isFlipped?: boolean;
  onToggleFlip?: () => void;
}

export const SlideTranslationModeBar: React.FC<SlideTranslationModeBarProps> = ({
  mode,
  onChangeMode,
  smartTrigger = "scroll",
  onChangeSmartTrigger,
  hasLineTranslation = true,
  variant = "toolbar",
  isFlipped = false,
  onToggleFlip
}) => {
  const isLb = variant === "lightbox";
  const isSmartActive = mode === "hover";
  const activeTrigger: SmartBandTrigger = hasLineTranslation ? smartTrigger : "word";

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

      {/* خيار الترجمة الذكية مع المبدّل الفرعي (تمرير / ضغط / كلمات) مدمجاً بداخله كخيار تابع له حصراً */}
      <div className={`tsl-smart-pill ${isSmartActive ? "active" : ""}`}>
        <button
          type="button"
          className={`tsl-smart-main ${isSmartActive ? "active" : ""}`}
          aria-pressed={isSmartActive}
          title={
            hasLineTranslation
              ? "الترجمة الذكية: شريط ترجمة أفقي فوق السطر أو ترجمة فورية على مستوى الكلمة"
              : "الترجمة الذكية على مستوى الكلمة عند التمرير بالماوس أو الضغط"
          }
          onClick={() => {
            onChangeMode("hover");
            if (!hasLineTranslation && onChangeSmartTrigger) {
              onChangeSmartTrigger("word");
            }
          }}
        >
          <span>ذكي</span>
        </button>

        {isSmartActive && onChangeSmartTrigger && (
          <div
            className="tsl-smart-sub"
            role="radiogroup"
            aria-label="طريقة تفعيل الشريط الذكي"
          >
            {hasLineTranslation && (
              <>
                <button
                  type="button"
                  role="radio"
                  aria-checked={activeTrigger === "scroll"}
                  className={`tsl-smart-sub-btn ${activeTrigger === "scroll" ? "is-on" : ""}`}
                  title="ترجمة سياقية للسطر (Google Lens) تتحرك تلقائياً مع التمرير أو المؤشر"
                  onClick={() => onChangeSmartTrigger("scroll")}
                >
                  <Icons.ScrollVertical size={10} />
                  <span>تمرير</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={activeTrigger === "tap"}
                  className={`tsl-smart-sub-btn ${activeTrigger === "tap" ? "is-on" : ""}`}
                  title="ترجمة سياقية للسطر (Google Lens) تظهر فقط عند الضغط على السطر"
                  onClick={() => onChangeSmartTrigger("tap")}
                >
                  <Icons.TapRipple size={10} />
                  <span>ضغط</span>
                </button>
              </>
            )}
            <button
              type="button"
              role="radio"
              aria-checked={activeTrigger === "word"}
              className={`tsl-smart-sub-btn ${activeTrigger === "word" ? "is-on" : ""}`}
              title="ترجمة مفردة على مستوى الكلمة (بالتمرير على الحاسوب أو بالضغط على الجوال)"
              onClick={() => onChangeSmartTrigger("word")}
            >
              <Icons.WordFocus size={10} />
              <span>كلمات</span>
            </button>
          </div>
        )}
      </div>

      {hasLineTranslation && (
        <button
          type="button"
          className={`tsl-mode-btn ${mode === "ar" ? "active" : ""}`}
          aria-pressed={mode === "ar"}
          title="عرض جميع السلايدات مترجمة للعربية مع زر عكس فردي للإنجليزية"
          onClick={() => onChangeMode("ar")}
        >
          عربي
        </button>
      )}

      <button
        type="button"
        className={`tsl-mode-btn ${mode === "en" ? "active" : ""}`}
        aria-pressed={mode === "en"}
        title={
          hasLineTranslation
            ? "عرض جميع السلايدات بالإنجليزية مع زر ترجمة فردي للعربية"
            : "عرض السلايدات بالإنجليزية بدون تظليل الكلمات"
        }
        onClick={() => onChangeMode("en")}
      >
        {isLb ? "EN" : "إنجليزي"}
      </button>

      {isLb && hasLineTranslation && !isSmartActive && onToggleFlip && (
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
