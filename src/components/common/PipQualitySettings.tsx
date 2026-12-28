// ==============================================================================
// المنصة التعليمية الموحدة — إعدادات جودة Pip وتوفير البطارية التلقائي
// Allows any user (even on high-end devices) to override Pip quality, toggle
// automatic battery-based downgrade (default ON), and inspect the live active tier.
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
  { id: "static", label: "ثابت (توفير أقصى)", hint: "SVG بدون معالج أو تحميل إضافي" },
];

export const PipQualitySettings: React.FC = () => {
  const [prefs, updatePrefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const watchdogCached = hasPipWatchdogDowngrade();
  const liveSummary = describePipLiveStatusAr(prefs, liveStatus);

  return (
    <div className="setgroup pip-settings-group">
      <div className="setlabel">
        <Icons.Interactive size={16} />
        <span>شخصية Pip الحية والأداء</span>
      </div>

      <div className="setopts" role="radiogroup" aria-label="جودة عرض شخصية Pip">
        {QUALITY_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={prefs.quality === opt.id}
            className={`set-opt ${prefs.quality === opt.id ? "on" : ""}`}
            title={opt.hint}
            onClick={() => updatePrefs({ quality: opt.id })}
          >
            <span>{opt.label}</span>
          </button>
        ))}
      </div>

      <div className="pip-set-toggles">
        <button
          type="button"
          className={`set-opt pip-set-toggle ${prefs.batterySaver ? "on" : ""}`}
          aria-pressed={prefs.batterySaver}
          onClick={() => updatePrefs({ batterySaver: !prefs.batterySaver })}
          title="عند انخفاض البطارية تحت 25% بدون شاحن ينزل تلقائياً إلى 2.5D وتحت 12% إلى ثابت"
        >
          <Icons.Emergency size={14} />
          <span>خفض تلقائي حسب البطارية ({prefs.batterySaver ? "مفعّل" : "معطّل"})</span>
        </button>

        <button
          type="button"
          className={`set-opt pip-set-toggle ${prefs.matchTheme ? "on" : ""}`}
          aria-pressed={prefs.matchTheme}
          onClick={() => updatePrefs({ matchTheme: !prefs.matchTheme })}
          title="مواءمة ألوان غلاف Pip الحيّ بتوليفات مضبوطة مع الثيم المختار (مع بقاء شعار الموقع ثابتاً بالهوية الرئيسية)"
        >
          <Icons.Contrast size={14} />
          <span>غلاف Pip ({prefs.matchTheme ? "متناسق مع الثيم" : "ثابت بالأصل"})</span>
        </button>

        <button
          type="button"
          className={`set-opt pip-set-toggle ${prefs.sound ? "on" : ""}`}
          aria-pressed={prefs.sound}
          onClick={() => updatePrefs({ sound: !prefs.sound })}
          title="تفعيل أو كتم أصوات تفاعل Pip الخفيفة"
        >
          {prefs.sound ? <Icons.Volume size={14} /> : <Icons.VolumeMute size={14} />}
          <span>أصوات تفاعل Pip ({prefs.sound ? "مفعّلة" : "صامت"})</span>
        </button>
      </div>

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
