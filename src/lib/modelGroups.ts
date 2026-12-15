// ==============================================================================
// المنصة التعليمية الموحدة — تصنيف وترتيب نماذج الأسئلة تلقائياً
// Groups question models into clean, scannable categories (Past Official Exams,
// Core Lecture/Theory Banks, AI Predictive/Practice Banks, Practical/Lab Banks).
// ==============================================================================

import type { QuestionModelInfo } from "../types";

export type ModelCategoryKey = "official" | "core" | "predictive" | "practical";

export interface ModelCategoryGroup {
  key: ModelCategoryKey;
  label: string;
  models: QuestionModelInfo[];
}

const CATEGORY_ORDER: Array<{ key: ModelCategoryKey; label: string }> = [
  { key: "official", label: "امتحانات رسمية وسابقة" },
  { key: "core", label: "أسئلة المحاضرات والبنوك المعتمدة" },
  { key: "predictive", label: "بنوك تنبؤية وتدريبية" },
  { key: "practical", label: "معمل وتطبيقات عملية" }
];

export function classifyRegularModel(model: QuestionModelInfo): ModelCategoryKey {
  const kind = (model.kind || "").trim();
  const title = `${model.short_label || ""} ${model.title_ar || ""}`.trim();
  const blob = `${kind} ${title}`;

  if (/معمل|عملي|تطبيقات|تدريبات/.test(kind)) {
    return "practical";
  }
  if (/سابق|رسمي|امتحان|نهائي سابق|نهائية|د\.\s*رويدا/.test(blob) && !/تنبؤي|تجريبي/.test(blob)) {
    return "official";
  }
  if (/تنبؤي|\bAI\b|البنك الجديد|تجريبي|تجميعات/.test(blob)) {
    return "predictive";
  }
  return "core";
}

export function groupRegularModels(regularModels: QuestionModelInfo[]): ModelCategoryGroup[] {
  const buckets = new Map<ModelCategoryKey, QuestionModelInfo[]>();
  for (const m of regularModels) {
    const key = classifyRegularModel(m);
    const list = buckets.get(key) || [];
    list.push(m);
    buckets.set(key, list);
  }

  return CATEGORY_ORDER.map((cat) => ({
    key: cat.key,
    label: cat.label,
    models: buckets.get(cat.key) || []
  })).filter((group) => group.models.length > 0);
}

/**
 * Sorts midterm models so official past midterms appear first, followed by
 * predictive/practice midterm models.
 */
export function sortMidtermModels(midtermModels: QuestionModelInfo[]): {
  past: QuestionModelInfo[];
  predictive: QuestionModelInfo[];
} {
  const past: QuestionModelInfo[] = [];
  const predictive: QuestionModelInfo[] = [];
  for (const m of midtermModels) {
    const blob = `${m.kind || ""} ${m.short_label || ""} ${m.title_ar || ""}`;
    if (/سابق|فعلي|رسمي/.test(blob) && !/تنبؤي/.test(blob)) {
      past.push(m);
    } else {
      predictive.push(m);
    }
  }
  return { past, predictive };
}
