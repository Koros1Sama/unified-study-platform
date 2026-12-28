// ==============================================================================
// المنصة التعليمية الموحدة — قسم إعدادات الأستاذ Pip (PipQualitySettings)
// Dedicated vertical settings section covering presence mode (headline-only vs
// always-follow companion), quality tier, battery auto-downgrade, theme shell,
// interaction sounds, and live runtime tier telemetry.
// ==============================================================================

import React from "react";
import { Icons } from "../icons/SvgIcons";
import {
  describePipLiveStatusAr,
  hasPipWatchdogDowngrade,
  resetPipWatchdogCache,
  usePipLiveStatus,
  usePipPrefs,
  type PipQualityMode,
} from "../../lib/pipPrefs";

const QUALITY_OPTIONS: ReadonlyArray<{ id: PipQualityMode; label: string; hint: string }> = [
  { id: "auto", label: "تلقائي ذكي", hint: "يختار الأنسب للجهاز والبطارية" },
  { id: "3d", label: "3D فائق", hint: "رسوميات WebGL2 الكاملة" },
  { id: "2.5d", label: "2.5D متوازن", hint: "حركة كاملة باستهلاك خفيف" },
  { id: "static", label: "ثابت خفيف", hint: "SVG بدون معالج أو تحميل إضافي" },
];

export const PipQualitySettings: React.FC = () => {
  const [prefs, updatePrefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const watchdogCached = hasPipWatchdogDowngrade();
  const liveSummary = describePipLiveStatusAr(prefs, liveStatus);

  return (
    <div className="pip-settings-stack">
      {/* 1. وضع حضور الأستاذ Pip */}
      <div className="setgroup">
        <div className="setlabel">
          <Icons.Target size={15} />
          <span>وضع حضور Pip في الصفحات</span>
        </div>
        <div className="pip-mode-cards" role="radiogroup" aria-label="وضع حضور Pip في الصفحات">
          <button
            type="button"
            role="radio"
            aria-checked={!prefs.alwaysFollow}
            className={`pip-mode-card ${!prefs.alwaysFollow ? "on" : ""}`}
            onClick={() => updatePrefs({ alwaysFollow: false })}
          >
            <div className="pip-mode-card-head">
              <strong>فوق فقط (الافتراضي)</strong>
              <span className={`pip-toggle-pill ${!prefs.alwaysFollow ? "is-on" : ""}`}>
                {!prefs.alwaysFollow ? "نشط" : "تفعيل"}
              </span>
            </div>
            <span className="pip-mode-card-desc">
              يجلس في الترويسة العلوية فقط، ويمكنك إمساكه ورميه بحرية ثم يعود لمكانه.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={prefs.alwaysFollow}
            className={`pip-mode-card ${prefs.alwaysFollow ? "on" : ""}`}
            onClick={() => updatePrefs({ alwaysFollow: true })}
          >
            <div className="pip-mode-card-head">
              <strong>مرافق دائم معك طول الوقت</strong>
              <span className={`pip-toggle-pill ${prefs.alwaysFollow ? "is-on" : ""}`}>
                {prefs.alwaysFollow ? "نشط" : "تفعيل"}
              </span>
            </div>
            <span className="pip-mode-card-desc">
              يبقى بجانبك أثناء التمرير في أسفل جانب الشاشة ويتفاعل معك في كل صفحة.
            </span>
          </button>
        </div>
      </div>

      {/* 2. جودة العرض والأداء */}
      <div className="setgroup">
        <div className="setlabel">
          <Icons.Interactive size={15} />
          <span>جودة العرض والأداء</span>
        </div>
        <div className="pip-quality-grid" role="radiogroup" aria-label="جودة عرض شخصية Pip">
          {QUALITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={prefs.quality === opt.id}
              className={`set-opt pip-quality-opt ${prefs.quality === opt.id ? "on" : ""}`}
              title={opt.hint}
              onClick={() => updatePrefs({ quality: opt.id })}
            >
              <strong>{opt.label}</strong>
              <small>{opt.hint}</small>
            </button>
          ))}
        </div>
      </div>

      {/* 3. خيارات التخصيص وتوفير البطارية (صفوف عمودية مرتبة) */}
      <div className="setgroup">
        <div className="setlabel">
          <Icons.Settings size={15} />
          <span>التخصيص وتوفير الطاقة</span>
        </div>
        <div className="pip-toggle-rows">
          <button
            type="button"
            className={`pip-toggle-row ${prefs.batterySaver ? "on" : ""}`}
            aria-pressed={prefs.batterySaver}
            onClick={() => updatePrefs({ batterySaver: !prefs.batterySaver })}
          >
            <span className="pip-toggle-row-ic">
              <Icons.Emergency size={15} />
            </span>
            <span className="pip-toggle-row-copy">
              <strong>خفض تلقائي حسب البطارية</strong>
              <small>تحت 25% ينتقل إلى 2.5D وتحت 12% إلى وضع ثابت تلقائياً</small>
            </span>
            <span className={`pip-toggle-pill ${prefs.batterySaver ? "is-on" : ""}`}>
              {prefs.batterySaver ? "مفعّل" : "معطّل"}
            </span>
          </button>

          <button
            type="button"
            className={`pip-toggle-row ${prefs.matchTheme ? "on" : ""}`}
            aria-pressed={prefs.matchTheme}
            onClick={() => updatePrefs({ matchTheme: !prefs.matchTheme })}
          >
            <span className="pip-toggle-row-ic">
              <Icons.Contrast size={15} />
            </span>
            <span className="pip-toggle-row-copy">
              <strong>مواءمة غلاف Pip مع الثيم</strong>
              <small>توليفة ألوان مضبوطة لكل ثيم مع بقاء شعار الموقع ثابتاً</small>
            </span>
            <span className={`pip-toggle-pill ${prefs.matchTheme ? "is-on" : ""}`}>
              {prefs.matchTheme ? "متناسق" : "الأصل"}
            </span>
          </button>

          <button
            type="button"
            className={`pip-toggle-row ${prefs.sound ? "on" : ""}`}
            aria-pressed={prefs.sound}
            onClick={() => updatePrefs({ sound: !prefs.sound })}
          >
            <span className="pip-toggle-row-ic">
              {prefs.sound ? <Icons.Volume size={15} /> : <Icons.VolumeMute size={15} />}
            </span>
            <span className="pip-toggle-row-copy">
              <strong>أصوات تفاعل Pip الخفيفة</strong>
              <small>مؤثرات لطيفة عند النقر والاحتفال وارتداد الجدران</small>
            </span>
            <span className={`pip-toggle-pill ${prefs.sound ? "is-on" : ""}`}>
              {prefs.sound ? "مفعّلة" : "صامت"}
            </span>
          </button>
        </div>
      </div>

      {/* 4. شريط الحالة الحية */}
      <div className="pip-set-status-row">
        <span className={`pip-set-status-pill is-${liveStatus.tier}`}>
          <i className="pip-set-status-dot" aria-hidden="true" />
          <span>الحالة الآن: {liveSummary}</span>
        </span>
        {watchdogCached && prefs.quality === "auto" && (
          <button
            type="button"
            className="pip-set-retest-btn"
            onClick={() => resetPipWatchdogCache()}
            title="إعادة اختبار تشغيل 3D على هذا الجهاز"
          >
            إعادة اختبار 3D
          </button>
        )}
      </div>
    </div>
  );
};
