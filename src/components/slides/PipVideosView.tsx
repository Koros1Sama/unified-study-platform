// ==============================================================================
// المنصة التعليمية الموحدة — قسم شروحات Pip بالفيديو (Pip Video Explainers Hub)
// Zero-CPU Static Pip Triggers · Unified Shared 256KB Offline Cache & Resume Badges
// 100% Logical RTL · Accessible Keyboard Navigation · Theme-Native Tokens
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { PipHeadlineStage } from "../common/PipHeadlineStage";
import { emitPipStudyEvent } from "../../lib/pipPrefs";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  formatDurationCompact,
  getSubjectVideoGroups,
  getVideoBySlug,
  getWatchedVideos,
  resolveVideoFallbackUrl,
  resolveVideoUrl,
  type SlideVideoEntry,
  type VideoExplainerManifest,
} from "../../lib/videoExplainers";
import {
  assembleCachedVideoBlob,
  deleteCachedVideo,
  downloadVideoResumable,
  formatBytesCompact,
  getVideoCacheMeta,
  subscribeVideoCacheProgress,
  triggerBlobFileSave,
} from "../../lib/videoDownloadCache";
import {
  getAllVideoResumePositions,
  recordVideoDownloaded,
  type LocalVideoResumeEntry,
} from "../../lib/analyticsService";
import {
  buildOwnerFeedbackLinks,
  evaluateSubjectGenuineWatch,
  OWNER_CONTACT,
} from "../../lib/videoAppreciation";
import { VideoExplainerModal } from "./VideoExplainerModal";
import type { Lecture } from "../../types";

interface PipVideosViewProps {
  subjectCode: string;
  subjectName: string;
  lectures: Lecture[];
  manifest: VideoExplainerManifest | null;
  onJumpToSlide?: (slideRef: string) => void;
  externalModalOpen?: boolean;
}

interface CardCacheState {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  complete: boolean;
}

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

export const PipVideosView: React.FC<PipVideosViewProps> = ({
  subjectCode,
  subjectName,
  lectures,
  manifest,
  onJumpToSlide,
  externalModalOpen = false,
}) => {
  const [selectedLec, setSelectedLec] = useState<string>("all");
  const [cachedBySlug, setCachedBySlug] = useState<Record<string, CardCacheState>>({});
  const [resumeBySlug, setResumeBySlug] = useState<Record<string, LocalVideoResumeEntry>>(() =>
    getAllVideoResumePositions()
  );
  const [watchedSlugs, setWatchedSlugs] = useState<Set<string>>(() => getWatchedVideos());
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);
  const [downloadSpeedKBps, setDownloadSpeedKBps] = useState<number | null>(null);
  const cardAbortRef = useRef<AbortController | null>(null);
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
    setResumeBySlug(getAllVideoResumePositions());
    setWatchedSlugs(getWatchedVideos());
    Promise.all(
      groups.map(async (g) => {
        const url = resolveVideoUrl(g.video.video_url, g.video);
        const meta = url ? await getVideoCacheMeta(url) : null;
        if (!meta || meta.downloadedBytes <= 0) return [g.video.slug, null] as const;
        const pct = meta.complete
          ? 100
          : meta.totalBytes > 0
            ? Math.min(99, Math.round((meta.downloadedBytes / meta.totalBytes) * 100))
            : 0;
        return [
          g.video.slug,
          {
            percent: pct,
            downloadedBytes: meta.downloadedBytes,
            totalBytes: meta.totalBytes,
            complete: meta.complete
          }
        ] as const;
      })
    ).then((entries) => {
      if (!alive) return;
      const next: Record<string, CardCacheState> = {};
      for (const [slug, state] of entries) {
        if (state && state.percent > 0) next[slug] = state;
      }
      setCachedBySlug(next);
    });
    return () => {
      alive = false;
    };
  }, [groups]);

  useEffect(() => {
    const cancelRefresh = refreshCacheBadges();
    // Subscribe live to SW / OfflineManager cache updates & deletions so cards NEVER display stale cache state!
    const unsubs = groups.map((g) => {
      const url = resolveVideoUrl(g.video.video_url, g.video);
      if (!url) return () => {};
      return subscribeVideoCacheProgress(url, (p) => {
        setCachedBySlug((prev) => {
          if (p.percent <= 0 && !p.complete) {
            if (!(g.video.slug in prev)) return prev;
            const next = { ...prev };
            delete next[g.video.slug];
            return next;
          }
          return {
            ...prev,
            [g.video.slug]: {
              percent: p.percent,
              downloadedBytes: p.downloadedBytes,
              totalBytes: p.totalBytes,
              complete: p.complete
            }
          };
        });
      });
    });
    return () => {
      cancelRefresh();
      for (const u of unsubs) u();
    };
  }, [groups, refreshCacheBadges]);

  useEffect(() => {
    return () => {
      cardAbortRef.current?.abort();
      cardAbortRef.current = null;
    };
  }, []);

  const handleOpenVideo = useCallback(
    (video: SlideVideoEntry, slideRef: string, btn?: HTMLButtonElement | null) => {
      // Pause any active card download before opening player so stream + player never compete!
      if (cardAbortRef.current) {
        cardAbortRef.current.abort();
        cardAbortRef.current = null;
        setDownloadingSlug(null);
        setDownloadSpeedKBps(null);
      }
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

  const handleCardDownload = useCallback(
    async (video: SlideVideoEntry) => {
      const url = resolveVideoUrl(video.video_url, video);
      if (!url) return;

      // Pause if currently downloading this same card
      if (downloadingSlug === video.slug && cardAbortRef.current) {
        cardAbortRef.current.abort();
        cardAbortRef.current = null;
        setDownloadingSlug(null);
        setDownloadSpeedKBps(null);
        return;
      }

      // If already 100% cached -> save MP4 file directly (0 network bytes!)
      const existingState = cachedBySlug[video.slug];
      if (existingState?.complete) {
        const blob = await assembleCachedVideoBlob(url);
        if (blob) {
          void recordVideoDownloaded({
            slug: video.slug,
            subjectCode,
            durationSec: video.duration_sec || 0
          });
          triggerBlobFileSave(blob, `${video.slug}.mp4`);
          return;
        }
      }

      // Pause any other active card download (single-stream for slow internet!)
      if (cardAbortRef.current) {
        cardAbortRef.current.abort();
      }
      const ctrl = new AbortController();
      cardAbortRef.current = ctrl;
      setDownloadingSlug(video.slug);
      setDownloadSpeedKBps(null);

      try {
        const fallbackUrl = resolveVideoFallbackUrl(video.video_url, video);
        await downloadVideoResumable({
          url,
          fallbackUrl: fallbackUrl && fallbackUrl !== url ? fallbackUrl : undefined,
          expectedBytes: Math.round((video.size_mb || 0) * 1024 * 1024),
          signal: ctrl.signal,
          onProgress: (p) => {
            setDownloadSpeedKBps(p.speedKBps ?? null);
            setCachedBySlug((prev) => ({
              ...prev,
              [video.slug]: {
                percent: p.percent,
                downloadedBytes: p.downloadedBytes,
                totalBytes: p.totalBytes,
                complete: p.complete
              }
            }));
          }
        });
        void recordVideoDownloaded({
          slug: video.slug,
          subjectCode,
          durationSec: video.duration_sec || 0
        });
        emitPipStudyEvent({ kind: "download-complete" });
      } catch {
        // Pause or transient error keeps all saved 256KB chunks intact in IndexedDB
      } finally {
        if (cardAbortRef.current === ctrl) {
          cardAbortRef.current = null;
          setDownloadingSlug(null);
          setDownloadSpeedKBps(null);
        }
      }
    },
    [downloadingSlug, cachedBySlug]
  );

  const handleDeleteCardCache = useCallback(
    async (video: SlideVideoEntry) => {
      const url = resolveVideoUrl(video.video_url, video);
      if (!url) return;
      if (downloadingSlug === video.slug && cardAbortRef.current) {
        cardAbortRef.current.abort();
        cardAbortRef.current = null;
        setDownloadingSlug(null);
        setDownloadSpeedKBps(null);
      }
      await deleteCachedVideo(url);
      setCachedBySlug((prev) => {
        const next = { ...prev };
        delete next[video.slug];
        return next;
      });
    },
    [downloadingSlug]
  );

  const totalSec = useMemo(
    () => groups.reduce((acc, g) => acc + (g.video.duration_sec || 0), 0),
    [groups]
  );
  const totalMb = useMemo(
    () => groups.reduce((acc, g) => acc + (g.video.size_mb || 0), 0),
    [groups]
  );
  const cachedTotalBytes = useMemo(
    () => Object.values(cachedBySlug).reduce((acc, s) => acc + (s.downloadedBytes || 0), 0),
    [cachedBySlug]
  );
  const genuineWatch = useMemo(
    () => evaluateSubjectGenuineWatch(manifest, subjectCode),
    [manifest, subjectCode, resumeBySlug]
  );
  const feedbackLinks = useMemo(
    () => buildOwnerFeedbackLinks(subjectName, genuineWatch.overallGenuinePct),
    [subjectName, genuineWatch.overallGenuinePct]
  );

  return (
    <section id="pipVideosView" className="pv-view" dir="rtl" lang="ar">
      {/* Native Studio Section Header with Free-Hover Professor Pip */}
      <div className="headline pv-headline pip-has-free-stage">
        <PipHeadlineStage
          size={80}
          initialState={downloadingSlug ? "curious" : "greet"}
          paused={Boolean(activeModal || externalModalOpen)}
          reactToStudyEvents={true}
        />
        <div className="pv-head-row">
          <div className="pv-head-copy">
            <h1 className="pv-title">فيديوهات شرح Pip</h1>
            <p className="pv-sub">
              شروحات بصرية مركّزة لأصعب مفاهيم {subjectName}، بحفظ مشترك تلقائي أثناء المشاهدة بدون أي استهلاك مكرر للإنترنت.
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
            {cachedTotalBytes > 0 && (
              <span className="pv-stat-chip is-cached">
                <Icons.Check size={13} />
                <span>محفوظ محلياً: <bdi dir="ltr">{formatBytesCompact(cachedTotalBytes)}</bdi></span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Permanent Subtle VIP Appreciation Card once student genuinely reaches >= 80% */}
      {genuineWatch.qualified && (
        <div className="pv-vip-banner" role="region" aria-label="رسالة شكر خاصة وملاحظات التحسين">
          <div className="pv-vip-banner-copy">
            <div className="pv-vip-banner-head">
              <span className="usp-vip-pill">
                <Icons.Heart size={12} />
                <span>شكراً لمتابعتك الحقيقية ({genuineWatch.overallGenuinePct}%)</span>
              </span>
            </div>
            <p>
              نتمنى لك كل الاستفادة والتوفيق في اختبار {subjectName}! لأنك شاهدت أكثر من 80% من
              شروحات المادة بتركيز، يسعدنا رأيك الصريح أو إبلاغنا بأي صعوبة أو ثغرة في الشرح عبر
              تيليجرام أو واتساب:
            </p>
          </div>
          <div className="pv-vip-banner-actions">
            <a
              href={feedbackLinks.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pv-vip-link is-tg"
            >
              <Icons.Telegram size={15} />
              <span>تيليجرام (<bdi dir="ltr">@{OWNER_CONTACT.telegramUsername}</bdi>)</span>
            </a>
            <a
              href={feedbackLinks.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pv-vip-link is-wa"
            >
              <Icons.WhatsApp size={15} />
              <span>واتساب (<bdi dir="ltr">{OWNER_CONTACT.whatsappDisplay}</bdi>)</span>
            </a>
          </div>
        </div>
      )}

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
            const cacheState = cachedBySlug[video.slug];
            const cachePct = cacheState?.percent ?? 0;
            const isDlActive = downloadingSlug === video.slug;
            const isWatched = watchedSlugs.has(video.slug);
            const resumeInfo = resumeBySlug[video.slug];
            const resumePct =
              resumeInfo && video.duration_sec > 0
                ? Math.min(100, Math.round((resumeInfo.maxSec / video.duration_sec) * 100))
                : 0;
            const hasResume =
              Boolean(resumeInfo) &&
              resumeInfo.lastSec >= 6 &&
              resumeInfo.lastSec < (video.duration_sec || 9999) - 8;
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
              <article
                key={video.slug}
                className={`pv-card ${isWatched ? "is-watched" : ""}`}
                onMouseEnter={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  emitPipStudyEvent({
                    kind: "glance",
                    dx: (r.left + r.width * 0.5) - window.innerWidth * 0.25,
                    dy: Math.min(220, Math.max(80, r.top - 120)),
                  });
                }}
              >
                <div className="pv-card-top">
                  {/* Clickable Static Tilted Pip */}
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
                      {hasResume && (
                        <span className="pv-cache-chip is-resume">
                          <Icons.Clock size={11} />
                          <span>
                            وصلت <bdi dir="ltr">{formatDurationCompact(resumeInfo.lastSec)}</bdi> ({resumePct}%)
                          </span>
                        </span>
                      )}
                      {cachePct >= 100 ? (
                        <span className="pv-cache-chip is-ready">
                          <Icons.Check size={11} />
                          <span>محفوظ أوفلاين</span>
                        </span>
                      ) : cachePct > 0 ? (
                        <span className="pv-cache-chip is-partial">
                          <span>
                            محفوظ {cachePct}% ({formatBytesCompact(cacheState.downloadedBytes)})
                          </span>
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
                                {pWatched ? " · مكتمل" : ""}
                              </span>
                            </button>
                          );
                        })}
                        {refCount > 0 && (
                          <span className="pv-ref-count-chip">
                            {refCount === 1 ? "مرجع واحد داخل الحلقة" : `${refCount} مراجع داخل الحلقة`}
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
                          <span>ترجمة تفاعلية</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Standard Play + Unified Resumable Offline Download + Slide Jump */}
                <div className="pv-card-actions">
                  <button
                    type="button"
                    className="pv-play-btn"
                    onClick={(e) => handleOpenVideo(video, primaryRef, e.currentTarget)}
                  >
                    <Icons.Play size={15} />
                    <span>
                      {hasResume
                        ? `متابعة من ${formatDurationCompact(resumeInfo.lastSec)}`
                        : "تشغيل الفيديو"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`pv-dl-btn vexp-dl-btn ${
                      cachePct >= 100
                        ? "is-ready"
                        : isDlActive
                          ? "is-downloading"
                          : cachePct > 0
                            ? "is-paused"
                            : ""
                    }`}
                    onClick={() => handleCardDownload(video)}
                    title={
                      cachePct >= 100
                        ? "محفوظ أوفلاين 100% — انقر لتنزيل ملف MP4 بدون استهلاك إنترنت"
                        : isDlActive
                          ? "انقر لإيقاف التحميل مؤقتاً (يُستأنف لاحقاً بدون إعادة)"
                          : "تحميل أوفلاين استئنافي (يشارك نفس الأجزاء مع المشاهدة أونلاين)"
                    }
                  >
                    <span
                      className="vexp-dl-fill"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, cachePct / 100))})` }}
                      aria-hidden="true"
                    />
                    <span className="vexp-dl-content">
                      {cachePct >= 100 ? (
                        <Icons.Check size={14} />
                      ) : isDlActive ? (
                        <Icons.Pause size={13} />
                      ) : (
                        <Icons.Download size={14} />
                      )}
                      <span>
                        {isDlActive
                          ? downloadSpeedKBps
                            ? `${cachePct}% · ${downloadSpeedKBps} KB/s`
                            : `جارٍ ${cachePct}%`
                          : cachePct >= 100
                            ? "حفظ MP4"
                            : cachePct > 0
                              ? `استئناف ${cachePct}%`
                              : "حفظ أوفلاين"}
                      </span>
                    </span>
                  </button>

                  {cachePct > 0 && !isDlActive && (
                    <button
                      type="button"
                      className="pv-slide-btn pv-clear-cache-btn"
                      onClick={() => handleDeleteCardCache(video)}
                      title="حذف النسخة المخزنة لهذا الفيديو لتحرير مساحة الجهاز"
                      aria-label={`حذف كاش فيديو ${video.title_ar}`}
                    >
                      <Icons.Trash size={14} />
                    </button>
                  )}

                  {onJumpToSlide && (
                    <button
                      type="button"
                      className="pv-slide-btn"
                      onClick={() => onJumpToSlide(primaryRef)}
                      title={`الانتقال إلى الشريحة ${primaryRef}`}
                    >
                      <Icons.Slides size={14} />
                      <span>الشريحة (<bdi dir="ltr">{primaryRef}</bdi>)</span>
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
        onWatched={() => {
          setWatchedSlugs(getWatchedVideos());
          setResumeBySlug(getAllVideoResumePositions());
        }}
        onClose={handleCloseModal}
      />
    </section>
  );
};
