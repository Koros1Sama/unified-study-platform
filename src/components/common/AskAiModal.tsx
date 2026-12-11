// ==============================================================================
// المنصة التعليمية الموحدة — نافذة «اسأل AI» ونسخ البرومبت الموحّد (AskAiModal)
// Shows visible System Prompt + Subject Metadata + Collapsible Slide/MD Content
// Clear GPT/Gemini Instructions · One-Click Full Copy · Zero Emojis
// ==============================================================================

import React, { useEffect, useMemo, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import {
  ASK_AI_GOALS,
  buildAskAiPrompt,
  type AskAiContext
} from "../../lib/askAiPrompt";
import type { SubjectMeta } from "../../types";

interface AskAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  subject: SubjectMeta;
  context: AskAiContext | null;
  onToast?: (msg: string) => void;
}

export const AskAiModal: React.FC<AskAiModalProps> = ({
  isOpen,
  onClose,
  subject,
  context,
  onToast
}) => {
  const [goalId, setGoalId] = useState<string>("explain");
  const [customQuestion, setCustomQuestion] = useState<string>("");
  const [scope, setScope] = useState<"single" | "lecture">("single");
  const [includeNotes, setIncludeNotes] = useState<boolean>(true);
  const [contentExpanded, setContentExpanded] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !context) return;
    setGoalId("explain");
    setCustomQuestion("");
    setScope(context.kind === "lecture" ? "lecture" : "single");
    setIncludeNotes(true);
    setContentExpanded(false);
    setCopied(false);
  }, [isOpen, context]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const built = useMemo(() => {
    if (!context) return null;
    return buildAskAiPrompt({
      subject,
      context,
      scope,
      goalId,
      customQuestion,
      includeNotes
    });
  }, [subject, context, scope, goalId, customQuestion, includeNotes]);

  if (!isOpen || !context || !built) return null;

  const canSwitchScope =
    context.kind === "slide" &&
    Array.isArray(context.lectureSlides) &&
    context.lectureSlides.length > 1;
  const isBook = subject.page_layout === "book";

  const copyText = (text: string) => {
    const finish = () => {
      setCopied(true);
      onToast?.("تم نسخ البرومبت كاملاً — الصقه الآن في ChatGPT أو Gemini.");
      window.setTimeout(() => setCopied(false), 3000);
    };
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) finish();
      } catch {
        onToast?.("تعذر النسخ التلقائي — حدد النص يدوياً.");
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(finish).catch(fallback);
    } else {
      fallback();
    }
  };

  return (
    <div
      className="usp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="اسأل الذكاء الاصطناعي — نسخ البرومبت الجاهز"
      onClick={onClose}
    >
      <div className="card usp-askai-modal" onClick={(e) => e.stopPropagation()}>
        <div className="usp-askai-head">
          <div className="usp-askai-title-wrap">
            <span className="usp-askai-ic">
              <Icons.Interactive size={18} />
            </span>
            <div>
              <h2>اسأل الذكاء الاصطناعي (Ask AI)</h2>
              <p>
                {subject.name_ar} · {subject.professor_name}
                {subject.track === "practical" ? " · عملي" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <Icons.Cross size={16} />
          </button>
        </div>

        <div className="usp-askai-body">
          {/* التوضيح الإرشادي للطالب */}
          <div className="usp-askai-guide">
            <Icons.Tip size={15} />
            <div>
              <strong>طريقة الاستخدام:</strong> انسخ البرومبت أدناه ثم الصقه في{" "}
              <b>ChatGPT</b> أو <b>Gemini</b> أو <b>Claude</b> ليبدأ الشرح بناءً على منهج مادتك.
            </div>
          </div>

          {/* مبدّل النطاق (الشريحة فقط مقابل المحاضرة كاملة) */}
          {canSwitchScope && (
            <div className="usp-askai-scope-row">
              <span className="usp-askai-lbl">نطاق المحتوى المرفق:</span>
              <div className="usp-askai-scope-seg" role="group" aria-label="نطاق البرومبت">
                <button
                  type="button"
                  className={scope === "single" ? "active" : ""}
                  onClick={() => setScope("single")}
                >
                  {isBook ? "هذه الصفحة فقط" : "هذه الشريحة فقط"} (<bdi dir="ltr">{context.slide.ref}</bdi>)
                </button>
                <button
                  type="button"
                  className={scope === "lecture" ? "active" : ""}
                  onClick={() => setScope("lecture")}
                >
                  {isBook ? "الفصل كاملاً" : "المحاضرة كاملة"} (<bdi className="usp-num">{context.lectureSlides?.length || 0}</bdi>)
                </button>
              </div>
            </div>
          )}

          {/* قوالب الأهداف السريعة + سؤال اختياري */}
          <div className="usp-askai-goals">
            {ASK_AI_GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`fchip ${goalId === g.id && !customQuestion.trim() ? "on" : ""}`}
                onClick={() => {
                  setGoalId(g.id);
                  setCustomQuestion("");
                }}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="usp-askai-input-wrap">
            <input
              type="text"
              className="usp-askai-input"
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="اكتب سؤالك المحدد هنا (اختياري — وإلا سيُستخدم القالب المختار أعلاه)..."
              aria-label="سؤالك المحدد للذكاء الاصطناعي"
            />
            {context.kind !== "question" && (
              <label className="usp-askai-check">
                <input
                  type="checkbox"
                  checked={includeNotes}
                  onChange={(e) => setIncludeNotes(e.target.checked)}
                />
                <span>تضمين شرح المنصة</span>
              </label>
            )}
          </div>

          {/* معاينة البرومبت: بداية البرومبت ظاهرة + محتوى السلايد مطوي افتراضياً */}
          <div className="usp-askai-preview">
            <div className="usp-askai-preview-head">
              <span>بداية البرومبت (System Prompt ومعلومات المادة)</span>
              <span className="usp-askai-count-badge usp-num">إجمالي {built.fullPrompt.length} حرف</span>
            </div>

            <pre className="usp-askai-system-box">{built.systemHeader}</pre>

            <div className={`usp-askai-fold ${contentExpanded ? "is-open" : ""}`}>
              <button
                type="button"
                className="usp-askai-fold-toggle"
                onClick={() => setContentExpanded((v) => !v)}
                aria-expanded={contentExpanded}
              >
                <span className="usp-askai-fold-main">
                  <Icons.Summary size={14} />
                  <span className="usp-askai-fold-title">{built.contentLabel}</span>
                  <bdi dir="ltr" className="usp-askai-tag-pill usp-num">{built.contentTag}</bdi>
                </span>
                <span className="usp-askai-fold-meta">
                  <small className="usp-num">{built.contentCharCount} حرف · يُنسخ تلقائياً</small>
                  <span className="usp-askai-fold-right">
                    <span>{contentExpanded ? "طي" : "معاينة المحتوى"}</span>
                    {contentExpanded ? <Icons.ChevronUp size={14} /> : <Icons.ChevronDown size={14} />}
                  </span>
                </span>
              </button>

              {contentExpanded && (
                <pre className="usp-askai-content-box">{built.embeddedContent}</pre>
              )}
            </div>
          </div>
        </div>

        {/* أزرار النسخ والفتح السريع المثبتة أسفل النافذة */}
        <div className="usp-askai-footer">
          <button
            type="button"
            className="btn btn-primary usp-askai-copy-btn"
            onClick={() => copyText(built.fullPrompt)}
          >
            {copied ? <Icons.Check size={16} /> : <Icons.Copy size={16} />}
            <span>{copied ? "تم النسخ — الصقه في ChatGPT أو Gemini" : "نسخ البرومبت كاملاً"}</span>
          </button>

          <div className="usp-askai-launchers">
            <a
              href="https://chatgpt.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm usp-askai-launcher-btn"
              title="فتح ChatGPT في تبويب جديد"
            >
              <span>ChatGPT</span>
              <Icons.ExternalLink size={12} />
            </a>
            <a
              href="https://gemini.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm usp-askai-launcher-btn"
              title="فتح Gemini في تبويب جديد"
            >
              <span>Gemini</span>
              <Icons.ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
