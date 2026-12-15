// ==============================================================================
// المنصة التعليمية الموحدة — شارة Pip الثابتة المائلة لشروحات الفيديو
// Zero-CPU Static Vector SVG (Carbon Dark / Ceramic Light) · Accessible Button
// Desktop: Peeks cleanly beside the slide card · Mobile: Clean inline dock bar
// ==============================================================================

import React from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import { formatDurationCompact, type SlideVideoEntry } from "../../lib/videoExplainers";

interface PipVideoBadgeProps {
  video: SlideVideoEntry;
  slideRef: string;
  variant: "rail" | "inline" | "mini";
  onOpen: (triggerEl?: HTMLButtonElement | null) => void;
}

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

export const PipVideoBadge: React.FC<PipVideoBadgeProps> = ({
  video,
  slideRef,
  variant,
  onOpen,
}) => {
  const durationLabel = formatDurationCompact(video.duration_sec);
  const sizeLabel = `${video.size_mb.toFixed(1)} MB`;

  if (variant === "mini") {
    return (
      <button
        type="button"
        className="mini pip-mini-video-btn"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(e.currentTarget);
        }}
        title={`مشاهدة شرح Pip بالفيديو (${durationLabel} · ${sizeLabel})`}
        aria-label={`مشاهدة شرح الفيديو للشريحة ${slideRef} (${durationLabel})`}
      >
        <Icons.Video size={12} />
        <span>شرح فيديو</span>
      </button>
    );
  }

  if (variant === "inline") {
    return (
      <div className="pip-inline-dock">
        <button
          type="button"
          className="pip-inline-trigger"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(e.currentTarget);
          }}
          aria-label={`تشغيل شرح Pip المتحرك للشريحة ${slideRef}: ${video.title_ar} (${durationLabel})`}
        >
          <span className="pip-static-emblem pip-static-emblem-sm" aria-hidden="true">
            <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={46} height={46} loading="lazy" decoding="async" />
            <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={46} height={46} loading="lazy" decoding="async" />
          </span>
          <span className="pip-inline-copy">
            <span className="pip-inline-title">شرح متحرك مع Pip</span>
            <span className="pip-inline-meta">
              <bdi dir="ltr">{durationLabel}</bdi>
              <span aria-hidden="true">·</span>
              <bdi dir="ltr">{sizeLabel}</bdi>
              {video.captions_url ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>ترجمة اختيارية</span>
                </>
              ) : null}
            </span>
          </span>
          <span className="pip-inline-cta" aria-hidden="true">
            <Icons.Play size={13} />
            <span>تشغيل</span>
          </span>
        </button>
      </div>
    );
  }

  // Desktop outer rail: static tilted Pip peeking cleanly beside the slide card (ZERO CPU loops)
  return (
    <button
      type="button"
      className="pip-rail-trigger"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(e.currentTarget);
      }}
      title={`شاهد شرح Pip المتحرك: ${video.title_ar} (${durationLabel} · ${sizeLabel})`}
      aria-label={`شاهد شرح Pip المتحرك للشريحة ${slideRef}: ${video.title_ar} (${durationLabel})`}
    >
      <span className="pip-static-emblem pip-static-emblem-rail" aria-hidden="true">
        <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={68} height={68} loading="lazy" decoding="async" />
        <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={68} height={68} loading="lazy" decoding="async" />
      </span>
      <span className="pip-rail-pill">
        <Icons.Play size={10} />
        <span className="pip-rail-text">شرح</span>
        <bdi dir="ltr" className="pip-rail-dur">{durationLabel}</bdi>
      </span>
    </button>
  );
};
