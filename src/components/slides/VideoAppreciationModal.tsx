// ==============================================================================
// المنصة التعليمية الموحدة — رسالة شكر وطلب رأي خاص لمن شاهد 80% بمشاهدة حقيقية
// Sincere Arabic Gratitude · Zero Emojis · Direct Telegram & WhatsApp Feedback
// Accessible Dialog (Escape / Backdrop Dismiss) · Western Latin Digits Only
// ==============================================================================

import React, { useEffect, useId, useMemo, useRef } from "react";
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

export const VideoAppreciationModal: React.FC<VideoAppreciationModalProps> = ({
  isOpen,
  subjectName,
  summary,
  onClose
}) => {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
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
  }, [isOpen, onClose]);

  const links = useMemo(
    () => buildOwnerFeedbackLinks(subjectName, summary?.overallGenuinePct ?? 80),
    [subjectName, summary?.overallGenuinePct]
  );

  if (!isOpen || !summary) return null;

  return (
    <div
      className="usp-modal-overlay usp-vip-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="card usp-modal-card usp-vip-modal"
        dir="rtl"
        lang="ar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="usp-vip-top">
          <div className="usp-vip-hero">
            <span className="usp-vip-pip" aria-hidden="true">
              <img src={PIP_DARK_SRC} alt="" className="pip-svg-dark" width={54} height={54} />
              <img src={PIP_LIGHT_SRC} alt="" className="pip-svg-light" width={54} height={54} />
            </span>
            <div className="usp-vip-badges">
              <span className="usp-vip-pill">
                <Icons.Heart size={13} />
                <span>رسالة شكر خاصة لك</span>
              </span>
              <span className="usp-vip-stat">
                مشاهدة حقيقية <b className="usp-num">{summary.overallGenuinePct}%</b> (
                <b className="usp-num">{summary.genuinelyWatchedVideos}</b> /{" "}
                <b className="usp-num">{summary.totalVideos}</b> فيديو)
              </span>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onClose}
            aria-label="إغلاق رسالة الشكر"
          >
            <Icons.Cross size={16} />
          </button>
        </div>

        <div className="usp-vip-body">
          <h2 id={titleId} className="usp-vip-title">
            شكراً من القلب على متابعتك ومذاكرتك الجادة!
          </h2>

          <p className="usp-vip-text">
            لاحظنا أنك تابعت أكثر من <b className="usp-num">80%</b> من فيديوهات شرح مادة{" "}
            <b>{subjectName}</b> بمشاهدة حقيقية وتركيز كامل. نتمنى من كل قلبنا أنك استفدت فعلاً
            وأن الشروحات سهّلت عليك الفهم والمذاكرة، وندعو لك بالتوفيق والدرجات العالية في اختبارك.
          </p>

          <div className="usp-vip-ask-box">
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

          <div className="usp-vip-contact-grid">
            <a
              href={links.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="usp-vip-contact-btn is-tg"
              onClick={onClose}
            >
              <Icons.Telegram size={18} />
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
              onClick={onClose}
            >
              <Icons.WhatsApp size={18} />
              <span className="usp-vip-contact-copy">
                <strong>مراسلة عبر واتساب</strong>
                <small dir="ltr">{OWNER_CONTACT.whatsappDisplay}</small>
              </span>
              <Icons.ExternalLink size={14} />
            </a>
          </div>
        </div>

        <div className="usp-vip-footer">
          <button type="button" className="btn btn-sm" onClick={onClose}>
            شكراً لك، سأكمل المذاكرة الآن
          </button>
        </div>
      </div>
    </div>
  );
};
