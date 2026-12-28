// ==============================================================================
// المنصة التعليمية الموحدة — رسالة شكر وطلب رأي خاص لمن شاهد 80% بمشاهدة حقيقية
// Silky Spring Enter/Exit Transitions · One-Shot Geometric Sparkle Burst
// Animated SVG Genuine-Watch Ring + Count-Up · Zero Emojis · 60fps GPU Only
// ==============================================================================

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  buildOwnerFeedbackLinks,
  OWNER_CONTACT,
  type SubjectGenuineWatchSummary
} from "../../lib/videoAppreciation";

interface VideoAppreciationModalProps {
  isOpen: boolean;
  subjectName: string;
  summary: SubjectGenuineWatchSummary | null;
  onClose: () => void;
}

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");
const EXIT_DURATION_MS = 220;
const RING_RADIUS = 23;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Deterministic one-shot celebration particles (pure CSS transforms — 0 layout cost!)
const SPARKLE_PARTICLES: ReadonlyArray<{
  tx: number;
  ty: number;
  rot: number;
  delay: number;
  size: number;
  shape: "dot" | "diamond" | "pill";
  tone: "ok" | "acc" | "sky" | "gold";
}> = [
  { tx: -115, ty: -62, rot: -140, delay: 40, size: 8, shape: "diamond", tone: "ok" },
  { tx: -84, ty: -92, rot: 110, delay: 80, size: 7, shape: "dot", tone: "gold" },
  { tx: -46, ty: -104, rot: -95, delay: 55, size: 9, shape: "pill", tone: "sky" },
  { tx: -12, ty: -112, rot: 160, delay: 95, size: 8, shape: "diamond", tone: "acc" },
  { tx: 28, ty: -108, rot: -120, delay: 65, size: 7, shape: "dot", tone: "ok" },
  { tx: 66, ty: -94, rot: 135, delay: 110, size: 9, shape: "pill", tone: "gold" },
  { tx: 102, ty: -68, rot: -150, delay: 75, size: 8, shape: "diamond", tone: "sky" },
  { tx: 128, ty: -30, rot: 95, delay: 125, size: 6, shape: "dot", tone: "acc" },
  { tx: -126, ty: -18, rot: 120, delay: 115, size: 6, shape: "pill", tone: "gold" },
  { tx: -98, ty: 24, rot: -80, delay: 145, size: 7, shape: "dot", tone: "sky" },
  { tx: 96, ty: 18, rot: 140, delay: 135, size: 7, shape: "diamond", tone: "ok" },
  { tx: -62, ty: -58, rot: 170, delay: 155, size: 6, shape: "diamond", tone: "acc" },
  { tx: 54, ty: -60, rot: -165, delay: 165, size: 6, shape: "dot", tone: "ok" },
  { tx: 4, ty: -74, rot: 90, delay: 130, size: 7, shape: "pill", tone: "sky" },
  { tx: -138, ty: -44, rot: -110, delay: 185, size: 6, shape: "dot", tone: "ok" },
  { tx: 136, ty: -54, rot: 125, delay: 190, size: 7, shape: "diamond", tone: "gold" }
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}

export const VideoAppreciationModal: React.FC<VideoAppreciationModalProps> = ({
  isOpen,
  subjectName,
  summary,
  onClose
}) => {
  const titleId = useId();
  const ringGradId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const [rendered, setRendered] = useState(false);
  const renderedRef = useRef(false);
  const [stage, setStage] = useState<"entering" | "open" | "closing">("entering");
  const [snapshot, setSnapshot] = useState<{
    subjectName: string;
    summary: SubjectGenuineWatchSummary;
  } | null>(null);
  const [displayPct, setDisplayPct] = useState(0);

  // Sync mount / smooth enter / smooth exit lifecycle (zero double-rAF restart!)
  useEffect(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (isOpen && summary) {
      renderedRef.current = true;
      setSnapshot({ subjectName, summary });
      setRendered(true);
      setStage("entering");
      let raf1 = 0;
      let raf2 = 0;
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setStage("open");
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    if (renderedRef.current) {
      setStage("closing");
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        renderedRef.current = false;
        setRendered(false);
        setSnapshot(null);
      }, prefersReducedMotion() ? 0 : EXIT_DURATION_MS);
    }
    return undefined;
  }, [isOpen, summary, subjectName]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  // Smooth count-up animation for genuine-watch percentage (respects reduced motion)
  useEffect(() => {
    if (!rendered || stage !== "open" || !snapshot) return;
    const target = Math.max(0, Math.min(100, snapshot.summary.overallGenuinePct));
    if (prefersReducedMotion()) {
      setDisplayPct(target);
      return;
    }
    setDisplayPct(0);
    let rafId = 0;
    const duration = 880;
    const delayTimer = window.setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplayPct(Math.round(target * eased));
        if (t < 1) {
          rafId = window.requestAnimationFrame(tick);
        }
      };
      rafId = window.requestAnimationFrame(tick);
    }, 140);
    return () => {
      window.clearTimeout(delayTimer);
      window.cancelAnimationFrame(rafId);
    };
  }, [rendered, stage, snapshot]);

  const requestClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow =
        prevOverflow === "hidden" && !document.querySelector(".vexp-backdrop, .usp-modal-overlay:not(.usp-vip-overlay)")
          ? ""
          : prevOverflow;
    };
  }, [rendered, requestClose]);

  const activeSubject = snapshot?.subjectName ?? subjectName;
  const activeSummary = snapshot?.summary ?? summary;

  const links = useMemo(
    () => buildOwnerFeedbackLinks(activeSubject, activeSummary?.overallGenuinePct ?? 80),
    [activeSubject, activeSummary?.overallGenuinePct]
  );

  if (!rendered || !activeSummary) return null;

  const targetPct = Math.max(0, Math.min(100, activeSummary.overallGenuinePct));
  const ringOffset =
    stage === "open"
      ? RING_CIRCUMFERENCE * (1 - targetPct / 100)
      : RING_CIRCUMFERENCE;

  return (
    <div
      className={`usp-modal-overlay usp-vip-overlay is-${stage}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={requestClose}
    >
      <div
        className={`card usp-modal-card usp-vip-modal is-${stage}`}
        dir="rtl"
        lang="ar"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient Header Aurora + One-Shot Glass Sheen Sweep */}
        <div className="usp-vip-aurora" aria-hidden="true" />
        <div className="usp-vip-sheen" aria-hidden="true" />

        {/* One-Shot Celebratory Sparkle Burst (Pure GPU Transform + Opacity, Auto-Fades!) */}
        <div className="usp-vip-burst" aria-hidden="true">
          {SPARKLE_PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className={`usp-vip-spark is-${p.shape} is-${p.tone}`}
              style={
                {
                  "--tx": `${p.tx}px`,
                  "--ty": `${p.ty}px`,
                  "--rot": `${p.rot}deg`,
                  "--delay": `${p.delay}ms`,
                  "--sz": `${p.size}px`
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        <div className="usp-vip-top usp-vip-stagger" style={{ "--vip-d": "40ms" } as React.CSSProperties}>
          <div className="usp-vip-hero">
            <span className="usp-vip-pip" aria-hidden="true">
              <span className="usp-vip-pip-pulse" />
              <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={54} height={54} />
              <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={54} height={54} />
            </span>

            <div className="usp-vip-badges">
              <span className="usp-vip-pill">
                <Icons.Heart size={13} />
                <span>رسالة شكر خاصة لك</span>
              </span>
              <span className="usp-vip-stat">
                أكملت{" "}
                <b className="usp-num">{activeSummary.genuinelyWatchedVideos}</b> /{" "}
                <b className="usp-num">{activeSummary.totalVideos}</b> فيديو بمشاهدة حقيقية
              </span>
            </div>
          </div>

          <div className="usp-vip-top-end">
            {/* Animated SVG Genuine-Watch Ring */}
            <div
              className="usp-vip-ring-wrap"
              title={`نسبة المشاهدة الحقيقية: ${targetPct}%`}
              aria-label={`نسبة المشاهدة الحقيقية ${targetPct} بالمئة`}
            >
              <svg width="56" height="56" viewBox="0 0 56 56" className="usp-vip-ring-svg">
                <defs>
                  <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>
                <circle cx="28" cy="28" r={RING_RADIUS} className="usp-vip-ring-track" />
                <circle
                  cx="28"
                  cy="28"
                  r={RING_RADIUS}
                  className="usp-vip-ring-fill"
                  stroke={`url(#${ringGradId})`}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="usp-vip-ring-num usp-num" dir="ltr">
                {displayPct}%
              </span>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-icon btn-sm"
              onClick={requestClose}
              aria-label="إغلاق رسالة الشكر"
            >
              <Icons.Cross size={16} />
            </button>
          </div>
        </div>

        <div className="usp-vip-body">
          <h2
            id={titleId}
            className="usp-vip-title usp-vip-stagger"
            style={{ "--vip-d": "110ms" } as React.CSSProperties}
          >
            شكراً من القلب على متابعتك ومذاكرتك الجادة!
          </h2>

          <p className="usp-vip-text usp-vip-stagger" style={{ "--vip-d": "175ms" } as React.CSSProperties}>
            لاحظنا أنك تابعت أكثر من <b className="usp-num">80%</b> من فيديوهات شرح مادة{" "}
            <b>{activeSubject}</b> بمشاهدة حقيقية وتركيز كامل. نتمنى من كل قلبنا أنك استفدت فعلاً
            وأن الشروحات سهّلت عليك الفهم والمذاكرة، وندعو لك بالتوفيق والدرجات العالية في اختبارك.
          </p>

          <div
            className="usp-vip-ask-box usp-vip-stagger"
            style={{ "--vip-d": "240ms" } as React.CSSProperties}
          >
            <div className="usp-vip-ask-head">
              <Icons.Tip size={15} />
              <span>طلب خاص وبسيط منك:</span>
            </div>
            <p className="usp-vip-ask-text">
              بما أنك من أكثر الطلاب متابعةً للشروحات، رأيك يهمّنا جداً لتطوير الفيديوهات القادمة.
              لو واجهتك أي صعوبة، أو نقطة غير واضحة، أو ثغرة في الشرح أو الصوت أو الترتيب —
              يسعدنا جداً تتواصل معنا مباشرة عبر تيليجرام أو واتساب وتخبرنا بصراحة تامة حتى نصلحها
              ونطوّرها للدفعة كلها.
            </p>
          </div>

          <div
            className="usp-vip-contact-grid usp-vip-stagger"
            style={{ "--vip-d": "310ms" } as React.CSSProperties}
          >
            <a
              href={links.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="usp-vip-contact-btn is-tg"
              onClick={requestClose}
            >
              <span className="usp-vip-contact-ic">
                <Icons.Telegram size={19} />
              </span>
              <span className="usp-vip-contact-copy">
                <strong>مراسلة عبر تيليجرام</strong>
                <small dir="ltr">@{OWNER_CONTACT.telegramUsername}</small>
              </span>
              <Icons.ExternalLink size={14} />
            </a>

            <a
              href={links.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="usp-vip-contact-btn is-wa"
              onClick={requestClose}
            >
              <span className="usp-vip-contact-ic">
                <Icons.WhatsApp size={19} />
              </span>
              <span className="usp-vip-contact-copy">
                <strong>مراسلة عبر واتساب</strong>
                <small dir="ltr">{OWNER_CONTACT.whatsappDisplay}</small>
              </span>
              <Icons.ExternalLink size={14} />
            </a>
          </div>
        </div>

        <div
          className="usp-vip-footer usp-vip-stagger"
          style={{ "--vip-d": "370ms" } as React.CSSProperties}
        >
          <button type="button" className="btn btn-sm" onClick={requestClose}>
            شكراً لك، سأكمل المذاكرة الآن
          </button>
        </div>
      </div>
    </div>
  );
};
