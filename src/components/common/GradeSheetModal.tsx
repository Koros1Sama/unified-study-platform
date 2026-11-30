// ==============================================================================
// المنصة التعليمية الموحدة — نافذة كشف الدرجات الكامل وإضافة مواد الدرجات المخصصة
// Full Grade Sheet Table Modal · Term 2 / Term 1 / Cumulative · Zero Emojis
// ==============================================================================

import React, { useState, useEffect } from "react";
import { Icons } from "../icons/SvgIcons";
import {
  buildGradesReportText,
  computeGpaSummary,
  getNeededFinalHint,
  getScoreStanding,
  isGradeComplete,
  isGradePending,
  normalizeNumericInput,
  type CustomGradeCourse,
  type GpaScope,
  type GradeCourseItem,
  type GradeEntry
} from "../../lib/gradesStore";

export interface GradeSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  scope: GpaScope;
  onChangeScope: (scope: GpaScope) => void;
  courses: GradeCourseItem[];
  grades: Record<string, GradeEntry>;
  onUpdateGrade: (courseId: string, entry: GradeEntry | null) => void;
  onAddCustomCourse: (course: Omit<CustomGradeCourse, "id">) => void;
  onRemoveCustomCourse: (courseId: string) => void;
  onCopySuccess?: (msg: string) => void;
}

export const GradeSheetModal: React.FC<GradeSheetModalProps> = ({
  isOpen,
  onClose,
  scope,
  onChangeScope,
  courses,
  grades,
  onUpdateGrade,
  onAddCustomCourse,
  onRemoveCustomCourse,
  onCopySuccess
}) => {
  const [copied, setCopied] = useState(false);
  const [addingCourse, setAddingCourse] = useState(false);
  const [newNameAr, setNewNameAr] = useState("");
  const [newTerm, setNewTerm] = useState<1 | 2>(2);
  const [newIsLab, setNewIsLab] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const scopedCourses = courses.filter((c) =>
    scope === "all" ? true : scope === "term2" ? c.term === 2 : c.term === 1
  );
  const summary = computeGpaSummary(courses, grades, scope);

  const handleSubChange = (courseId: string, field: "work" | "final", rawVal: string) => {
    const prev = grades[courseId] || { work: null, final: null, total: null, isDirect: false };
    const parsed =
      rawVal.trim() === "" ? null : Math.max(0, Math.min(100, parseFloat(rawVal) || 0));
    const w = field === "work" ? parsed : prev.work;
    const f = field === "final" ? parsed : prev.final;

    if (w === null && f === null) {
      onUpdateGrade(courseId, null);
      return;
    }

    const total =
      w !== null && f !== null
        ? Math.min(100, Math.round((w + f) * 10) / 10)
        : w !== null
          ? w
          : f;

    onUpdateGrade(courseId, {
      work: w,
      final: f,
      total,
      isDirect: false,
      updatedAt: new Date().toISOString()
    });
  };

  const handleDirectTotalChange = (courseId: string, rawVal: string) => {
    if (rawVal.trim() === "") {
      onUpdateGrade(courseId, null);
      return;
    }
    const tot = Math.max(0, Math.min(100, parseFloat(rawVal) || 0));
    const prev = grades[courseId];
    onUpdateGrade(courseId, {
      work: prev?.work ?? null,
      final: prev?.final ?? null,
      total: Math.round(tot * 10) / 10,
      isDirect: true,
      updatedAt: new Date().toISOString()
    });
  };

  const handleCopy = async () => {
    const text = buildGradesReportText(courses, grades, scope);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopySuccess?.("تم نسخ كشف الدرجات المنسّق إلى الحافظة.");
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      onCopySuccess?.("تعذر النسخ التلقائي — تأكد من صلاحية الحافظة.");
    }
  };

  const handleAddCourseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newNameAr.trim();
    if (!clean) return;
    onAddCustomCourse({
      name_ar: clean,
      name_en: "",
      term: newTerm,
      isLab: newIsLab
    });
    setNewNameAr("");
    setNewIsLab(false);
    setAddingCourse(false);
  };

  return (
    <div
      className="usp-gs-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="كشف الدرجات الكامل"
      onClick={onClose}
    >
      <div className="usp-gs-card" onClick={(e) => e.stopPropagation()}>
        <div className="usp-gs-head">
          <div className="usp-gs-title">
            <Icons.Summary size={18} />
            <h3>كشف درجات المستوى الثالث (CS3)</h3>
          </div>
          <div className="usp-gs-head-actions">
            <div className="usp-gpa-scope-pills" role="tablist" aria-label="نطاق الكشف">
              {(
                [
                  { id: "term2", label: "الترم الثاني" },
                  { id: "term1", label: "أرشيف ت1" },
                  { id: "all", label: "التراكمي" }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={scope === opt.id}
                  className={`usp-gpa-scope-btn ${scope === opt.id ? "active" : ""}`}
                  onClick={() => onChangeScope(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={onClose}
              aria-label="إغلاق كشف الدرجات"
            >
              <Icons.Cross size={16} />
            </button>
          </div>
        </div>

        <div className="usp-gs-body">
          {/* إضافة مادة مخصصة للدرجات (مفيد لمواد الترم الثاني التي لم تُبنَ شرائحها بعد) */}
          <div className="usp-gs-add-bar">
            {!addingCourse ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setNewTerm(scope === "term1" ? 1 : 2);
                  setAddingCourse(true);
                }}
              >
                <Icons.Plus size={14} />
                <span>إضافة مادة أخرى للرصد (للترم الثاني أو الأول)</span>
              </button>
            ) : (
              <form className="usp-gs-add-form" onSubmit={handleAddCourseSubmit}>
                <input
                  type="text"
                  value={newNameAr}
                  onChange={(e) => setNewNameAr(e.target.value)}
                  placeholder="اسم المادة (مثال: قواعد البيانات 2)"
                  maxLength={50}
                  autoFocus
                  required
                />
                <select
                  value={newTerm}
                  onChange={(e) => setNewTerm(Number(e.target.value) === 1 ? 1 : 2)}
                  aria-label="الفصل الدراسي"
                >
                  <option value={2}>الترم الثاني</option>
                  <option value={1}>الترم الأول</option>
                </select>
                <label className="usp-gs-lab-check">
                  <input
                    type="checkbox"
                    checked={newIsLab}
                    onChange={(e) => setNewIsLab(e.target.checked)}
                  />
                  <span>معمل</span>
                </label>
                <button type="submit" className="btn btn-sm btn-primary">
                  إضافة
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAddingCourse(false)}
                >
                  إلغاء
                </button>
              </form>
            )}
          </div>

          <div className="usp-gs-table-wrap">
            <table className="usp-gs-table">
              <thead>
                <tr>
                  <th>المادة</th>
                  <th>أعمال الفصل</th>
                  <th>النهائي</th>
                  <th>المجموع / 100</th>
                  <th>التقدير</th>
                </tr>
              </thead>
              <tbody>
                {scopedCourses.map((c) => {
                  const g = grades[c.id];
                  const pending = isGradePending(g);
                  const complete = isGradeComplete(g);
                  const scoreForBadge = complete ? g?.total : g?.work ?? g?.total;
                  const det = getScoreStanding(scoreForBadge, pending);
                  const neededHint = pending ? getNeededFinalHint(g?.work ?? null) : null;

                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="usp-gs-course-cell">
                          <div className="usp-gs-course-name">
                            <strong>{c.name_ar}</strong>
                            <span className="usp-gs-term-chip">ت{c.term}</span>
                            {c.isLab && <span className="usp-gs-term-chip is-lab">عملي</span>}
                            {c.isCustom && (
                              <button
                                type="button"
                                className="usp-gs-del-custom"
                                title="حذف هذه المادة المخصصة"
                                aria-label={`حذف ${c.name_ar}`}
                                onClick={() => onRemoveCustomCourse(c.id)}
                              >
                                <Icons.Trash size={12} />
                              </button>
                            )}
                          </div>
                          {c.name_en && <span className="usp-gs-course-en">{c.name_en}</span>}
                          {neededHint && <span className="usp-gs-need-hint">{neededHint}</span>}
                        </div>
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          lang="en"
                          dir="ltr"
                          className="usp-gs-input"
                          placeholder="--"
                          value={g?.work !== null && g?.work !== undefined ? String(g.work) : ""}
                          onChange={(e) => handleSubChange(c.id, "work", normalizeNumericInput(e.target.value))}
                          aria-label={`أعمال فصل ${c.name_ar}`}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          lang="en"
                          dir="ltr"
                          className="usp-gs-input"
                          placeholder="--"
                          value={g?.final !== null && g?.final !== undefined ? String(g.final) : ""}
                          onChange={(e) => handleSubChange(c.id, "final", normalizeNumericInput(e.target.value))}
                          aria-label={`نهائي ${c.name_ar}`}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          lang="en"
                          dir="ltr"
                          className="usp-gs-input is-total"
                          placeholder={pending ? "معلقة" : "--"}
                          value={complete && g?.total !== null ? String(g.total) : ""}
                          onChange={(e) => handleDirectTotalChange(c.id, normalizeNumericInput(e.target.value))}
                          aria-label={`المجموع الكلي ${c.name_ar}`}
                        />
                      </td>
                      <td>
                        <span className={`usp-gpa-tag ${det.tier ? `tier-${det.tier}` : ""}`}>
                          {det.tag}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="usp-gs-summary">
            <div className="usp-gs-sum-item">
              <span className="lbl">المعدل</span>
              <strong dir="ltr">
                {summary.avgPercent !== null ? `${summary.avgPercent}%` : "--"}
              </strong>
              {summary.avgGpa4 !== null && (
                <small dir="ltr">{summary.avgGpa4.toFixed(2)} / 4.0</small>
              )}
            </div>
            <div className="usp-gs-sum-item">
              <span className="lbl">المجموع الكلي</span>
              <strong dir="ltr">{summary.sumTotal}</strong>
              <small>من {summary.academicTotalCount * 100}</small>
            </div>
            <div className="usp-gs-sum-item">
              <span className="lbl">المواد المرصودة</span>
              <strong dir="ltr">
                {summary.completedCount} / {summary.academicTotalCount}
              </strong>
              {summary.pendingCount > 0 && <small>{summary.pendingCount} معلقة</small>}
            </div>
            <div className="usp-gs-sum-item">
              <span className="lbl">التقدير العام</span>
              <strong>{summary.standing.tag}</strong>
            </div>
          </div>
        </div>

        <div className="usp-gs-foot">
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Icons.Check size={14} /> : <Icons.Copy size={14} />}
            <span>{copied ? "تم النسخ بنجاح" : "نسخ الكشف كنص"}</span>
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>
            تم
          </button>
        </div>
      </div>
    </div>
  );
};
