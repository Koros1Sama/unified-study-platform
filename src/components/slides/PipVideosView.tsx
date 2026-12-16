// ==============================================================================
// المنصة التعليمية الموحدة — قسم شروحات Pip بالفيديو (Pip Video Explainers Hub)
// Zero-CPU Static Pip Triggers + Natural Standard Play Buttons · Offline Status
// 100% Logical RTL · Accessible Keyboard Navigation · Theme-Native Tokens
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  formatDurationCompact,
  getSubjectVideoGroups,
  getVideoBySlug,
  getWatchedVideos,
  resolveVideoUrl,
  type SlideVideoEntry,
  type VideoExplainerManifest,
} from "../../lib/videoExplainers";
import { getVideoCacheMeta } from "../../lib/videoDownloadCache";
import { VideoExplainerModal } from "./VideoExplainerModal";
import type { Lecture } from "../../types";

interface PipVideosViewProps {
  subjectCode: string;
  subjectName: string;
  lectures: Lecture[];
  manifest: VideoExplainerManifest | null;
  onJumpToSlide?: (slideRef: string) => void;
}

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

export const PipVideosView: React.FC<PipVideosViewProps> = ({
  subjectCode,
  subjectName,
  lectures,
  manifest,
  onJumpToSlide,
}) => {
  const [selectedLec, setSelectedLec] = useState<string>("all");
  const [cachedSlugs, setCachedSlugs] = useState<Record<string, number>>({});
  const [watchedSlugs, setWatchedSlugs] = useState<Set<string>>(() => getWatchedVideos());
  const [activeModal, setActiveModal] = useState<{
    video: SlideVideoEntry;
    slideRef: string;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const groups = useMemo(
    () => getSubjectVideoGroups(manifest, subjectCode),
    [manifest, subjectCode]
  );

  const isConnectedSeries = useMemo(
    () => groups.some((g) => typeof g.video.series_order === "number"),
    [groups]
  );

  const lectureMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lec of lectures) {
      map.set(lec.id.toUpperCase(), lec.title_ar);
    }
    return map;
  }, [lectures]);

  const availableLectures = useMemo(() => {
    const set = new Set<string>();
    for (const g of groups) set.add(g.lectureId);
    return Array.from(set).sort((a, b) => {
      const na = Number(a.replace(/\D+/g, "")) || 999;
      const nb = Number(b.replace(/\D+/g, "")) || 999;
      return na - nb;
    });
  }, [groups]);

  const filteredGroups = useMemo(() => {
    if (selectedLec === "all") return groups;
    return groups.filter((g) => g.lectureId === selectedLec);
  }, [groups, selectedLec]);

  const refreshCacheBadges = useCallback(() => {
    let alive = true;
    Promise.all(
      groups.map(async (g) => {
        const url = resolveVideoUrl(g.video.video_url);
        const meta = url ? await getVideoCacheMeta(url) : null;
        if (!meta) return [g.video.slug, 0] as const;
        if (meta.complete) return [g.video.slug, 100] as const;
        if (meta.totalBytes > 0 && meta.downloadedBytes > 0) {
          return [
            g.video.slug,
            Math.min(99, Math.round((meta.downloadedBytes / meta.totalBytes) * 100)),
          ] as const;
        }
        return [g.video.slug, 0] as const;
      })
    ).then((entries) => {
      if (!alive) return;
      const next: Record<string, number> = {};
      for (const [slug, pct] of entries) {
        if (pct > 0) next[slug] = pct;
      }
      setCachedSlugs(next);
    });
    return () => {
      alive = false;
    };
  }, [groups]);

  useEffect(() => {
    return refreshCacheBadges();
  }, [refreshCacheBadges]);

  const handleOpenVideo = useCallback(
    (video: SlideVideoEntry, slideRef: string, btn?: HTMLButtonElement | null) => {
      triggerRef.current = btn ?? null;
      setActiveModal({ video, slideRef });
    },
    []
  );

  const handleCloseModal = useCallback(() => {
    setActiveModal(null);
    refreshCacheBadges();
    window.setTimeout(() => {
      triggerRef.current?.focus();
    }, 20);
  }, [refreshCacheBadges]);

  const totalSec = useMemo(
    () => groups.reduce((acc, g) => acc + (g.video.duration_sec || 0), 0),
    [groups]
  );
  const totalMb = useMemo(
    () => groups.reduce((acc, g) => acc + (g.video.size_mb || 0), 0),
    [groups]
  );

  return (
    <section id="pipVideosView" className="pv-view" dir="rtl" lang="ar">
      {/* Native Studio Section Header */}
      <div className="headline pv-headline">
        <div className="pv-head-row">
          <span className="pip-static-emblem pv-head-pip" aria-hidden="true">
            <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={54} height={54} />
            <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={54} height={54} />
          </span>
          <div className="pv-head-copy">
            <h1 className="pv-title">فيديوهات شرح Pip</h1>
            <p className="pv-sub">
              شروحات بصرية مركّزة لأصعب مفاهيم {subjectName}، بصوت صافي وترجمة اختيارية وتحميل استئنافي.
            </p>
          </div>
        </div>

        {groups.length > 0 && (
          <div className="pv-summary-bar">
            <span className="pv-stat-chip">
              <Icons.Video size={13} />
              <span>{groups.length} فيديوهات</span>
            </span>
            <span className="pv-stat-chip">
              <Icons.Clock size={13} />
              <bdi dir="ltr">{formatDurationCompact(totalSec)}</bdi>
            </span>
            <span className="pv-stat-chip">
              <Icons.Download size={13} />
              <bdi dir="ltr">{totalMb.toFixed(1)} MB</bdi>
            </span>
          </div>
        )}
      </div>

      {/* Lecture Filter Strip (shown only when videos span multiple lectures) */}
      {availableLectures.length > 1 && (
        <div className="pv-filter-strip" role="group" aria-label="تصفية الفيديوهات حسب المحاضرة">
          <button
            type="button"
            className={`fchip ${selectedLec === "all" ? "on" : ""}`}
            onClick={() => setSelectedLec("all")}
          >
            الكل ({groups.length})
          </button>
          {availableLectures.map((lecId) => {
            const count = groups.filter((g) => g.lectureId === lecId).length;
            const title = lectureMap.get(lecId);
            return (
              <button
                key={lecId}
                type="button"
                className={`fchip ${selectedLec === lecId ? "on" : ""}`}
                onClick={() => setSelectedLec(lecId)}
              >
                <bdi dir="ltr">{lecId}</bdi>
                {title ? `: ${title}` : ""} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Video Cards List */}
      {filteredGroups.length === 0 ? (
        <div className="pending-box">
          <div className="pb-ic">
            <Icons.Video size={34} />
          </div>
          <div className="pb-t">لا توجد فيديوهات شرح مضافة لهذه المادة بعد</div>
        </div>
      ) : (
        <div className={`pv-grid ${isConnectedSeries ? "is-series-spine" : ""}`}>
          {filteredGroups.map((group) => {
            const { video, slideRefs, primaryRef, lectureId } = group;
            const cachePct = cachedSlugs[video.slug] ?? 0;
            const isWatched = watchedSlugs.has(video.slug);
            const durLabel = formatDurationCompact(video.duration_sec);
            const sizeLabel = `${video.size_mb.toFixed(1)} MB`;
            const refSummary =
              slideRefs.length > 1
                ? `${slideRefs[0]} .. ${slideRefs[slideRefs.length - 1]}`
                : primaryRef;
            const prereqItems = (video.prerequisites || [])
              .map((pSlug) => ({ slug: pSlug, hit: getVideoBySlug(manifest, subjectCode, pSlug) }))
              .filter((x) => Boolean(x.hit));
            const refCount = (video.references || []).filter((r) =>
              Boolean(getVideoBySlug(manifest, subjectCode, r.slug))
            ).length;

            return (
              <article key={video.slug} className={`pv-card ${isWatched ? "is-watched" : ""}`}>
                <div className="pv-card-top">
                  {/* Clickable Static Tilted Pip — for users who naturally tap Pip directly! */}
                  <button
                    type="button"
                    className="pv-pip-btn"
                    onClick={(e) => handleOpenVideo(video, primaryRef, e.currentTarget)}
                    title={`اضغط على Pip لتشغيل: ${video.title_ar}`}
                    aria-label={`تشغيل فيديو ${video.title_ar} عبر أيقونة Pip (${durLabel})`}
                  >
                    <span className="pip-static-emblem pv-card-pip" aria-hidden="true">
                      <img
                        src={PIP_DARK_SRC}
                        alt=""
                        className="pip-svg-dark"
                        width={68}
                        height={68}
                        loading="lazy"
                        decoding="async"
                      />
                      <img
                        src={PIP_LIGHT_SRC}
                        alt=""
                        className="pip-svg-light"
                        width={68}
                        height={68}
                        loading="lazy"
                        decoding="async"
                      />
                    </span>
                    <span className="pv-pip-play-tag" aria-hidden="true">
                      <Icons.Play size={10} />
                      <bdi dir="ltr">{durLabel}</bdi>
                    </span>
                  </button>

                  <div className="pv-card-body">
                    <div className="pv-card-meta">
                      {video.episode_code && (
                        <span className="pv-series-badge">{video.episode_code}</span>
                      )}
                      <span className="pv-lec-badge">
                        <bdi dir="ltr">{lectureId}</bdi>
                      </span>
                      <span className="pv-ref-label">
                        <bdi dir="ltr">{refSummary}</bdi>
                      </span>
                      {isWatched && (
                        <span className="pv-cache-chip is-ready">
                          <Icons.Check size={11} />
                          <span>تمت المشاهدة</span>
                        </span>
                      )}
                      {cachePct >= 100 ? (
                        <span className="pv-cache-chip is-ready">
                          <Icons.Check size={11} />
                          <span>محفوظ أوفلاين</span>
                        </span>
                      ) : cachePct > 0 ? (
                        <span className="pv-cache-chip is-partial">
                          <span>محفوظ {cachePct}%</span>
                        </span>
                      ) : null}
                    </div>

                    {(prereqItems.length > 0 || refCount > 0) && (
                      <div className="pv-series-links">
                        {prereqItems.map(({ slug: pSlug, hit }) => {
                          const pWatched = watchedSlugs.has(pSlug);
                          return (
                            <button
                              key={pSlug}
                              type="button"
                              className={`pv-prereq-chip ${pWatched ? "is-done" : ""}`}
                              onClick={(e) =>
                                hit && handleOpenVideo(hit.video, hit.primaryRef, e.currentTarget)
                              }
                            >
                              <span>
                                يبني على: {hit?.video.episode_code || hit?.primaryRef}
                                {pWatched ? " ✓" : ""}
                              </span>
                            </button>
                          );
                        })}
                        {refCount > 0 && (
                          <span className="pv-ref-count-chip">
                            ↩ {refCount === 1 ? "مرجع واحد داخل الحلقة" : `${refCount} مراجع داخل الحلقة`}
                          </span>
                        )}
                      </div>
                    )}

                    <h2 className="pv-card-title">{video.title_ar}</h2>
                    {video.subtitle_ar && (
                      <p className="pv-card-desc">{video.subtitle_ar}</p>
                    )}

                    <div className="pv-card-specs">
                      <span>
                        المدة: <bdi dir="ltr">{durLabel}</bdi>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        الحجم: <bdi dir="ltr">{sizeLabel}</bdi>
                      </span>
                      {video.captions_url && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>ترجمة تفاعلية اختيارية</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Clear Natural Standard Action Buttons (for users who look for a regular Play button!) */}
                <div className="pv-card-actions">
                  <button
                    type="button"
                    className="pv-play-btn"
                    onClick={(e) => handleOpenVideo(video, primaryRef, e.currentTarget)}
                  >
                    <Icons.Play size={15} />
                    <span>تشغيل الفيديو</span>
                  </button>

                  {onJumpToSlide && (
                    <button
                      type="button"
                      className="pv-slide-btn"
                      onClick={() => onJumpToSlide(primaryRef)}
                      title={`الانتقال إلى الشريحة ${primaryRef}`}
                    >
                      <Icons.Slides size={14} />
                      <span>فتح الشريحة (<bdi dir="ltr">{primaryRef}</bdi>)</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <VideoExplainerModal
        isOpen={Boolean(activeModal)}
        video={activeModal?.video ?? null}
        slideRef={activeModal?.slideRef ?? ""}
        manifest={manifest}
        subjectCode={subjectCode}
        onWatched={() => setWatchedSlugs(getWatchedVideos())}
        onClose={handleCloseModal}
      />
    </section>
  );
};
