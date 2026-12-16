// ==============================================================================
// المنصة التعليمية الموحدة — مشغّل فيديوهات الشرح العمودية + الترجمة التفاعلية
// Accessible RTL Dialog · Zero-Overhead Optional Kinetic Captions (~2 KB gzip)
// Unobstructed 9:16 Stage · Keyboard Shortcuts (Space / Esc / C / M / Arrows)
// ==============================================================================

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  formatDurationCompact,
  getVideoBySlug,
  loadKineticCaptions,
  markVideoWatched,
  resolveVideoUrl,
  type KineticCaptionCue,
  type KineticCaptionTrack,
  type SlideVideoEntry,
  type VideoExplainerManifest,
  type VideoReference,
} from "../../lib/videoExplainers";
import {
  assembleCachedVideoBlob,
  downloadVideoResumable,
  getVideoCacheMeta,
  triggerBlobFileSave,
} from "../../lib/videoDownloadCache";

interface VideoExplainerModalProps {
  isOpen: boolean;
  video: SlideVideoEntry | null;
  slideRef: string;
  slideTitle?: string;
  manifest?: VideoExplainerManifest | null;
  subjectCode?: string;
  onWatched?: (slug: string) => void;
  onClose: () => void;
}

interface ReturnStackEntry {
  video: SlideVideoEntry;
  slideRef: string;
  resumeSec: number;
}

const CAPTIONS_PREF_KEY = "unified_video_captions_v1";
const SPEEDS = [1, 1.25, 1.5, 0.75] as const;

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

type DownloadStatus = "idle" | "downloading" | "paused" | "ready" | "error";

function computeBufferedPercent(el: HTMLVideoElement): number {
  if (!el.duration || !Number.isFinite(el.duration) || el.duration <= 0) return 0;
  let covered = 0;
  for (let i = 0; i < el.buffered.length; i++) {
    covered += Math.max(0, el.buffered.end(i) - el.buffered.start(i));
  }
  return Math.min(100, Math.round((covered / el.duration) * 100));
}

function findActiveCue(cues: KineticCaptionCue[], timeSec: number): KineticCaptionCue | null {
  if (!cues.length) return null;
  // Binary search for O(log N) lookup inside rAF loop
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid];
    if (timeSec < c.s - 0.04) {
      hi = mid - 1;
    } else if (timeSec > c.e + 0.14) {
      lo = mid + 1;
    } else {
      return c;
    }
  }
  return null;
}

export const VideoExplainerModal: React.FC<VideoExplainerModalProps> = ({
  isOpen,
  video: initialVideo,
  slideRef: initialSlideRef,
  slideTitle,
  manifest = null,
  subjectCode = "",
  onWatched,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  // Connected Cross-Reference Navigation + LIFO Return Stack (0px height stolen on 375px!)
  const [navState, setNavState] = useState<{
    video: SlideVideoEntry | null;
    slideRef: string;
    seekToSec: number;
  }>({ video: initialVideo, slideRef: initialSlideRef, seekToSec: 0 });
  const [returnStack, setReturnStack] = useState<ReturnStackEntry[]>([]);
  const [refsSheetOpen, setRefsSheetOpen] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const pendingSeekRef = useRef<number>(0);

  useEffect(() => {
    if (isOpen) {
      setNavState({ video: initialVideo, slideRef: initialSlideRef, seekToSec: 0 });
      setReturnStack([]);
      setRefsSheetOpen(false);
      setHasEnded(false);
      pendingSeekRef.current = 0;
    }
  }, [isOpen, initialVideo, initialSlideRef]);

  const video = navState.video;
  const slideRef = navState.slideRef;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isStalled, setIsStalled] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const hasAutoPlayedRef = useRef(false);
  const stallResumeTimeRef = useRef(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsHudVisible, setFsHudVisible] = useState(true);
  const [seekBadge, setSeekBadge] = useState<string | null>(null);
  const fsHideTimerRef = useRef<number | null>(null);
  const seekBadgeTimerRef = useRef<number | null>(null);
  const lastPointerWakeRef = useRef<number>(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [cachedPct, setCachedPct] = useState(0);
  const [dlStatus, setDlStatus] = useState<DownloadStatus>("idle");
  const [cachedBlobUrl, setCachedBlobUrl] = useState<string | null>(null);
  const [cacheChecked, setCacheChecked] = useState(false);
  const dlAbortRef = useRef<AbortController | null>(null);

  const [captionsOn, setCaptionsOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CAPTIONS_PREF_KEY) === "on";
    } catch {
      return false;
    }
  });
  const [captionTrack, setCaptionTrack] = useState<KineticCaptionTrack | null>(null);
  const [captionsLoading, setCaptionsLoading] = useState(false);
  const [captionsFailed, setCaptionsFailed] = useState(false);

  const videoSrc = useMemo(() => (video ? resolveVideoUrl(video.video_url) : ""), [video]);
  const downloadFileName = useMemo(
    () => (video ? `${video.slug}.mp4` : "explainer.mp4"),
    [video]
  );

  // Lock body scroll & focus close button on open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Reset player state & inspect local IndexedDB resumable cache when opening a video
  useEffect(() => {
    if (!isOpen || !video) return;
    let alive = true;
    let localObjUrl: string | null = null;

    setIsPlaying(false);
    setIsBuffering(true);
    setIsStalled(false);
    setHasError(false);
    setHasEnded(false);
    setRefsSheetOpen(false);
    hasAutoPlayedRef.current = false;
    pendingSeekRef.current = navState.seekToSec || 0;
    setCurrentTime(navState.seekToSec || 0);
    setDuration(video.duration_sec || 0);
    setSpeedIdx(0);
    setCaptionTrack(null);
    setCaptionsFailed(false);
    setBufferedPct(0);
    setCachedPct(0);
    setDlStatus("idle");
    setCachedBlobUrl(null);
    setCacheChecked(false);

    if (videoSrc) {
      getVideoCacheMeta(videoSrc)
        .then(async (meta) => {
          if (!alive) return;
          if (meta?.complete) {
            setCachedPct(100);
            setDlStatus("ready");
            const blob = await assembleCachedVideoBlob(videoSrc);
            if (!alive) return;
            if (blob) {
              localObjUrl = URL.createObjectURL(blob);
              setCachedBlobUrl(localObjUrl);
            }
          } else if (meta && meta.downloadedBytes > 0 && meta.totalBytes > 0) {
            const pct = Math.min(99, Math.round((meta.downloadedBytes / meta.totalBytes) * 100));
            setCachedPct(pct);
            setDlStatus("paused");
          }
        })
        .finally(() => {
          if (alive) setCacheChecked(true);
        });
    } else {
      setCacheChecked(true);
    }

    return () => {
      alive = false;
      dlAbortRef.current?.abort();
      dlAbortRef.current = null;
      if (localObjUrl) {
        URL.revokeObjectURL(localObjUrl);
      }
    };
  }, [isOpen, video, videoSrc, retryCount]);

  // Lazily fetch ~2 KB gzipped kinetic captions ONLY when captions are enabled
  useEffect(() => {
    if (!isOpen || !video?.captions_url || !captionsOn) return;
    let alive = true;
    setCaptionsLoading(true);
    setCaptionsFailed(false);
    loadKineticCaptions(video.captions_url).then((track) => {
      if (!alive) return;
      setCaptionsLoading(false);
      if (track) {
        setCaptionTrack(track);
      } else {
        setCaptionsFailed(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [isOpen, video?.captions_url, captionsOn]);

  // Smooth rAF time sync ONLY while video is actively playing (0% CPU when paused)
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const el = videoRef.current;
      if (el) {
        setCurrentTime(el.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || hasError) return;
    if (el.paused || el.ended) {
      el.play().catch(() => {
        // Autoplay/playback rejection handled via paused UI state
      });
    } else {
      el.pause();
    }
  }, [hasError]);

  const toggleCaptions = useCallback(() => {
    setCaptionsOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CAPTIONS_PREF_KEY, next ? "on" : "off");
      } catch {
        // ignore storage quota
      }
      return next;
    });
  }, []);

  const cycleSpeed = useCallback(() => {
    setSpeedIdx((prev) => {
      const next = (prev + 1) % SPEEDS.length;
      if (videoRef.current) {
        videoRef.current.playbackRate = SPEEDS[next];
      }
      return next;
    });
  }, []);

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  }, []);

  const clearFsHideTimer = useCallback(() => {
    if (fsHideTimerRef.current !== null) {
      window.clearTimeout(fsHideTimerRef.current);
      fsHideTimerRef.current = null;
    }
  }, []);

  const wakeFsHud = useCallback(
    (autoHide = true) => {
      setFsHudVisible(true);
      clearFsHideTimer();
      if (autoHide && isFullscreen && isPlaying && !refsSheetOpen) {
        fsHideTimerRef.current = window.setTimeout(() => {
          setFsHudVisible(false);
        }, 3000);
      }
    },
    [clearFsHideTimer, isFullscreen, isPlaying, refsSheetOpen]
  );

  // Show HUD automatically when playback pauses, ends, errors, or opens refs (never fights manual tap!)
  useEffect(() => {
    if (!isFullscreen) {
      setFsHudVisible(true);
      return;
    }
    if (!isPlaying || refsSheetOpen || hasEnded || hasError) {
      setFsHudVisible(true);
    }
  }, [isFullscreen, isPlaying, refsSheetOpen, hasEnded, hasError]);

  // Auto-hide MX-style glass HUD cleanly after 3s while actively playing in fullscreen
  useEffect(() => {
    clearFsHideTimer();
    if (isFullscreen && isPlaying && fsHudVisible && !refsSheetOpen && !hasEnded && !hasError) {
      fsHideTimerRef.current = window.setTimeout(() => {
        setFsHudVisible(false);
      }, 3000);
    }
    return clearFsHideTimer;
  }, [isFullscreen, isPlaying, fsHudVisible, refsSheetOpen, hasEnded, hasError, clearFsHideTimer]);

  const toggleFullscreen = useCallback(() => {
    const dlg = dialogRef.current;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
      return;
    }
    if (isFullscreen) {
      // Exit CSS pseudo-fullscreen fallback (iOS Safari / browsers without Fullscreen API)
      setIsFullscreen(false);
      return;
    }
    setFsHudVisible(true);
    if (dlg && typeof dlg.requestFullscreen === "function") {
      dlg
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {
          // Graceful dedicated viewport fullscreen fallback on iOS / restricted webviews
          setIsFullscreen(true);
        });
    } else {
      setIsFullscreen(true);
    }
  }, [isFullscreen]);

  useEffect(() => {
    if (!isOpen) {
      setIsFullscreen(false);
      setFsHudVisible(true);
      clearFsHideTimer();
      return;
    }
    const onFsChange = () => {
      const nativeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nativeFs);
      setFsHudVisible(true);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      clearFsHideTimer();
      if (seekBadgeTimerRef.current !== null) {
        window.clearTimeout(seekBadgeTimerRef.current);
      }
      if (document.fullscreenElement && document.fullscreenElement === dialogRef.current) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isOpen, clearFsHideTimer]);

  const handleSeek = useCallback((nextTime: number) => {
    const el = videoRef.current;
    if (!el) return;
    const maxD = el.duration || duration || 0;
    const clamped = Math.max(0, Math.min(maxD, nextTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  const handleSkipBy = useCallback(
    (deltaSec: number) => {
      const cur = videoRef.current?.currentTime ?? currentTime;
      handleSeek(cur + deltaSec);
      setSeekBadge(deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`);
      if (seekBadgeTimerRef.current !== null) {
        window.clearTimeout(seekBadgeTimerRef.current);
      }
      seekBadgeTimerRef.current = window.setTimeout(() => setSeekBadge(null), 700);
      wakeFsHud(true);
    },
    [currentTime, handleSeek, wakeFsHud]
  );

  const handleVideoStageClick = useCallback(() => {
    if (isFullscreen) {
      if (refsSheetOpen) {
        setRefsSheetOpen(false);
        wakeFsHud(true);
        return;
      }
      // If mouse movement just woke the HUD < 250ms ago, keep HUD open instead of fighting the click!
      if (Date.now() - lastPointerWakeRef.current < 250) {
        wakeFsHud(true);
        return;
      }
      setFsHudVisible((prev) => {
        const next = !prev;
        clearFsHideTimer();
        if (next && isPlaying) {
          fsHideTimerRef.current = window.setTimeout(() => {
            setFsHudVisible(false);
          }, 3000);
        }
        return next;
      });
      return;
    }
    togglePlay();
  }, [isFullscreen, refsSheetOpen, isPlaying, clearFsHideTimer, wakeFsHud, togglePlay]);

  const syncBufferedFromVideo = useCallback((el: HTMLVideoElement | null) => {
    if (!el) return;
    const pct = computeBufferedPercent(el);
    setBufferedPct((prev) => (pct > prev ? pct : prev));
  }, []);

  const recoverStalledStream = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    stallResumeTimeRef.current = el.currentTime || currentTime;
    setIsStalled(false);
    setIsBuffering(true);
    el.load();
    el.addEventListener(
      "loadedmetadata",
      () => {
        if (stallResumeTimeRef.current > 0.2) {
          el.currentTime = stallResumeTimeRef.current;
        }
        el.playbackRate = SPEEDS[speedIdx];
        el.play().catch(() => {});
      },
      { once: true }
    );
  }, [currentTime, speedIdx]);

  // Unified Resumable Download / Pause / Instant Save Handler
  const handleDownloadAction = useCallback(async () => {
    if (!video || !videoSrc) return;

    // If actively downloading -> pause cleanly (already-saved 256KB chunks persist in IndexedDB!)
    if (dlStatus === "downloading") {
      dlAbortRef.current?.abort();
      dlAbortRef.current = null;
      setDlStatus("paused");
      return;
    }

    // If already 100% cached in IndexedDB -> save to device instantly (0 network bytes!)
    if (dlStatus === "ready" || cachedPct >= 100) {
      const existing = await assembleCachedVideoBlob(videoSrc);
      if (existing) {
        triggerBlobFileSave(existing, downloadFileName);
        return;
      }
    }

    const ctrl = new AbortController();
    dlAbortRef.current = ctrl;
    setDlStatus("downloading");

    try {
      const blob = await downloadVideoResumable({
        url: videoSrc,
        expectedBytes: Math.round((video.size_mb || 0) * 1024 * 1024),
        preferBrowserCache: bufferedPct >= 98,
        signal: ctrl.signal,
        onProgress: (p) => {
          setCachedPct(p.percent);
        },
      });
      dlAbortRef.current = null;
      setCachedPct(100);
      setDlStatus("ready");
      triggerBlobFileSave(blob, downloadFileName);
    } catch (err) {
      dlAbortRef.current = null;
      if ((err as DOMException)?.name === "AbortError") {
        setDlStatus("paused");
      } else {
        setDlStatus("error");
      }
    }
  }, [video, videoSrc, dlStatus, cachedPct, bufferedPct, downloadFileName]);

  // Keyboard shortcuts (Esc, Space/K, C captions, M mute, Left/Right seek)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" && (e.target as HTMLInputElement).type !== "range") return;

      if (e.key === "Escape") {
        if (document.fullscreenElement) return;
        if (isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
          return;
        }
        e.preventDefault();
        onClose();
      } else if (e.key === " " || e.key.toLowerCase() === "k") {
        if (tag !== "BUTTON" && tag !== "A") {
          e.preventDefault();
          togglePlay();
        }
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "c" && video?.captions_url) {
        e.preventDefault();
        toggleCaptions();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSeek((videoRef.current?.currentTime ?? currentTime) + 5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSeek((videoRef.current?.currentTime ?? currentTime) - 5);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isFullscreen, onClose, togglePlay, toggleFullscreen, toggleCaptions, toggleMute, handleSeek, currentTime, video?.captions_url]);

  const liveRefs = useMemo(() => {
    if (!video?.references?.length || !manifest || !subjectCode) return [];
    const list: Array<{ ref: VideoReference; target: { video: SlideVideoEntry; primaryRef: string } }> = [];
    for (const r of video.references) {
      const target = getVideoBySlug(manifest, subjectCode, r.slug);
      if (target) list.push({ ref: r, target });
    }
    return list;
  }, [video, manifest, subjectCode]);

  const activeLiveRef = useMemo(() => {
    for (const item of liveRefs) {
      const dur = item.ref.duration_sec ?? 7;
      if (currentTime >= item.ref.at_sec - 0.2 && currentTime <= item.ref.at_sec + dur) {
        return item;
      }
    }
    return null;
  }, [liveRefs, currentTime]);

  const nextEpisodeTarget = useMemo(() => {
    if (!video?.next_slug || !manifest || !subjectCode) return null;
    return getVideoBySlug(manifest, subjectCode, video.next_slug);
  }, [video, manifest, subjectCode]);

  const jumpToReference = useCallback(
    (target: { video: SlideVideoEntry; primaryRef: string }, targetSec = 0) => {
      if (!video) return;
      const resumeSec = videoRef.current?.currentTime ?? currentTime;
      setReturnStack((prev) => [...prev.slice(-1), { video, slideRef, resumeSec }]);
      setRefsSheetOpen(false);
      setNavState({ video: target.video, slideRef: target.primaryRef, seekToSec: targetSec });
    },
    [video, slideRef, currentTime]
  );

  const jumpToNextEpisode = useCallback(() => {
    if (!nextEpisodeTarget) return;
    setReturnStack([]);
    setRefsSheetOpen(false);
    setNavState({ video: nextEpisodeTarget.video, slideRef: nextEpisodeTarget.primaryRef, seekToSec: 0 });
  }, [nextEpisodeTarget]);

  const returnToPrevious = useCallback(() => {
    setReturnStack((prev) => {
      if (prev.length === 0) return prev;
      const top = prev[prev.length - 1];
      setRefsSheetOpen(false);
      setNavState({
        video: top.video,
        slideRef: top.slideRef,
        seekToSec: Math.max(0, top.resumeSec - 1.5),
      });
      return prev.slice(0, -1);
    });
  }, []);

  const activeCue = useMemo(() => {
    if (!captionsOn || !captionTrack) return null;
    return findActiveCue(captionTrack.cues, currentTime);
  }, [captionsOn, captionTrack, currentTime]);

  if (!isOpen || !video) return null;

  const effectiveDuration = duration || video.duration_sec || 1;
  const progressPct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));
  const currentSpeed = SPEEDS[speedIdx];
  const activeVideoSrc = cachedBlobUrl || videoSrc;

  // Unified download progress bar state (reflects online buffering + resumable IndexedDB cache!)
  const displayDlPct =
    dlStatus === "ready"
      ? 100
      : dlStatus === "downloading" || dlStatus === "paused"
        ? Math.max(cachedPct, 0)
        : Math.max(cachedPct, bufferedPct);
  const isBufferedComplete = displayDlPct >= 99;
  const dlLabel =
    dlStatus === "downloading"
      ? `جارٍ ${displayDlPct}%`
      : dlStatus === "paused"
        ? `استئناف ${displayDlPct}%`
        : dlStatus === "ready"
          ? "محمّل · حفظ"
          : dlStatus === "error"
            ? "إعادة التحميل"
            : isBufferedComplete
              ? "حفظ فوري"
              : displayDlPct > 5
                ? `تحميل ${displayDlPct}%`
                : "تحميل";
  const dlTitle =
    dlStatus === "downloading"
      ? "انقر لإيقاف التحميل مؤقتاً (يمكنك الاستئناف لاحقاً بدون إعادة)"
      : dlStatus === "paused"
        ? `تم حفظ ${displayDlPct}%، انقر للاستئناف من حيث توقفت`
        : dlStatus === "ready" || isBufferedComplete
          ? "الفيديو جاهز بالكامل، انقر للحفظ الفوري على جهازك بدون استهلاك إنترنت إضافي"
          : `تحميل الفيديو بحجم ${video.size_mb.toFixed(1)} MB (يدعم الاستئناف)`;

  return (
    <div
      className="vexp-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="vexp-backdrop-dismiss"
        onClick={onClose}
        tabIndex={-1}
        aria-label="إغلاق مشغل الفيديو"
      />
      <div
        ref={dialogRef}
        className={`vexp-dialog ${isFullscreen ? "is-fullscreen" : ""} ${isFullscreen && fsHudVisible ? "is-fs-hud-open" : ""}`}
        dir="rtl"
        lang="ar"
        onPointerMove={(e) => {
          if (isFullscreen && e.pointerType === "mouse" && !fsHudVisible && Math.hypot(e.movementX, e.movementY) > 4) {
            lastPointerWakeRef.current = Date.now();
            wakeFsHud(true);
          }
        }}
      >
        {/* Compact Studio Header (Normal Modal Mode ONLY — Fullscreen uses auto-hiding MX-style Glass HUD!) */}
        {!isFullscreen && (
          <header className="vexp-header">
            <div className="vexp-header-meta">
              <span className="vexp-header-pip" aria-hidden="true">
                <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={34} height={34} />
                <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={34} height={34} />
              </span>
              <div className="vexp-header-copy">
                <div className="vexp-header-top">
                  {video.episode_code && (
                    <span className="vexp-ep-chip">{video.episode_code}</span>
                  )}
                  <span className="vexp-ref-chip">
                    <bdi dir="ltr">{slideRef}</bdi>
                  </span>
                  <span className="vexp-meta-dot" aria-hidden="true">·</span>
                  <span className="vexp-meta-spec">
                    <bdi dir="ltr">{formatDurationCompact(effectiveDuration)}</bdi>
                    {" · "}
                    <bdi dir="ltr">{video.size_mb.toFixed(1)} MB</bdi>
                  </span>
                </div>
                <h2 id={titleId} className="vexp-title">
                  {video.title_ar || slideTitle || slideRef}
                </h2>
              </div>
            </div>

            <div className="vexp-header-actions">
              {returnStack.length > 0 && (
                <button
                  type="button"
                  className="vexp-return-btn"
                  onClick={returnToPrevious}
                  title={`العودة إلى ${returnStack[returnStack.length - 1].video.episode_code || returnStack[returnStack.length - 1].slideRef}`}
                >
                  <span>↩ العودة لـ {returnStack[returnStack.length - 1].video.episode_code || returnStack[returnStack.length - 1].slideRef}</span>
                </button>
              )}
              <button
                ref={closeBtnRef}
                type="button"
                className="vexp-close-btn"
                onClick={onClose}
                aria-label="إغلاق مشغل الفيديو"
                title="إغلاق (Esc)"
              >
                <Icons.Cross size={18} />
              </button>
            </div>
          </header>
        )}

        {/* Unobstructed 9:16 Vertical Stage (True Edge-to-Edge Cinema Stage in Fullscreen!) */}
        <div className="vexp-stage-wrap">
          <div className="vexp-stage">
            <video
              key={`${cacheChecked ? activeVideoSrc : "init"}-${retryCount}`}
              ref={videoRef}
              className="vexp-video"
              src={cacheChecked ? activeVideoSrc : undefined}
              playsInline
              preload="auto"
              onClick={handleVideoStageClick}
              onDoubleClick={toggleFullscreen}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                }
                if (pendingSeekRef.current > 0.1) {
                  const target = Math.min(el.duration || pendingSeekRef.current, pendingSeekRef.current);
                  el.currentTime = target;
                  setCurrentTime(target);
                  pendingSeekRef.current = 0;
                }
                el.playbackRate = SPEEDS[speedIdx];
                syncBufferedFromVideo(el);
              }}
              onProgress={(e) => {
                setIsStalled(false);
                syncBufferedFromVideo(e.currentTarget);
              }}
              onLoadedData={(e) => syncBufferedFromVideo(e.currentTarget)}
              onCanPlay={(e) => {
                const el = e.currentTarget;
                setIsBuffering(false);
                setIsStalled(false);
                syncBufferedFromVideo(el);
                if (!hasAutoPlayedRef.current) {
                  hasAutoPlayedRef.current = true;
                  el.play().catch(() => {
                    // Browser blocked autoplay with sound — keep clear play overlay ready
                  });
                }
              }}
              onCanPlayThrough={(e) => {
                setIsBuffering(false);
                setIsStalled(false);
                syncBufferedFromVideo(e.currentTarget);
              }}
              onWaiting={() => setIsBuffering(true)}
              onStalled={() => {
                setIsBuffering(true);
                setIsStalled(true);
              }}
              onPlaying={() => {
                setIsBuffering(false);
                setIsStalled(false);
                setIsPlaying(true);
              }}
              onPause={() => {
                setIsPlaying(false);
                if (videoRef.current) {
                  setCurrentTime(videoRef.current.currentTime);
                  syncBufferedFromVideo(videoRef.current);
                }
              }}
              onEnded={(e) => {
                setIsPlaying(false);
                setHasEnded(true);
                setBufferedPct(100);
                setCurrentTime(e.currentTarget.duration || effectiveDuration);
                if (video?.slug) {
                  markVideoWatched(video.slug);
                  onWatched?.(video.slug);
                }
              }}
              onTimeUpdate={(e) => {
                if (!isPlaying) setCurrentTime(e.currentTarget.currentTime);
              }}
              onError={() => {
                setIsBuffering(false);
                setIsPlaying(false);
                setHasError(true);
              }}
            />

            {/* Optional Editorial Kinetic Arabic Captions Overlay (NOT movie subtitles!) */}
            {captionsOn && activeCue && !hasError && (
              <div className="vexp-caption-layer" aria-live="off">
                <div className="vexp-caption-pill" dir="rtl" lang="ar">
                  {activeCue.w.map(([word, ws, we], idx) => {
                    const isActive = currentTime >= ws - 0.03 && currentTime <= we + 0.05;
                    const isPast = currentTime > we + 0.05;
                    return (
                      <span
                        key={`${activeCue.s}-${idx}`}
                        className={`vexp-cap-word ${isActive ? "is-active" : isPast ? "is-past" : "is-upcoming"}`}
                      >
                        {word}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* End-of-Episode Next CTA (0px stolen during playback!) */}
            {hasEnded && nextEpisodeTarget && !refsSheetOpen && (
              <div className="vexp-next-overlay">
                <button type="button" className="vexp-next-btn" onClick={jumpToNextEpisode}>
                  <span>
                    الحلقة التالية ({nextEpisodeTarget.video.episode_code || nextEpisodeTarget.primaryRef}):{" "}
                    {nextEpisodeTarget.video.title_ar} ←
                  </span>
                </button>
              </div>
            )}

            {/* Subtle Center Play Button when paused in Normal Mode (Fullscreen uses MX Glass Center Transport!) */}
            {!isFullscreen && !isPlaying && !isBuffering && !hasError && (
              <button
                type="button"
                className="vexp-center-play"
                onClick={togglePlay}
                aria-label="تشغيل الفيديو"
              >
                <Icons.Play size={26} />
              </button>
            )}

            {/* Brief Seek Pill Feedback (-10s / +10s) */}
            {seekBadge && (
              <div className="vexp-seek-toast" aria-live="polite">
                <bdi dir="ltr">{seekBadge}</bdi>
              </div>
            )}

            {/* DEDICATED MX-PLAYER-STYLE AUTO-HIDING GLASS FULLSCREEN HUD */}
            {isFullscreen && !hasError && (
              <>
                {/* Top Frosted Glass Floating Bar */}
                <div
                  className={`vexp-fs-top ${fsHudVisible ? "is-visible" : ""}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="vexp-fs-top-meta">
                    <button
                      type="button"
                      className="vexp-glass-orb vexp-glass-orb-sm"
                      onClick={toggleFullscreen}
                      aria-label="الخروج من ملء الشاشة"
                      title="رجوع من ملء الشاشة (Esc / F)"
                    >
                      <Icons.Minimize size={16} />
                    </button>
                    {video.episode_code && (
                      <span className="vexp-glass-ep">{video.episode_code}</span>
                    )}
                    <h2 id={titleId} className="vexp-fs-title">
                      {video.title_ar || slideTitle || slideRef}
                    </h2>
                  </div>

                  <div className="vexp-fs-top-actions">
                    {returnStack.length > 0 && (
                      <button
                        type="button"
                        className="vexp-glass-pill is-accent"
                        onClick={returnToPrevious}
                      >
                        <span>↩ العودة لـ {returnStack[returnStack.length - 1].video.episode_code || returnStack[returnStack.length - 1].slideRef}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="vexp-glass-orb vexp-glass-orb-sm"
                      onClick={onClose}
                      aria-label="إغلاق المشغل"
                      title="إغلاق"
                    >
                      <Icons.Cross size={16} />
                    </button>
                  </div>
                </div>

                {/* Center Frosted Glass Transport Orbs (-10s | Play/Pause | +10s) */}
                {!isBuffering && (
                  <div
                    className={`vexp-fs-center ${fsHudVisible ? "is-visible" : ""}`}
                    dir="ltr"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="vexp-glass-orb vexp-glass-skip"
                      onClick={() => handleSkipBy(-10)}
                      aria-label="رجوع 10 ثوانٍ"
                      title="رجوع 10 ثوانٍ"
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                        <path d="M3 3v5h5" />
                      </svg>
                      <span className="vexp-skip-num">10</span>
                    </button>

                    <button
                      type="button"
                      className="vexp-glass-orb vexp-glass-play"
                      onClick={() => {
                        togglePlay();
                        wakeFsHud(true);
                      }}
                      aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                    >
                      {isPlaying ? <Icons.Pause size={28} /> : <Icons.Play size={28} />}
                    </button>

                    <button
                      type="button"
                      className="vexp-glass-orb vexp-glass-skip"
                      onClick={() => handleSkipBy(10)}
                      aria-label="تقديم 10 ثوانٍ"
                      title="تقديم 10 ثوانٍ"
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                        <path d="M21 3v5h-5" />
                      </svg>
                      <span className="vexp-skip-num">10</span>
                    </button>
                  </div>
                )}

                {/* Bottom Frosted Glass Floating Dock */}
                <div
                  className={`vexp-fs-bottom ${fsHudVisible ? "is-visible" : ""}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Compact Glass References Drawer above timeline (only when user taps المراجع) */}
                  {refsSheetOpen && liveRefs.length > 0 && (
                    <div className="vexp-fs-refs-bar" role="region" aria-label="المراجع المذكورة في الحلقة">
                      <div className="vexp-refs-head">
                        <span>المراجع المذكورة في هذه الحلقة</span>
                        <button
                          type="button"
                          className="vexp-refs-close"
                          onClick={() => setRefsSheetOpen(false)}
                          aria-label="إغلاق قائمة المراجع"
                        >
                          <Icons.Cross size={13} />
                        </button>
                      </div>
                      <div className="vexp-refs-list">
                        {liveRefs.map(({ ref, target }, i) => {
                          const isNow = activeLiveRef?.ref === ref;
                          return (
                            <button
                              key={`${ref.slug}-${i}`}
                              type="button"
                              className={`vexp-ref-row ${isNow ? "is-now" : ""}`}
                              onClick={() => jumpToReference(target, ref.target_sec ?? 0)}
                            >
                              <span className="vexp-ref-row-main">
                                <span className="vexp-ref-badge-ep">
                                  {target.video.episode_code || target.primaryRef}
                                </span>
                                <span className="vexp-ref-row-title">{ref.label_ar}</span>
                              </span>
                              <span className="vexp-ref-row-go">
                                <bdi dir="ltr">{formatDurationCompact(ref.at_sec)}</bdi>
                                <span>انتقل ←</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Slim Cinema Progress Bar */}
                  <div className="vexp-fs-scrub" dir="ltr">
                    <span className="vexp-fs-time">{formatDurationCompact(currentTime)}</span>
                    <div className="vexp-range-wrap vexp-fs-range-wrap">
                      <div className="vexp-range-track vexp-fs-track" aria-hidden="true">
                        <div
                          className="vexp-range-buffered"
                          style={{ width: `${Math.max(bufferedPct, cachedPct)}%` }}
                        />
                        <div className="vexp-range-fill vexp-fs-fill" style={{ width: `${progressPct}%` }} />
                      </div>
                      <input
                        type="range"
                        className="vexp-range vexp-fs-range"
                        min={0}
                        max={effectiveDuration}
                        step={0.05}
                        value={Math.min(currentTime, effectiveDuration)}
                        onChange={(e) => {
                          handleSeek(Number(e.target.value));
                          wakeFsHud(true);
                        }}
                        aria-label="شريط تقدم الفيديو"
                      />
                    </div>
                    <span className="vexp-fs-time">{formatDurationCompact(effectiveDuration)}</span>
                  </div>

                  {/* Single Sleek Glass Pill Control Row */}
                  <div className="vexp-fs-pillbar">
                    <button
                      type="button"
                      className={`vexp-glass-pill ${currentSpeed !== 1 ? "is-accent" : ""}`}
                      onClick={() => {
                        cycleSpeed();
                        wakeFsHud(true);
                      }}
                      title="تغيير سرعة التشغيل"
                    >
                      <bdi dir="ltr">{currentSpeed}x</bdi>
                    </button>

                    <button
                      type="button"
                      className="vexp-glass-pill vexp-glass-icon"
                      onClick={() => {
                        toggleMute();
                        wakeFsHud(true);
                      }}
                      aria-label={isMuted ? "إلغاء كتم الصوت" : "كتم الصوت"}
                    >
                      {isMuted ? <Icons.VolumeMute size={16} /> : <Icons.Volume size={16} />}
                    </button>

                    {liveRefs.length > 0 && (
                      <button
                        type="button"
                        className={`vexp-glass-pill ${refsSheetOpen || activeLiveRef ? "is-accent" : ""}`}
                        onClick={() => {
                          if (!refsSheetOpen && videoRef.current && !videoRef.current.paused) {
                            videoRef.current.pause();
                          }
                          setRefsSheetOpen((o) => !o);
                          wakeFsHud(false);
                        }}
                      >
                        {activeLiveRef && <span className="vexp-refs-dot" aria-hidden="true" />}
                        <span>المراجع ({liveRefs.length})</span>
                      </button>
                    )}

                    {video.captions_url && (
                      <button
                        type="button"
                        className={`vexp-glass-pill ${captionsOn ? "is-accent" : ""}`}
                        onClick={() => {
                          toggleCaptions();
                          wakeFsHud(true);
                        }}
                      >
                        <Icons.Subtitles size={15} />
                        <span>{captionsOn ? "الترجمة" : "ترجمة"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className={`vexp-glass-pill ${dlStatus === "ready" || isBufferedComplete ? "is-ready" : ""}`}
                      onClick={() => {
                        handleDownloadAction();
                        wakeFsHud(true);
                      }}
                      title={dlTitle}
                    >
                      {dlStatus === "ready" || isBufferedComplete ? (
                        <Icons.Check size={14} />
                      ) : (
                        <Icons.Download size={14} />
                      )}
                      <span>
                        {dlStatus === "downloading"
                          ? `${displayDlPct}%`
                          : dlStatus === "ready" || isBufferedComplete
                            ? "حفظ"
                            : "تحميل"}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Buffering / Slow-Network Stall Recovery State */}
            {isBuffering && !hasError && (
              <div className="vexp-status-overlay" role="status" aria-live="polite">
                <span className="vexp-spinner" aria-hidden="true" />
                <span>
                  {isStalled
                    ? "الاتصال بطيء حالياً، جارٍ انتظار استكمال البث..."
                    : bufferedPct > 0 && bufferedPct < 100
                      ? `جارٍ تجهيز الشرح (${bufferedPct}%)...`
                      : "جارٍ تجهيز الشرح..."}
                </span>
                {isStalled && (
                  <button
                    type="button"
                    className="vexp-retry-btn"
                    onClick={recoverStalledStream}
                  >
                    <Icons.Rotate size={14} />
                    <span>تنشيط البث</span>
                  </button>
                )}
              </div>
            )}

            {/* Offline / Error State */}
            {hasError && (
              <div className="vexp-status-overlay vexp-error-overlay" role="alert">
                <Icons.WifiOff size={28} />
                <p className="vexp-error-msg">
                  تعذر تحميل فيديو الشرح حالياً. تحقق من الاتصال أو أعد المحاولة.
                </p>
                <button
                  type="button"
                  className="vexp-retry-btn"
                  onClick={() => setRetryCount((n) => n + 1)}
                >
                  <Icons.Rotate size={14} />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Clean Control Dock (Normal Mode ONLY — Fullscreen uses auto-hiding MX Glass HUD!) */}
        {!isFullscreen && (
        <div className="vexp-controls">
          {/* Timeline row — LTR strictly for time progression per rtl.md */}
          <div className="vexp-scrub-row" dir="ltr">
            <span className="vexp-time">{formatDurationCompact(currentTime)}</span>
            <div className="vexp-range-wrap">
              <div className="vexp-range-track" aria-hidden="true">
                <div
                  className="vexp-range-buffered"
                  style={{ width: `${Math.max(bufferedPct, cachedPct)}%` }}
                />
                <div className="vexp-range-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <input
                type="range"
                className="vexp-range"
                min={0}
                max={effectiveDuration}
                step={0.05}
                value={Math.min(currentTime, effectiveDuration)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="شريط تقدم الفيديو"
              />
            </div>
            <span className="vexp-time">{formatDurationCompact(effectiveDuration)}</span>
          </div>

          {/* Primary Actions Row */}
          <div className="vexp-actions-row">
            <div className="vexp-actions-group">
              <button
                type="button"
                className="vexp-ctrl-btn vexp-ctrl-primary"
                onClick={togglePlay}
                aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                title={isPlaying ? "إيقاف مؤقت (Space)" : "تشغيل (Space)"}
              >
                {isPlaying ? <Icons.Pause size={15} /> : <Icons.Play size={15} />}
                <span>{isPlaying ? "إيقاف" : "تشغيل"}</span>
              </button>

              <button
                type="button"
                className="vexp-ctrl-btn vexp-icon-only"
                onClick={toggleMute}
                aria-label={isMuted ? "إلغاء كتم الصوت" : "كتم الصوت"}
                aria-pressed={isMuted}
                title={isMuted ? "إلغاء كتم الصوت (M)" : "كتم الصوت (M)"}
              >
                {isMuted ? <Icons.VolumeMute size={15} /> : <Icons.Volume size={15} />}
              </button>

              <button
                type="button"
                className={`vexp-ctrl-btn ${currentSpeed !== 1 ? "is-on" : ""}`}
                onClick={cycleSpeed}
                aria-label={`سرعة التشغيل الحالية ${currentSpeed}x، انقر للتبديل`}
                title="تغيير سرعة التشغيل"
              >
                <bdi dir="ltr">{currentSpeed}x</bdi>
              </button>
            </div>

            <div className="vexp-actions-group">
              {liveRefs.length > 0 && (
                <button
                  type="button"
                  className={`vexp-ctrl-btn vexp-refs-btn ${refsSheetOpen ? "is-on" : ""} ${activeLiveRef ? "has-active-ref" : ""}`}
                  onClick={() => {
                    if (!refsSheetOpen && videoRef.current && !videoRef.current.paused) {
                      videoRef.current.pause();
                    }
                    setRefsSheetOpen((o) => !o);
                  }}
                  aria-expanded={refsSheetOpen}
                  title="المراجع والدروس السابقة المذكورة في هذه الحلقة"
                >
                  {activeLiveRef && <span className="vexp-refs-dot" aria-hidden="true" />}
                  <span>المراجع ({liveRefs.length})</span>
                </button>
              )}

              {video.captions_url && (
                <button
                  type="button"
                  className={`vexp-ctrl-btn ${captionsOn ? "is-on" : ""}`}
                  onClick={toggleCaptions}
                  aria-pressed={captionsOn}
                  title="تشغيل أو إيقاف الترجمة التفاعلية الاختيارية (C)"
                >
                  <Icons.Subtitles size={15} />
                  <span>
                    {captionsLoading
                      ? "جارٍ..."
                      : captionsFailed
                        ? "تعذرت"
                        : captionsOn
                          ? "الترجمة: مفعّلة"
                          : "ترجمة"}
                  </span>
                </button>
              )}

              <button
                type="button"
                className={`vexp-ctrl-btn vexp-icon-only ${isFullscreen ? "is-on" : ""}`}
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "الخروج من ملء الشاشة" : "تكبير الفيديو لملء الشاشة"}
                aria-pressed={isFullscreen}
                title={isFullscreen ? "الخروج من ملء الشاشة (F)" : "ملء الشاشة (F)"}
              >
                {isFullscreen ? <Icons.Minimize size={15} /> : <Icons.Maximize size={15} />}
              </button>

              <button
                type="button"
                className={`vexp-ctrl-btn vexp-dl-btn ${
                  dlStatus === "ready" || isBufferedComplete
                    ? "is-ready"
                    : dlStatus === "downloading"
                      ? "is-downloading"
                      : dlStatus === "paused"
                        ? "is-paused"
                        : ""
                }`}
                onClick={handleDownloadAction}
                aria-label={dlTitle}
                title={dlTitle}
              >
                <span
                  className="vexp-dl-fill"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, displayDlPct / 100))})` }}
                  aria-hidden="true"
                />
                <span className="vexp-dl-content">
                  {dlStatus === "ready" || isBufferedComplete ? (
                    <Icons.Check size={14} />
                  ) : dlStatus === "downloading" ? (
                    <Icons.Pause size={13} />
                  ) : (
                    <Icons.Download size={14} />
                  )}
                  <span>{dlLabel}</span>
                </span>
              </button>
            </div>
          </div>

          {/* Non-Blocking Inline References Drawer cleanly BELOW controls (NEVER covers the video!) */}
          {refsSheetOpen && liveRefs.length > 0 && (
            <div className="vexp-refs-drawer" role="region" aria-label="المراجع المذكورة في الحلقة">
              <div className="vexp-refs-head">
                <span>المراجع المذكورة في هذه الحلقة</span>
                <button
                  type="button"
                  className="vexp-refs-close"
                  onClick={() => setRefsSheetOpen(false)}
                  aria-label="إغلاق قائمة المراجع"
                >
                  <Icons.Cross size={13} />
                </button>
              </div>
              <div className="vexp-refs-list">
                {liveRefs.map(({ ref, target }, i) => {
                  const isNow = activeLiveRef?.ref === ref;
                  return (
                    <button
                      key={`${ref.slug}-${i}`}
                      type="button"
                      className={`vexp-ref-row ${isNow ? "is-now" : ""}`}
                      onClick={() => jumpToReference(target, ref.target_sec ?? 0)}
                    >
                      <span className="vexp-ref-row-main">
                        <span className="vexp-ref-badge-ep">
                          {target.video.episode_code || target.primaryRef}
                        </span>
                        <span className="vexp-ref-row-title">{ref.label_ar}</span>
                      </span>
                      <span className="vexp-ref-row-go">
                        <bdi dir="ltr">{formatDurationCompact(ref.at_sec)}</bdi>
                        <span>انتقل ←</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
