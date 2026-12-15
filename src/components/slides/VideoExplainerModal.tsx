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
  loadKineticCaptions,
  resolveVideoUrl,
  type KineticCaptionCue,
  type KineticCaptionTrack,
  type SlideVideoEntry,
} from "../../lib/videoExplainers";

interface VideoExplainerModalProps {
  isOpen: boolean;
  video: SlideVideoEntry | null;
  slideRef: string;
  slideTitle?: string;
  onClose: () => void;
}

const CAPTIONS_PREF_KEY = "unified_video_captions_v1";
const SPEEDS = [1, 1.25, 1.5, 0.75] as const;

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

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
  video,
  slideRef,
  slideTitle,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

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

  // Reset player state when opening a new video
  useEffect(() => {
    if (!isOpen || !video) return;
    setIsPlaying(false);
    setIsBuffering(true);
    setHasError(false);
    setCurrentTime(0);
    setDuration(video.duration_sec || 0);
    setSpeedIdx(0);
    setCaptionTrack(null);
    setCaptionsFailed(false);
  }, [isOpen, video, retryCount]);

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

  const toggleFullscreen = useCallback(() => {
    const dlg = dialogRef.current;
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (dlg && typeof dlg.requestFullscreen === "function") {
      dlg.requestFullscreen().catch(() => {
        vid?.webkitEnterFullscreen?.();
      });
    } else if (vid && typeof vid.webkitEnterFullscreen === "function") {
      vid.webkitEnterFullscreen();
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsFullscreen(false);
      return;
    }
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      if (document.fullscreenElement && document.fullscreenElement === dialogRef.current) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isOpen]);

  const handleSeek = useCallback((nextTime: number) => {
    const el = videoRef.current;
    if (!el) return;
    const maxD = el.duration || duration || 0;
    const clamped = Math.max(0, Math.min(maxD, nextTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  // Keyboard shortcuts (Esc, Space/K, C captions, M mute, Left/Right seek)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" && (e.target as HTMLInputElement).type !== "range") return;

      if (e.key === "Escape") {
        if (document.fullscreenElement) return;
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
  }, [isOpen, onClose, togglePlay, toggleFullscreen, toggleCaptions, toggleMute, handleSeek, currentTime, video?.captions_url]);

  const activeCue = useMemo(() => {
    if (!captionsOn || !captionTrack) return null;
    return findActiveCue(captionTrack.cues, currentTime);
  }, [captionsOn, captionTrack, currentTime]);

  if (!isOpen || !video) return null;

  const effectiveDuration = duration || video.duration_sec || 1;
  const progressPct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));
  const currentSpeed = SPEEDS[speedIdx];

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
        className={`vexp-dialog ${isFullscreen ? "is-fullscreen" : ""}`}
        dir="rtl"
        lang="ar"
      >
        {/* Compact Studio Header */}
        <header className="vexp-header">
          <div className="vexp-header-meta">
            <span className="vexp-header-pip" aria-hidden="true">
              <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={34} height={34} />
              <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={34} height={34} />
            </span>
            <div className="vexp-header-copy">
              <div className="vexp-header-top">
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
        </header>

        {/* Unobstructed 9:16 Vertical Stage */}
        <div className="vexp-stage-wrap">
          <div className="vexp-stage">
            <video
              key={`${videoSrc}-${retryCount}`}
              ref={videoRef}
              className="vexp-video"
              src={videoSrc}
              playsInline
              preload="metadata"
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                }
                el.playbackRate = SPEEDS[speedIdx];
                setIsBuffering(false);
                el.play().catch(() => {
                  // Browser blocked autoplay with sound — keep clear play overlay ready
                });
              }}
              onCanPlay={() => setIsBuffering(false)}
              onWaiting={() => setIsBuffering(true)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
              }}
              onPause={() => {
                setIsPlaying(false);
                if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
              }}
              onEnded={() => {
                setIsPlaying(false);
                if (videoRef.current) setCurrentTime(videoRef.current.duration || effectiveDuration);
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

            {/* Subtle Center Play Button when paused (never obscures video while playing) */}
            {!isPlaying && !isBuffering && !hasError && (
              <button
                type="button"
                className="vexp-center-play"
                onClick={togglePlay}
                aria-label="تشغيل الفيديو"
              >
                <Icons.Play size={26} />
              </button>
            )}

            {/* Buffering State */}
            {isBuffering && !hasError && (
              <div className="vexp-status-overlay" role="status" aria-live="polite">
                <span className="vexp-spinner" aria-hidden="true" />
                <span>جارٍ تحميل الشرح...</span>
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

        {/* Dedicated Clean Control Dock (Sits cleanly below the 9:16 stage so Pip is never covered!) */}
        <div className="vexp-controls">
          {/* Timeline row — LTR strictly for time progression per rtl.md */}
          <div className="vexp-scrub-row" dir="ltr">
            <span className="vexp-time">{formatDurationCompact(currentTime)}</span>
            <div className="vexp-range-wrap">
              <div className="vexp-range-track" aria-hidden="true">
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

              <a
                className="vexp-ctrl-btn vexp-download-link"
                href={videoSrc}
                download={downloadFileName}
                title={`تحميل الفيديو خفيف الحجم (${video.size_mb.toFixed(1)} MB)`}
              >
                <Icons.Download size={14} />
                <span>تحميل</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
