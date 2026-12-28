// ==============================================================================
// المنصة التعليمية الموحدة — محطة Pip بجانب السلايد لشروحات الفيديو
// Seamless dual mode:
// - Static SVG Mode (0% CPU): renders crisp static Pip SVG on every badge
// - Living Pip Mode (3D/2.5D): exposes a glowing Landing Dock Slot so ONE single
//   living Pip physically flies between consecutive slide docks as you scroll!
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
  /** True when the single living TravelingSlidePip is enabled in SlidesViewer */
  livingMode?: boolean;
  /** True when the living Pip is currently perched on THIS slide's dock */
  isDockedHere?: boolean;
  /** Optional hover/focus callback so Pip peeks/flies toward the hovered dock */
  onRequestDock?: (slideRef: string) => void;
}

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

export const PipVideoBadge: React.FC<PipVideoBadgeProps> = ({
  video,
  slideRef,
  variant,
  onOpen,
  livingMode = false,
  isDockedHere = false,
  onRequestDock,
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

  const renderDockSlot = (slotClass: string, imgPx: number) => {
    if (!livingMode) {
      return (
        <span className={`pip-static-emblem ${slotClass}`} aria-hidden="true">
          <img
            src={PIP_DARK_SRC}
            alt=""
            className="pip-svg-dark"
            width={imgPx}
            height={imgPx}
            loading="lazy"
            decoding="async"
          />
          <img
            src={PIP_LIGHT_SRC}
            alt=""
            className="pip-svg-light"
            width={imgPx}
            height={imgPx}
            loading="lazy"
            decoding="async"
          />
        </span>
      );
    }

    return (
      <span
        className={`pip-dock-slot ${slotClass} ${isDockedHere ? "is-occupied" : "is-awaiting"}`}
        data-pip-dock-slot={slideRef}
        data-pip-dock-variant={variant}
        aria-hidden="true"
      >
        {/* Subtle glowing landing pad visible when Pip is docked elsewhere (no duplicate clone!) */}
        <span className="pip-dock-pad-ring" />
        {!isDockedHere && (
          <span className="pip-dock-beacon-ic">
            <Icons.Play size={variant === "rail" ? 18 : 15} />
          </span>
        )}
      </span>
    );
  };

  if (variant === "inline") {
    return (
      <div className="pip-inline-dock">
        <button
          type="button"
          className={`pip-inline-trigger ${livingMode ? "is-living" : ""} ${isDockedHere ? "is-pip-here" : ""}`}
          onMouseEnter={() => onRequestDock?.(slideRef)}
          onFocus={() => onRequestDock?.(slideRef)}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(e.currentTarget);
          }}
          aria-label={`تشغيل شرح Pip المتحرك للشريحة ${slideRef}: ${video.title_ar} (${durationLabel})`}
        >
          {renderDockSlot("pip-static-emblem-sm", 48)}
          <span className="pip-inline-copy">
            <span className="pip-inline-title">
              {livingMode && !isDockedHere ? "استدعاء Pip للشرح" : "شرح متحرك مع Pip"}
            </span>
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

  return (
    <button
      type="button"
      className={`pip-rail-trigger ${livingMode ? "is-living" : ""} ${isDockedHere ? "is-pip-here" : ""}`}
      onMouseEnter={() => onRequestDock?.(slideRef)}
      onFocus={() => onRequestDock?.(slideRef)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(e.currentTarget);
      }}
      title={`شاهد شرح Pip المتحرك: ${video.title_ar} (${durationLabel} · ${sizeLabel})`}
      aria-label={`شاهد شرح Pip المتحرك للشريحة ${slideRef}: ${video.title_ar} (${durationLabel})`}
    >
      {renderDockSlot("pip-static-emblem-rail", 78)}
      <span className="pip-rail-pill">
        <Icons.Play size={10} />
        <span className="pip-rail-text">شرح</span>
        <bdi dir="ltr" className="pip-rail-dur">{durationLabel}</bdi>
      </span>
    </button>
  );
};
