// ==============================================================================
// المنصة التعليمية الموحدة — معرض صور السبورة الموثقة (Boards Gallery View)
// Reusable for any subject with bundle.boards · Whiteboard Clarity Filters
// Pinch/Double-Tap/Wheel Zoom Lightbox · Full Transcriptions · Typo Alerts
// Zero Emojis Standard · 100% Logical RTL · Western Latin Digits (0-9)
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { PipHeadlineStage } from "../common/PipHeadlineStage";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import type { BoardGalleryData, BoardPhotoItem, Lecture } from "../../types";
import "../../styles/boards.css";

type ClarityFilter = "original" | "enhance" | "ink";

const CLARITY_KEY = "unified_board_clarity";

const CLARITY_OPTIONS: Array<{ id: ClarityFilter; label: string; title: string }> = [
  { id: "original", label: "أصلي", title: "الصورة الأصلية بدون تعديل" },
  { id: "enhance", label: "تعزيز الخط", title: "رفع التباين لإبراز قلم السبورة الباهت" },
  { id: "ink", label: "حبر حاد", title: "تحويل عالي التباين أبيض وأسود لقراءة المعادلات" }
];

function isSafeExternalUrl(url?: string): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

const MATH_RUN_RE =
  /([A-Za-zΣΘΩ\[\(][A-Za-z0-9ΣΘΩ_+\-*/=<>^.,:;\[\](){}$&!#\\'" ]*[A-Za-z0-9\]\)$!])|([0-9]+\s*[-+*/^=<>]+\s*[0-9A-Za-z()]+)/g;

function renderBidiText(text: string): React.ReactNode {
  if (!text) return text;
  const parts: React.ReactNode[] = [];
  let last = 0;
  MATH_RUN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MATH_RUN_RE.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trimEnd();
    const trailingSpaces = raw.slice(trimmed.length);
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }
    if (trimmed.length >= 2) {
      parts.push(
        <bdi key={m.index} dir="ltr" className="bg-math-run">
          {trimmed}
        </bdi>
      );
      if (trailingSpaces) parts.push(trailingSpaces);
    } else {
      parts.push(raw);
    }
    last = m.index + raw.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

interface BoardsGalleryViewProps {
  data?: BoardGalleryData | null;
  subjectName: string;
  lectures?: Lecture[];
  activeLectureId?: string;
  onSelectLecture?: (id: string) => void;
  onJumpToSlide?: (slideRef: string) => void;
}

export const BoardsGalleryView: React.FC<BoardsGalleryViewProps> = ({
  data,
  subjectName,
  lectures = [],
  activeLectureId = "all",
  onSelectLecture,
  onJumpToSlide
}) => {
  const [internalLec, setInternalLec] = useState<string>(activeLectureId || "all");
  const selectedLec = onSelectLecture ? activeLectureId : internalLec;
  const setSelectedLec = useCallback(
    (id: string) => {
      if (onSelectLecture) onSelectLecture(id);
      else setInternalLec(id);
    },
    [onSelectLecture]
  );

  const [clarity, setClarity] = useState<ClarityFilter>(() => {
    try {
      const saved = localStorage.getItem(CLARITY_KEY) as ClarityFilter | null;
      if (saved === "original" || saved === "enhance" || saved === "ink") return saved;
    } catch (_) {}
    return "enhance";
  });

  const handleSetClarity = useCallback((next: ClarityFilter) => {
    setClarity(next);
    try {
      localStorage.setItem(CLARITY_KEY, next);
    } catch (_) {}
  }, []);

  const photos = useMemo<BoardPhotoItem[]>(() => {
    return [...(data?.photos || [])].sort((a, b) => a.order - b.order);
  }, [data]);

  const lectureMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lec of lectures) map.set(lec.id, lec.title_ar);
    return map;
  }, [lectures]);

  const availableLectures = useMemo(() => {
    const set = new Set<string>();
    for (const p of photos) set.add(p.lecture_id);
    return Array.from(set).sort((a, b) => {
      const na = Number(a.replace(/\D+/g, "")) || 999;
      const nb = Number(b.replace(/\D+/g, "")) || 999;
      return na - nb;
    });
  }, [photos]);

  const effectiveLec = useMemo(() => {
    if (!selectedLec || selectedLec === "all") return "all";
    return availableLectures.includes(selectedLec) ? selectedLec : "all";
  }, [availableLectures, selectedLec]);

  const filteredPhotos = useMemo(() => {
    if (effectiveLec === "all") return photos;
    return photos.filter((p) => p.lecture_id === effectiveLec);
  }, [photos, effectiveLec]);

  const typoCount = useMemo(
    () => photos.filter((p) => Boolean(p.board_typo)).length,
    [photos]
  );

  // Lightbox state
  const [lbIndex, setLbIndex] = useState<number | null>(null);
  const [showDrawer, setShowDrawer] = useState(true);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isPinching, setIsPinching] = useState(false);

  const dragStart = useRef({ x: 0, y: 0 });
  const panStart = useRef({ x: 0, y: 0 });
  const pinchDist = useRef(0);
  const pinchScale = useRef(1);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const wasPinching = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const activePhoto = lbIndex !== null ? filteredPhotos[lbIndex] || null : null;

  const resetTransform = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const openLightbox = useCallback(
    (idx: number) => {
      setLbIndex(idx);
      resetTransform();
    },
    [resetTransform]
  );

  const closeLightbox = useCallback(() => {
    setLbIndex(null);
    resetTransform();
  }, [resetTransform]);

  const navigateLb = useCallback(
    (delta: number) => {
      setLbIndex((prev) => {
        if (prev === null || filteredPhotos.length === 0) return prev;
        const next = prev + delta;
        if (next < 0 || next >= filteredPhotos.length) return prev;
        resetTransform();
        return next;
      });
    },
    [filteredPhotos.length, resetTransform]
  );

  // Keyboard & body scroll lock when lightbox open
  useEffect(() => {
    if (lbIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") navigateLb(1);
      else if (e.key === "ArrowRight") navigateLb(-1);
      else if (e.key === "+" || e.key === "=") setScale((s) => Math.min(4, +(s + 0.35).toFixed(2)));
      else if (e.key === "-") setScale((s) => {
        const n = Math.max(1, +(s - 0.35).toFixed(2));
        if (n === 1) setPan({ x: 0, y: 0 });
        return n;
      });
      else if (e.key === "0") resetTransform();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [lbIndex, closeLightbox, navigateLb, resetTransform]);

  // Ctrl+Wheel zoom on desktop
  useEffect(() => {
    if (lbIndex === null) return;
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 0.84;
      setScale((prev) => {
        const next = Math.min(4, Math.max(1, +(prev * factor).toFixed(2)));
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [lbIndex]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      wasPinching.current = true;
      setIsPinching(true);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist.current = Math.hypot(dx, dy);
      pinchScale.current = scale;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (now - lastTap.current.t < 290 && Math.hypot(t.clientX - lastTap.current.x, t.clientY - lastTap.current.y) < 30) {
        if (scale > 1.1) resetTransform();
        else setScale(2.25);
        lastTap.current = { t: 0, x: 0, y: 0 };
        return;
      }
      lastTap.current = { t: now, x: t.clientX, y: t.clientY };
      if (scale > 1) {
        setIsDragging(true);
        dragStart.current = { x: t.clientX, y: t.clientY };
        panStart.current = { ...pan };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchDist.current > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = Math.min(4, Math.max(1, +(pinchScale.current * (dist / pinchDist.current)).toFixed(2)));
      setScale(next);
      if (next === 1) setPan({ x: 0, y: 0 });
      return;
    }
    if (e.touches.length === 1 && isDragging && scale > 1) {
      const dx = e.touches[0].clientX - dragStart.current.x;
      const dy = e.touches[0].clientY - dragStart.current.y;
      setPan({ x: panStart.current.x + dx, y: panStart.current.y + dy });
    }
  };

  const handleTouchEnd = () => {
    if (wasPinching.current) {
      wasPinching.current = false;
      setIsPinching(false);
    }
    setIsDragging(false);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scale <= 1) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    panStart.current = { ...pan };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || scale <= 1) return;
    setPan({ x: panStart.current.x + (e.clientX - dragStart.current.x), y: panStart.current.y + (e.clientY - dragStart.current.y) });
  };

  const handleMouseUp = () => setIsDragging(false);

  const filterClass =
    clarity === "enhance"
      ? "bg-filter-enhance"
      : clarity === "ink"
        ? "bg-filter-ink"
        : "bg-filter-original";

  return (
    <section id="boardsGalleryView" className="bg-view" dir="rtl" lang="ar">
      {/* Header */}
      <div className="headline bg-headline pip-has-free-stage">
        <PipHeadlineStage size={78} initialState="greet" />
        <div className="bg-head-row">
          <span className="bg-head-icon" aria-hidden="true">
            <Icons.BoardImage size={26} />
          </span>
          <div className="bg-head-copy">
            <h1 className="bg-title">{data?.title_ar || "صور السبورة الموثقة"}</h1>
            <p className="bg-sub">
              {data?.sub_ar ||
                `لقطات السبورة الرسمية لمقرر ${subjectName} مع تفريغ مكتوب للمعادلات والتتبعات وتصحيح أخطاء السبورة.`}
            </p>
          </div>
        </div>

        <div className="bg-summary-bar">
          <span className="pv-stat-chip">
            <Icons.BoardImage size={13} />
            <span>{photos.length} صور سبورة</span>
          </span>
          <span className="pv-stat-chip">
            <Icons.Slides size={13} />
            <span>{availableLectures.length} محاضرات</span>
          </span>
          {typoCount > 0 && (
            <span className="pv-stat-chip" style={{ borderColor: "color-mix(in srgb, #f43f5e 45%, var(--ln))", color: "#fb7185" }}>
              <Icons.Warning size={13} />
              <span>{typoCount} تنبيه خطأ بالسبورة</span>
            </span>
          )}
        </div>
      </div>

      {/* Filter + Whiteboard Clarity Toolbar */}
      <div className="bg-toolbar">
        <div className="bg-filter-strip" role="group" aria-label="تصفية صور السبورة حسب المحاضرة">
          <button
            type="button"
            className={`fchip ${effectiveLec === "all" ? "on" : ""}`}
            onClick={() => setSelectedLec("all")}
          >
            الكل ({photos.length})
          </button>
          {availableLectures.map((lecId) => {
            const count = photos.filter((p) => p.lecture_id === lecId).length;
            const title = lectureMap.get(lecId);
            return (
              <button
                key={lecId}
                type="button"
                className={`fchip ${effectiveLec === lecId ? "on" : ""}`}
                onClick={() => setSelectedLec(lecId)}
                title={title || lecId}
              >
                <bdi dir="ltr">{lecId}</bdi> ({count})
              </button>
            );
          })}
        </div>

        <div className="bg-clarity-bar" role="group" aria-label="فلتر وضوح السبورة">
          <span className="bg-clarity-label">
            <Icons.Contrast size={13} />
            <span>وضوح السبورة:</span>
          </span>
          {CLARITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`bg-clarity-btn ${clarity === opt.id ? "active" : ""}`}
              onClick={() => handleSetClarity(opt.id)}
              title={opt.title}
              aria-pressed={clarity === opt.id}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Photo Grid */}
      {filteredPhotos.length === 0 ? (
        <div className="pending-box">
          <div className="pb-ic">
            <Icons.BoardImage size={34} />
          </div>
          <div className="pb-t">لا توجد صور سبورة مضافة لهذه المادة بعد</div>
        </div>
      ) : (
        <div className="bg-grid">
          {filteredPhotos.map((photo, idx) => (
            <article key={photo.id} className="bg-card">
              <button
                type="button"
                className="bg-img-btn"
                onClick={() => openLightbox(idx)}
                aria-label={`تكبير صورة السبورة: ${photo.title_ar}`}
              >
                <img
                  src={resolveLocalAssetUrl(photo.image_url)}
                  alt={photo.title_ar}
                  className={filterClass}
                  loading="lazy"
                  decoding="async"
                />
                <div className="bg-img-overlay">
                  <span className="bg-img-badge">
                    <bdi dir="ltr">
                      {photo.lecture_id} · #{photo.msg_id}
                    </bdi>
                  </span>
                  {photo.date && (
                    <span className="bg-img-badge">
                      <bdi dir="ltr">{photo.date}</bdi>
                    </span>
                  )}
                </div>
                <span className="bg-zoom-chip">
                  <Icons.ZoomIn size={13} />
                  <span>تكبير وفحص</span>
                </span>
              </button>

              <div className="bg-card-body">
                <h2 className="bg-card-title">{renderBidiText(photo.title_ar)}</h2>
                <p className="bg-card-cap">{renderBidiText(photo.caption_ar)}</p>

                {photo.board_typo && (
                  <div className="bg-alert-box is-typo">
                    <span className="bg-alert-head">
                      <Icons.Warning size={13} />
                      <span>تصحيح خطأ ظهر على السبورة</span>
                    </span>
                    <div>
                      <strong>المكتوب:</strong>{" "}
                      <span className="bg-typo-val">{renderBidiText(photo.board_typo.written)}</span>
                    </div>
                    <div>
                      <strong>الصحيح:</strong>{" "}
                      <span className="bg-typo-val">{renderBidiText(photo.board_typo.correction)}</span>
                    </div>
                  </div>
                )}

                {photo.quality_note && (
                  <div className="bg-alert-box is-note">
                    <span className="bg-alert-head">
                      <Icons.Alert size={13} />
                      <span>ملاحظة تصوير</span>
                    </span>
                    <span>{renderBidiText(photo.quality_note)}</span>
                  </div>
                )}

                {photo.transcription_text && (
                  <details className="bg-trans-details">
                    <summary>
                      <span>عرض التفريغ المكتوب للمسألة والخطوات</span>
                      <Icons.ChevronDown size={14} />
                    </summary>
                    <pre className="bg-trans-pre">{photo.transcription_text}</pre>
                  </details>
                )}

                <div className="bg-card-foot">
                  <div className="bg-refs">
                    {(photo.related_refs || []).map((ref) =>
                      onJumpToSlide ? (
                        <button
                          key={ref}
                          type="button"
                          className="ref-chip"
                          onClick={() => onJumpToSlide(ref)}
                          title={`الانتقال إلى الشريحة ${ref}`}
                        >
                          <bdi dir="ltr">{ref}</bdi>
                        </button>
                      ) : (
                        <span key={ref} className="ref-chip">
                          <bdi dir="ltr">{ref}</bdi>
                        </span>
                      )
                    )}
                  </div>

                  {isSafeExternalUrl(photo.source_url) && (
                    <a
                      href={photo.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-action-link"
                      title="فتح الصورة الأصلية في تيليجرام"
                    >
                      <Icons.ExternalLink size={12} />
                      <span>المصدر</span>
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Zoomable Lightbox Modal */}
      {activePhoto && lbIndex !== null && (
        <div
          className="bg-lb-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`عارض صورة السبورة: ${activePhoto.title_ar}`}
        >
          <div className="bg-lb-top">
            <div className="bg-lb-title">
              <strong>{renderBidiText(activePhoto.title_ar)}</strong>
              <small dir="ltr">
                {lbIndex + 1} / {filteredPhotos.length} · {activePhoto.lecture_id} · #{activePhoto.msg_id}
              </small>
            </div>

            <div className="bg-lb-controls">
              {CLARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`bg-lb-btn ${clarity === opt.id ? "active" : ""}`}
                  onClick={() => handleSetClarity(opt.id)}
                  title={opt.title}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                className="bg-lb-btn"
                onClick={() =>
                  setScale((s) => {
                    const n = Math.max(1, +(s - 0.4).toFixed(2));
                    if (n === 1) setPan({ x: 0, y: 0 });
                    return n;
                  })
                }
                title="تصغير (-)"
                aria-label="تصغير"
              >
                <Icons.ZoomOut size={15} />
              </button>
              <button
                type="button"
                className="bg-lb-btn"
                onClick={resetTransform}
                title="إعادة الضبط (0)"
              >
                <bdi dir="ltr">{Math.round(scale * 100)}%</bdi>
              </button>
              <button
                type="button"
                className="bg-lb-btn"
                onClick={() => setScale((s) => Math.min(4, +(s + 0.4).toFixed(2)))}
                title="تكبير (+)"
                aria-label="تكبير"
              >
                <Icons.ZoomIn size={15} />
              </button>
              <button
                type="button"
                className={`bg-lb-btn ${showDrawer ? "active" : ""}`}
                onClick={() => setShowDrawer((v) => !v)}
                title="إظهار أو إخفاء التفريغ النصي"
              >
                <span>التفريغ</span>
              </button>
              <button
                type="button"
                className="bg-lb-btn"
                onClick={closeLightbox}
                title="إغلاق (Esc)"
                aria-label="إغلاق"
              >
                <Icons.Cross size={16} />
              </button>
            </div>
          </div>

          <div className={`bg-lb-body ${showDrawer ? "" : "no-drawer"}`}>
            <div
              ref={stageRef}
              className="bg-lb-stage"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onDoubleClick={() => (scale > 1.1 ? resetTransform() : setScale(2.25))}
            >
              <button
                type="button"
                className="bg-lb-nav is-prev"
                disabled={lbIndex <= 0}
                onClick={() => navigateLb(-1)}
                aria-label="الصورة السابقة"
              >
                <Icons.ChevronRight size={20} />
              </button>

              <img
                src={resolveLocalAssetUrl(activePhoto.image_url)}
                alt={activePhoto.title_ar}
                className={filterClass}
                draggable={false}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
                  transition: isDragging || isPinching ? "none" : "transform 0.16s ease",
                  cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in"
                }}
              />

              <button
                type="button"
                className="bg-lb-nav is-next"
                disabled={lbIndex >= filteredPhotos.length - 1}
                onClick={() => navigateLb(1)}
                aria-label="الصورة التالية"
              >
                <Icons.ChevronLeft size={20} />
              </button>
            </div>

            {showDrawer && (
              <aside className="bg-lb-drawer">
                <p className="bg-card-cap">{renderBidiText(activePhoto.caption_ar)}</p>

                {activePhoto.board_typo && (
                  <div className="bg-alert-box is-typo">
                    <span className="bg-alert-head">
                      <Icons.Warning size={13} />
                      <span>تصحيح خطأ السبورة</span>
                    </span>
                    <div>
                      <strong>المكتوب:</strong>{" "}
                      <span className="bg-typo-val">{renderBidiText(activePhoto.board_typo.written)}</span>
                    </div>
                    <div>
                      <strong>الصحيح:</strong>{" "}
                      <span className="bg-typo-val">{renderBidiText(activePhoto.board_typo.correction)}</span>
                    </div>
                  </div>
                )}

                {activePhoto.quality_note && (
                  <div className="bg-alert-box is-note">
                    <span className="bg-alert-head">
                      <Icons.Alert size={13} />
                      <span>ملاحظة تصوير</span>
                    </span>
                    <span>{renderBidiText(activePhoto.quality_note)}</span>
                  </div>
                )}

                {activePhoto.transcription_text && (
                  <div>
                    <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#94a3b8", marginBottom: 6 }}>
                      التفريغ الدقيق للمكتوب على السبورة
                    </div>
                    <pre className="bg-trans-pre">{activePhoto.transcription_text}</pre>
                  </div>
                )}

                <div className="bg-refs">
                  {(activePhoto.related_refs || []).map((ref) =>
                    onJumpToSlide ? (
                      <button
                        key={ref}
                        type="button"
                        className="ref-chip"
                        onClick={() => {
                          closeLightbox();
                          onJumpToSlide(ref);
                        }}
                      >
                        <bdi dir="ltr">{ref}</bdi>
                      </button>
                    ) : null
                  )}
                </div>

                {isSafeExternalUrl(activePhoto.source_url) && (
                  <a
                    href={activePhoto.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-action-link"
                    style={{ alignSelf: "flex-start" }}
                  >
                    <Icons.ExternalLink size={12} />
                    <span>فتح المصدر الأصلي في تيليجرام</span>
                  </a>
                )}
              </aside>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
