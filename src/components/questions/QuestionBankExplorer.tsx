// ==============================================================================
// المنصة التعليمية الموحدة — مستكشف وباحث بنك الأسئلة المتقدم (Algo Explorer)
// High-Contrast Highlighter · 3 Search Scopes · Dual View Modes · Zero Emojis
// ==============================================================================

import React, { useEffect, useState, useMemo } from "react";
import { Icons } from "../icons/SvgIcons";
import { PipHeadlineStage } from "../common/PipHeadlineStage";
import { MidtermDiagram } from "./MidtermDiagram";
import { highlightSearchText, matchesNormalizedTerms } from "../../lib/textUtils";
import type { UnifiedQuestion } from "../../types";

export { highlightSearchText };

interface QuestionBankExplorerProps {
  questions: UnifiedQuestion[];
  onJumpToQuestion: (questionId: string) => void;
  arabicOnly?: boolean;
}

export const QuestionBankExplorer: React.FC<QuestionBankExplorerProps> = ({
  questions,
  onJumpToQuestion,
  arabicOnly = false
}) => {
  const [activeTab, setActiveTab] = useState<"explorer" | "rules">("explorer");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchScope, setSearchScope] = useState<"all" | "q" | "opts">("all");
  const [viewMode, setViewMode] = useState<"full" | "compact">("compact");
  const [selectedModel, setSelectedModel] = useState<string>("all");
  const [resultLimit, setResultLimit] = useState<number>(60);

  const modelOptions = useMemo(() => {
    return Array.from(new Set(questions.map((q) => q.model_id))).sort();
  }, [questions]);

  const filteredResults = useMemo(() => {
    if (!searchTerm.trim() && selectedModel === "all") {
      return questions;
    }

    return questions.filter((q) => {
      if (selectedModel !== "all" && q.model_id !== selectedModel) return false;
      if (!searchTerm.trim()) return true;

      const qText = `${q.question_en} ${q.question_ar || ""}`;
      const optsText = `${q.options_en.join(" ")} ${q.options_ar.join(" ")}`;

      if (searchScope === "q") {
        return matchesNormalizedTerms(qText, searchTerm);
      }
      if (searchScope === "opts") {
        return matchesNormalizedTerms(optsText, searchTerm);
      }
      return matchesNormalizedTerms(`${qText} ${optsText}`, searchTerm);
    });
  }, [questions, searchTerm, searchScope, selectedModel]);

  useEffect(() => {
    setResultLimit(60);
  }, [searchTerm, searchScope, selectedModel, viewMode]);

  const visibleResults = useMemo(
    () => filteredResults.slice(0, resultLimit),
    [filteredResults, resultLimit]
  );

  return (
    <div id="explorerView">
      {/* الترويسة الأكاديمية الأصيلة المطابقة للسلايدات والملخص (.headline) */}
      <div className="headline pip-has-free-stage">
        <PipHeadlineStage size={76} initialState="curious" reactToStudyEvents={true} />
        <div className="kicker">
          <span className="dot"></span>
          <span>مستكشف وباحث بنك الأسئلة المتقدم</span>
        </div>
        <h1>مستكشف بنك الأسئلة الأكاديمي</h1>
        <p className="sub">
          بحث فوري وتظليل دقيق عبر {questions.length} سؤالاً بنكياً مع استعراض النماذج والحلول النموذجية.
        </p>
      </div>

      {/* لوحة التحكم والبحث والتصفية */}
      <div className="card explorer-toolbar-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
          <div style={{ display: "inline-flex", flexWrap: "wrap", maxWidth: "100%", gap: "4px", background: "var(--sf2)", padding: "3px", borderRadius: "var(--r-pill)", border: "1px solid var(--ln)" }}>
            <button
              type="button"
              className={`btn btn-sm ${activeTab === "explorer" ? "btn-primary" : ""}`}
              style={{ borderRadius: "var(--r-pill)", border: "none" }}
              onClick={() => setActiveTab("explorer")}
            >
              مستكشف الأسئلة
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeTab === "rules" ? "btn-primary" : ""}`}
              style={{ borderRadius: "var(--r-pill)", border: "none" }}
              onClick={() => setActiveTab("rules")}
            >
              دليل وقواعد الخوارزمية
            </button>
          </div>
        </div>

        {activeTab === "explorer" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {/* حقل البحث ونطاقاته */}
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ flex: 1, position: "relative", minWidth: "min(100%, 220px)" }}>
                <input
                  type="text"
                  placeholder="ابحث بالإنجليزية أو العربية (كلمات مفتاحية، مفاهيم، خيارات)..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "9px 40px 9px 16px",
                    borderRadius: "var(--r-pill)",
                    border: "1px solid var(--ln)",
                    background: "var(--sf2)",
                    color: "var(--ink)",
                    fontSize: "0.9rem",
                    outline: "none",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
                    transition: "border-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease)"
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = "var(--acc)";
                    e.currentTarget.style.boxShadow = "0 0 0 3px color-mix(in srgb, var(--acc) 18%, transparent)";
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = "var(--ln)";
                    e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.12)";
                  }}
                />
                <span style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--acc)", display: "flex" }}>
                  <Icons.Search size={17} />
                </span>
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--ink-m)", cursor: "pointer", display: "flex" }}
                    aria-label="مسح البحث"
                  >
                    <Icons.Cross size={15} />
                  </button>
                )}
              </div>

              {/* نطاق البحث: الكل / السؤال / الخيارات */}
              <div style={{ display: "inline-flex", flexWrap: "wrap", maxWidth: "100%", gap: "4px", background: "var(--sf2)", padding: "3px", borderRadius: "var(--r-pill)", border: "1px solid var(--ln)" }}>
                {[
                  { id: "all" as const, label: "الكل" },
                  { id: "q" as const, label: "نص السؤال" },
                  { id: "opts" as const, label: "الخيارات" }
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${searchScope === s.id ? "btn-primary" : ""}`}
                    style={{ borderRadius: "var(--r-pill)", border: "none", padding: "4px 10px", fontSize: "0.78rem" }}
                    onClick={() => setSearchScope(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* شريط الإحصائيات وأوضاع العرض */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "8px", borderTop: "1px solid var(--ln-s)", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "0.84rem", color: "var(--ink-m)" }}>
                <span>
                  النتائج المطابقة: <strong style={{ color: "var(--acc)" }}>{filteredResults.length}</strong>
                </span>

                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  style={{
                    padding: "5px 14px",
                    borderRadius: "var(--r-pill)",
                    border: "1px solid var(--ln)",
                    background: "var(--sf2)",
                    color: "var(--ink)",
                    fontSize: "0.82rem",
                    outline: "none",
                    cursor: "pointer",
                    WebkitAppearance: "none",
                    appearance: "none",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.1)"
                  }}
                >
                  <option value="all">جميع النماذج</option>
                  {modelOptions.map((m) => (
                    <option key={m} value={m}>{m.toUpperCase()}</option>
                  ))}
                </select>
              </div>

              {/* أزرار التبديل بين الوضع المدمج والكامل */}
              <div style={{ display: "inline-flex", flexWrap: "wrap", maxWidth: "100%", gap: "4px", background: "var(--sf2)", padding: "3px", borderRadius: "var(--r-pill)", border: "1px solid var(--ln)" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === "compact" ? "btn-primary" : ""}`}
                  style={{ borderRadius: "var(--r-pill)", border: "none", padding: "4px 12px" }}
                  onClick={() => setViewMode("compact")}
                  title="الوضع المدمج السريع"
                >
                  <Icons.Grid size={15} />
                  <span>مدمج</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === "full" ? "btn-primary" : ""}`}
                  style={{ borderRadius: "var(--r-pill)", border: "none", padding: "4px 12px" }}
                  onClick={() => setViewMode("full")}
                  title="الوضع الكامل بالتفاصيل"
                >
                  <Icons.List size={15} />
                  <span>كامل</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* تبويب دليل وقواعد الخوارزمية */}
      {activeTab === "rules" && (
        <div className="card">
          <h3 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--acc)", marginBottom: "12px" }}>
            قواعد وخوارزمية حل أسئلة الاختيار من متعدد
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "0.9rem", lineHeight: 1.6 }}>
            <div style={{ background: "var(--sf2)", padding: "14px", borderRadius: "var(--r-m)", border: "1px solid var(--ln)" }}>
              <h4 style={{ fontWeight: 700, color: "var(--ink)", marginBottom: "4px" }}>1. استراتيجية الكلمات المحفزة (Triggers):</h4>
              <p style={{ color: "var(--ink-m)" }}>
                ابحث دائماً عن الكلمات الدالة في نص السؤال (مثل: "finite", "infinite", "deterministic", "memoryless"). هذه الكلمات تحسم الخيار الصحيح خلال 5 ثوانٍ وتلغي المشتتات مباشرة.
              </p>
            </div>
            <div style={{ background: "var(--sf2)", padding: "14px", borderRadius: "var(--r-m)", border: "1px solid var(--ln)" }}>
              <h4 style={{ fontWeight: 700, color: "var(--ink)", marginBottom: "4px" }}>2. تفنيد المشتتات ثنائي الأبعاد:</h4>
              <p style={{ color: "var(--ink-m)" }}>
                لا تكتفِ بمعرفة الإجابة الصحيحة؛ تحقق من علة خطأ كل خيار آخر (why wrong) ومتى يكون هو الصحيح (when correct). هذا يضمن لك تغطية 4 أسئلة محتملة من سؤال واحد.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* عرض نتائج مستكشف الأسئلة */}
      {activeTab === "explorer" && (
        <div>
          {filteredResults.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "40px", color: "var(--ink-m)" }}>
              <p>لم يتم العثور على أي سؤال يطابق عبارة البحث.</p>
            </div>
          ) : viewMode === "compact" ? (
            /* الوضع المدمج (Compact Grid) — متجاوب وسلس */
            <div className="explorer-results-grid">
              {visibleResults.map((q) => (
                <div
                  key={q.id}
                  className="explorer-card"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <span style={{ fontSize: "0.82rem", fontWeight: 800, padding: "2px 8px", borderRadius: "var(--r-pill)", background: "var(--acc)", color: "var(--bg)" }}>
                        #{q.orig_q_num}
                      </span>
                      <span style={{ fontSize: "0.78rem", padding: "2px 8px", borderRadius: "var(--r-pill)", background: "var(--sf2)", color: "var(--ink-m)", border: "1px solid var(--ln)" }}>
                        {q.model_id.toUpperCase()}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="ref-chip"
                      onClick={() => onJumpToQuestion(q.id)}
                      title="القفز إلى السؤال في البنك"
                    >
                      <Icons.Jump size={12} />
                      <span>انتقال</span>
                    </button>
                  </div>

                  <div
                    className="explorer-card-title-en"
                    dir={arabicOnly ? "rtl" : "ltr"}
                    style={arabicOnly ? { textAlign: "right" } : undefined}
                  >
                    {highlightSearchText(arabicOnly ? (q.question_ar || q.question_en) : q.question_en, searchTerm)}
                  </div>

                  {!arabicOnly && q.question_ar && q.question_ar.trim() !== q.question_en.trim() && (
                    <div className="explorer-card-title-ar">
                      {highlightSearchText(q.question_ar, searchTerm)}
                    </div>
                  )}

                  <div className="explorer-card-correct">
                    <Icons.Check size={13} />
                    {q.type === "essay" ? (
                      <span>سؤال مقالي — الإجابة النموذجية متاحة بالبنك</span>
                    ) : (
                      <span>
                        الصحيح ({String.fromCharCode(65 + q.correct_answer)}):{" "}
                        {arabicOnly ? (q.options_ar?.[q.correct_answer] || q.options_en[q.correct_answer]) : q.options_en[q.correct_answer]}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* الوضع الكامل (Full View) */
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {visibleResults.map((q) => (
                <div
                  key={q.id}
                  className="card explorer-full-card"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <span style={{ fontSize: "0.84rem", fontWeight: 800, padding: "2px 8px", borderRadius: "var(--r-pill)", background: "var(--acc)", color: "var(--bg)" }}>
                        #{q.orig_q_num}
                      </span>
                      <span style={{ fontSize: "0.78rem", padding: "2px 8px", borderRadius: "var(--r-pill)", background: "var(--sf2)", color: "var(--ink-m)", border: "1px solid var(--ln)" }}>
                        {q.model_id.toUpperCase()}
                      </span>
                      {q.slide_ref && (
                        <span style={{ fontSize: "0.8rem", color: "var(--acc)", fontWeight: 700 }}>
                          {q.slide_ref}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="ref-chip"
                      onClick={() => onJumpToQuestion(q.id)}
                    >
                      <Icons.Jump size={13} />
                      <span>القفز للبنك</span>
                    </button>
                  </div>

                  <div
                    className="explorer-full-title-en"
                    dir={arabicOnly ? "rtl" : "ltr"}
                    style={arabicOnly ? { textAlign: "right" } : undefined}
                  >
                    {highlightSearchText(arabicOnly ? (q.question_ar || q.question_en) : q.question_en, searchTerm)}
                  </div>
                  {!arabicOnly && q.question_ar && q.question_ar.trim() !== q.question_en.trim() && (
                    <div className="explorer-full-title-ar">
                      {highlightSearchText(q.question_ar, searchTerm)}
                    </div>
                  )}

                  {q.type !== "essay" ? (
                  <div className="explorer-full-opts">
                    {q.options_en.map((opt, oIdx) => {
                      const isCorrect = oIdx === q.correct_answer;
                      const displayOpt = arabicOnly ? (q.options_ar?.[oIdx] || opt) : opt;
                      return (
                        <div
                          key={oIdx}
                          className={`explorer-full-opt ${isCorrect ? "is-correct" : ""}`}
                          dir={arabicOnly ? "rtl" : "ltr"}
                          style={arabicOnly ? { textAlign: "right" } : undefined}
                        >
                          <strong>{String.fromCharCode(65 + oIdx)}.</strong> {highlightSearchText(displayOpt, searchTerm)}
                        </div>
                      );
                    })}
                  </div>
                  ) : null}

                  <div className="explorer-full-why">
                    <strong style={{ color: "var(--ok)" }}>{q.type === "essay" ? "الإجابة النموذجية: " : "التعليل: "}</strong>
                    <span style={{ whiteSpace: "pre-line" }}>{q.type === "essay" ? (q.essay_answer_ar || q.essay_answer_en || q.why_correct) : q.why_correct}</span>
                  </div>
                  {q.diagram && <MidtermDiagram spec={q.diagram} showSolution />}
                </div>
              ))}
            </div>
          )}
          {filteredResults.length > visibleResults.length && (
            <div className="bank-more">
              <button type="button" className="btn btn-sm" onClick={() => setResultLimit((n) => n + 60)}>
                عرض المزيد من النتائج ({filteredResults.length - visibleResults.length} متبقٍ)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
