// ==============================================================================
// المنصة التعليمية الموحدة — شريط توثيق المصدر الأصلي وروابطه (Source Provenance)
// Reuses existing .model-origin* styles · Zero Emojis · Safe https?:// URLs only
// ==============================================================================

import React from "react";
import { Icons } from "../icons/SvgIcons";
import type { Lecture, SourceRef, SubjectMeta } from "../../types";

interface LectureSourceBarProps {
  subjectMeta?: SubjectMeta | null;
  lecture?: Lecture | null;
  lectures?: Lecture[];
  /** "lecture" shows the single active lecture file + supporting refs; "subject" shows topic + all lectures. */
  mode: "lecture" | "subject";
  /** Optional count of curated whiteboard photos for this lecture/subject to show a 1-click gallery button. */
  boardsCount?: number;
  onOpenBoards?: (lectureId?: string) => void;
}

function isSafeExternalUrl(url?: string): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

function refKindPrefix(kind?: SourceRef["kind"]): string {
  switch (kind) {
    case "official":
      return "ملف رسمي";
    case "board":
      return "سبورة";
    case "summary":
      return "ملخص";
    case "post":
      return "منشور";
    case "reference":
      return "مرجع";
    default:
      return "";
  }
}

export const LectureSourceBar: React.FC<LectureSourceBarProps> = ({
  subjectMeta,
  lecture,
  lectures = [],
  mode,
  boardsCount = 0,
  onOpenBoards
}) => {
  if (mode === "lecture" && lecture) {
    const hasFile = Boolean(lecture.source_file);
    const hasUrl = isSafeExternalUrl(lecture.source_url);
    const extraRefs = (lecture.source_refs || []).filter((r) => Boolean(r.label));
    if (!hasFile && !hasUrl && !lecture.source_caption && extraRefs.length === 0 && !(boardsCount > 0 && onOpenBoards)) {
      return null;
    }

    return (
      <div className="model-origin lecture-source-bar" aria-label={`المصدر الأصلي للمحاضرة ${lecture.id}`}>
        <div className="model-origin-desc">
          <span className="model-origin-tag">
            <Icons.Definitions size={13} />
            <span>المصدر الأصلي ({lecture.id})</span>
          </span>
          {hasFile && (
            <code className="m-ltr" dir="ltr" style={{ fontWeight: 700, fontSize: "0.84rem" }}>
              {lecture.source_file}
            </code>
          )}
          {lecture.source_caption && <span>{lecture.source_caption}</span>}
        </div>

        <div className="model-origin-links">
          {boardsCount > 0 && onOpenBoards && (
            <button
              type="button"
              className="model-origin-link"
              onClick={() => onOpenBoards(lecture.id)}
              style={{
                background: "var(--acc-g)",
                borderColor: "var(--acc)",
                color: "var(--acc)",
                fontWeight: 700,
                cursor: "pointer"
              }}
              title={`عرض صور السبورة الموثقة للمحاضرة ${lecture.id}`}
            >
              <Icons.BoardImage size={12} />
              <span>صور السبورة ({boardsCount})</span>
            </button>
          )}
          {hasUrl && (
            <a
              href={lecture.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="model-origin-link"
              title={lecture.source_file ? `فتح ${lecture.source_file} في المصدر الأصلي` : "فتح الرسالة الأصلية"}
            >
              <Icons.Jump size={12} />
              <span>فتح الملف الأصلي</span>
            </a>
          )}
          {extraRefs.map((r, idx) => {
            const prefix = refKindPrefix(r.kind);
            const titleText = r.note || (prefix ? `${prefix}: ${r.label}` : r.label);
            return isSafeExternalUrl(r.url) ? (
              <a
                key={`${r.label}-${idx}`}
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                className="model-origin-link"
                title={titleText}
              >
                <Icons.Jump size={11} />
                <span>{r.label}</span>
              </a>
            ) : (
              <span
                key={`${r.label}-${idx}`}
                className="model-origin-tag"
                style={{ background: "var(--sf)", color: "var(--ink-m)" }}
                title={titleText}
              >
                {r.label}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  const hasChannel = Boolean(subjectMeta?.source_channel_label || isSafeExternalUrl(subjectMeta?.source_channel_url));
  const hasExam = Boolean(subjectMeta?.source_exam_note || isSafeExternalUrl(subjectMeta?.source_exam_url));
  const lectureSources = lectures.filter((l) => Boolean(l.source_file) || isSafeExternalUrl(l.source_url));
  const externalTools = (subjectMeta?.external_tools || []).filter(
    (t) => Boolean(t.label) && isSafeExternalUrl(t.url)
  );

  if (!hasChannel && !hasExam && lectureSources.length === 0 && externalTools.length === 0 && !(boardsCount > 0 && onOpenBoards)) {
    return null;
  }

  return (
    <div className="model-origin lecture-source-bar" aria-label="المصادر الأصلية الرسمية للمقرر">
      <div className="model-origin-desc">
        <span className="model-origin-tag">
          <Icons.Definitions size={13} />
          <span>المصادر الرسمية</span>
        </span>
        {subjectMeta?.source_channel_label && <span>{subjectMeta.source_channel_label}</span>}
        {subjectMeta?.source_exam_note && <span>{subjectMeta.source_exam_note}</span>}
      </div>

      <div className="model-origin-links">
        {boardsCount > 0 && onOpenBoards && (
          <button
            type="button"
            className="model-origin-link"
            onClick={() => onOpenBoards("all")}
            style={{
              background: "var(--acc-g)",
              borderColor: "var(--acc)",
              color: "var(--acc)",
              fontWeight: 700,
              cursor: "pointer"
            }}
            title="فتح صفحة معرض صور السبورة الموثقة مع التفريغ وفلتر الوضوح"
          >
            <Icons.BoardImage size={12} />
            <span>صور السبورة ({boardsCount})</span>
          </button>
        )}
        {externalTools.map((tool, idx) => (
          <a
            key={`${tool.url}-${idx}`}
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            className="model-origin-link"
            style={{
              background: "var(--acc-g)",
              borderColor: "var(--acc)",
              color: "var(--acc)",
              fontWeight: 700
            }}
            title={tool.credit || tool.description || tool.label}
          >
            <Icons.Interactive size={12} />
            <span>{tool.label}</span>
          </a>
        ))}
        {isSafeExternalUrl(subjectMeta?.source_channel_url) && (
          <a
            href={subjectMeta.source_channel_url}
            target="_blank"
            rel="noopener noreferrer"
            className="model-origin-link"
          >
            <Icons.Jump size={12} />
            <span>توبك المادة</span>
          </a>
        )}
        {isSafeExternalUrl(subjectMeta?.source_exam_url) && (
          <a
            href={subjectMeta.source_exam_url}
            target="_blank"
            rel="noopener noreferrer"
            className="model-origin-link"
          >
            <Icons.Jump size={12} />
            <span>إشعار الاختبار</span>
          </a>
        )}
        {lectureSources.map((lec) =>
          isSafeExternalUrl(lec.source_url) ? (
            <a
              key={lec.id}
              href={lec.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="model-origin-link"
              title={lec.source_caption || lec.source_file || lec.title_ar}
            >
              <Icons.Jump size={11} />
              <span dir="ltr">
                {lec.id}: {lec.source_file || lec.title_en}
              </span>
            </a>
          ) : (
            <span
              key={lec.id}
              className="model-origin-tag"
              style={{ background: "var(--sf)", color: "var(--ink-m)" }}
              dir="ltr"
            >
              {lec.id}: {lec.source_file || lec.title_en}
            </span>
          )
        )}
      </div>
    </div>
  );
};
