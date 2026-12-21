// ==============================================================================
// المنصة التعليمية الموحدة — بناء حزم المواد الأربع من العارضات المرجعية
// Full-fidelity bundle builder: TOC, RM, SEC, SE + lab appendix
// Zero Emojis Standard · Deterministic Canonical IDs · Bundle v3
// ==============================================================================

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "../..");
const PLATFORM_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(PLATFORM_DIR, "public");
const BUNDLE_VERSION = 23;

function resolveSlideAssetUrl(code, lectureId, slideNum, lab = false) {
  const segs = lab ? ["slides", code, "lab", lectureId] : ["slides", code, lectureId];
  const baseDir = path.join(PUBLIC_DIR, ...segs);
  const webpFile = `slide_${slideNum}.webp`;
  if (fs.existsSync(path.join(baseDir, webpFile))) {
    return `/${segs.join("/")}/${webpFile}`;
  }
  const pngFile = `slide_${slideNum}.png`;
  if (fs.existsSync(path.join(baseDir, pngFile))) {
    return `/${segs.join("/")}/${pngFile}`;
  }
  return "";
}

const SUBJECTS = {
  toc: {
    code: "toc",
    dir: "TOC_Slides_Viewer",
    name_ar: "نظرية الحوسبة",
    name_en: "Theory of Computation",
    professor_name: "د. رويدا العامري",
    accent_color: "#f5b13d",
    icon_name: "cpu",
    term: 1
  },
  rm: {
    code: "rm",
    dir: "RM_Viewer",
    name_ar: "منهجية البحث العلمي",
    name_en: "Research Methodology",
    professor_name: "أ.د. مالك الجبري",
    accent_color: "#38bdf8",
    icon_name: "compass",
    term: 1
  },
  sec: {
    code: "sec",
    dir: "Sec_Viewer",
    name_ar: "أمن المعلومات والشبكات",
    name_en: "Information Security",
    professor_name: "د. عبدالواسع العزاني",
    accent_color: "#fb7185",
    icon_name: "shield",
    term: 1,
    has_lab: true,
    lab_url: "https://koros1sama.github.io/sec-lab-viewer/",
    lab_title: "ملحق معمل أمن المعلومات"
  },
  se: {
    code: "se",
    dir: "SE_Viewer",
    name_ar: "هندسة البرمجيات",
    name_en: "Software Engineering",
    professor_name: "د. عمار الجوفي",
    accent_color: "#34d399",
    icon_name: "layers",
    term: 1
  },
  pm: {
    code: "pm",
    dir: "PM_Viewer",
    name_ar: "إدارة المشاريع",
    name_en: "Project Management",
    professor_name: "د. منصور نعمان",
    accent_color: "#eab308",
    icon_name: "award",
    track: "theory",
    term: 2,
    arabic_only: true,
    source_language: "ar"
  },
  pm_lab: {
    code: "pm_lab",
    dir: "PM_LAB_Viewer",
    name_ar: "إدارة المشاريع (عملي)",
    name_en: "Project Management Lab",
    professor_name: "أ. امتياز الصمصام",
    accent_color: "#eab308",
    icon_name: "award",
    track: "practical",
    parent_subject_code: "pm",
    term: 2,
    page_layout: "slides",
    arabic_only: false
  },
  phy: {
    code: "phy",
    dir: "PHY_Viewer",
    name_ar: "فيزياء (الحوسبة الكمية)",
    name_en: "Physics (Quantum Computing)",
    professor_name: "د. محمد شكري",
    accent_color: "#22d3ee",
    icon_name: "cpu",
    term: 2,
    page_layout: "book"
  },
  mad: {
    code: "mad",
    dir: "MAD_Viewer",
    name_ar: "تطوير تطبيقات الموبايل",
    name_en: "Mobile Application Development",
    professor_name: "د. محمد زايد",
    accent_color: "#818cf8",
    icon_name: "layout",
    term: 2,
    page_layout: "book"
  },
  comp: {
    code: "comp",
    dir: "COMP_Viewer",
    name_ar: "تصميم المترجمات",
    name_en: "Compiler Design",
    professor_name: "أ.د. موسى غراب",
    accent_color: "#f97316",
    icon_name: "code",
    term: 2,
    page_layout: "slides"
  },
  cg: {
    code: "cg",
    dir: "CG_Viewer",
    name_ar: "الرسم بالحاسوب",
    name_en: "Computer Graphics",
    professor_name: "أ. رويدا العامري",
    accent_color: "#ec4899",
    icon_name: "layers",
    track: "theory",
    term: 2,
    page_layout: "slides"
  },
  cg_lab: {
    code: "cg_lab",
    dir: "CG_LAB_Viewer",
    name_ar: "الرسم بالحاسوب (عملي)",
    name_en: "Computer Graphics Lab",
    professor_name: "أ. أحمد القعطبي",
    accent_color: "#ec4899",
    icon_name: "layers",
    track: "practical",
    parent_subject_code: "cg",
    term: 2,
    page_layout: "slides"
  },
  alg: {
    code: "alg",
    dir: "ALG_Viewer",
    name_ar: "الخوارزميات والتحليل",
    name_en: "Algorithms & Analysis",
    professor_name: "د. هبة المروعي",
    accent_color: "#14b8a6",
    icon_name: "brain",
    track: "theory",
    term: 2,
    page_layout: "slides",
    arabic_only: false
  },
  alg_lab: {
    code: "alg_lab",
    dir: "ALG_LAB_Viewer",
    name_ar: "الخوارزميات والتحليل (عملي)",
    name_en: "Algorithms & Analysis Lab",
    professor_name: "أ. رويدا إبراهيم",
    accent_color: "#14b8a6",
    icon_name: "brain",
    track: "practical",
    parent_subject_code: "alg",
    term: 2,
    page_layout: "slides",
    arabic_only: false
  }
};

function loadWindow(files) {
  const sandbox = {
    window: {},
    console,
    Object,
    Array,
    Math,
    JSON,
    String,
    Number,
    RegExp,
    Date,
    parseInt,
    parseFloat,
    isNaN
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  return sandbox.window;
}

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]/g, "")
    .trim();
}

function cleanArabicOnly(text) {
  if (!text || typeof text !== "string") return "";
  if (!/[\u0600-\u06FF]/.test(text)) return text;
  let clean = text;
  clean = clean.replace(/\s*\([A-Za-z][A-Za-z0-9\s,\-–—\.:\?/'"&%#+_=]*\)\s*/g, " ");
  clean = clean.replace(/\s*\[[A-Za-z][A-Za-z0-9\s,\-–—\.:\?/'"&%#+_=]*\]\s*/g, " ");
  clean = clean.replace(/\s{2,}/g, " ").replace(/\s+([،؛:\.؟?!])/g, "$1").trim();
  return clean;
}

function fileList(dir, names) {
  return names.map((name) => path.join(dir, "data", `${name}.js`));
}

function modelFileNames(index = []) {
  return index.filter((name) => /^models_/.test(name));
}

function loadSubjectData(def) {
  const dataDir = path.join(ROOT, def.dir, "data");
  const baseFiles = ["meta", "config", "tables", "summary", "emergency", "interactive", "glossary", "definitions", "models"].map(
    (name) => path.join(dataDir, `${name}.js`)
  );
  const baseWindow = loadWindow(baseFiles);
  const config = baseWindow.TOC_CONFIG || {};
  const index = config.files?.index || [];
  const extraNames = index.filter(
    (name) =>
      /^L\d+_(ar|ex)$/.test(name) ||
      /^models_/.test(name) ||
      name === "bank_official" ||
      name === "bank_tests" ||
      name === "algo_patterns"
  );
  console.log(`[Build] ${def.code}: starting bundle build`);
  if (!extraNames.includes("algo_patterns") && fs.existsSync(path.join(dataDir, "algo_patterns.js"))) {
    extraNames.push("algo_patterns");
  }
  const extraWindow = loadWindow(extraNames.map((name) => path.join(dataDir, `${name}.js`)));
  return {
    dir: dataDir,
    config,
    meta: baseWindow.TOC_META || extraWindow.TOC_META || { lectures: [] },
    tables: baseWindow.TOC_TABLES || extraWindow.TOC_TABLES || [],
    summary: baseWindow.TOC_SUMMARY || extraWindow.TOC_SUMMARY,
    emergency: baseWindow.TOC_EMERGENCY || extraWindow.TOC_EMERGENCY,
    glossary: baseWindow.TOC_GLOSSARY || extraWindow.TOC_GLOSSARY,
    phrases: baseWindow.TOC_PHRASES || extraWindow.TOC_PHRASES,
    definitions: baseWindow.TOC_DEFINITIONS || extraWindow.TOC_DEFINITIONS,
    patterns: baseWindow.TOC_PATTERNS || extraWindow.TOC_PATTERNS,
    models:
      (Array.isArray(extraWindow.TOC_MODELS) && extraWindow.TOC_MODELS.length > 0
        ? extraWindow.TOC_MODELS
        : baseWindow.TOC_MODELS) || [],
    ar: extraWindow.TOC_AR || {},
    ex: extraWindow.TOC_EX || {}
  };
}

function extractOptionText(option) {
  if (option === null || option === undefined) return { en: "", ar: "" };
  if (typeof option === "string") return { en: option, ar: "" };
  return {
    en: String(option.en || option.text || option.value || option.ar || ""),
    ar: String(option.ar || option.text || option.en || "")
  };
}

const ARABIC_WHY_SPLIT =
  /(?:[\s—–|\-•.,،;/\\]+|\s*\()\s*(?:متى\s*(?:يكون\s*)?(?:صحيح|صواب|يصح)|السيناريو\s+(?:البديل|الصحيح))\s*[:：\?؟\-—]*\s*/iu;

function parseLegacyAnalysis(value) {
  if (!value) return { why_wrong: "", when_correct: "" };
  if (typeof value === "object") {
    return {
      why_wrong: String(value.why_wrong || value.why || value.reason || "").trim(),
      when_correct: String(
        value.when_correct || value.when || value.correct_scenario || ""
      ).trim()
    };
  }
  const text = String(value).trim();
  if (!text) return { why_wrong: "", when_correct: "" };
  const parts = text.split(ARABIC_WHY_SPLIT);
  return {
    why_wrong: (parts[0] || "").trim(),
    when_correct: (parts[1] || "").trim()
  };
}

function findDistractorSource(q, option, index) {
  const analysis = q.distractor_analysis;
  if (!analysis) return undefined;
  if (Array.isArray(analysis)) return analysis[index];
  if (typeof analysis === "string") {
    return index === 0 ? analysis : undefined;
  }
  if (typeof analysis !== "object") return undefined;

  const letter = String.fromCharCode(65 + index);
  const optionEn = String(option?.en || "").trim().toLowerCase();
  const optionAr = String(option?.ar || "").trim().toLowerCase();
  const keys = [
    String(index),
    letter,
    letter.toLowerCase(),
    `option_${index}`,
    optionEn,
    optionAr
  ];
  for (const key of keys) {
    if (key && Object.prototype.hasOwnProperty.call(analysis, key)) {
      return analysis[key];
    }
  }
  return undefined;
}

function normalizeOptions(q) {
  const raw = Array.isArray(q.opts) && q.opts.length > 0
    ? q.opts
    : Array.isArray(q.options) && q.options.length > 0
      ? q.options
      : [];

  const answerIndex = [
    q.answer,
    q.correct_answer,
    q.verified_answer_index,
    q.current_answer_index
  ].find((value) => Number.isInteger(value) && value >= 0);

  const normalized = raw.map((option, index) => {
    const text = extractOptionText(option);
    const source = findDistractorSource(q, { en: text.en, ar: text.ar }, index);
    const parsed = parseLegacyAnalysis(source);
    const why =
      (typeof option === "object" && option && typeof option.why === "string" && option.why) ||
      (typeof option === "object" && option && typeof option.why_wrong === "string" && option.why_wrong) ||
      parsed.why_wrong;
    return {
      en: text.en,
      ar:
        text.ar ||
        (Array.isArray(q.options_ar) ? String(q.options_ar[index] || "") : "") ||
        text.en,
      ok:
        (typeof option === "object" && option && option.ok === true) ||
        index === answerIndex,
      why: String(why || ""),
      when_correct: String(
        (typeof option === "object" && option && typeof option.when_correct === "string"
          ? option.when_correct
          : "") || parsed.when_correct || ""
      )
    };
  });

  if (normalized.length === 0 && q.type === "tf") {
    const rawAnswer =
      q.answer ?? q.correct_answer ?? q.verified_answer_index ?? q.current_answer_index;
    const trueIndex =
      rawAnswer === true ||
      rawAnswer === 0 ||
      /^(true|t|a|1|صح|صواب)$/i.test(String(rawAnswer || "").trim());
    return [
      {
        en: "True",
        ar: "صواب",
        ok: trueIndex,
        why: String(q.why || q.why_correct || "").trim(),
        when_correct: ""
      },
      {
        en: "False",
        ar: "خطأ",
        ok: !trueIndex,
        why: "",
        when_correct: ""
      }
    ];
  }

  return normalized;
}

function buildQuestions(def, data, warnings) {
  const questions = [];
  const models = [];
  const textFreq = new Map();
  const prepared = [];

  data.models.forEach((model, modelIndex) => {
    const modelId = String(model.id || `m${modelIndex + 1}`);
    let modelCount = 0;

    (model.questions || []).forEach((q, questionIndex) => {
      const isEssay = String(q.type || "").toLowerCase() === "essay";
      const options = normalizeOptions(q);

      if (isEssay || options.length < 2) {
        if (!isEssay) {
          warnings.push(`${def.code}:${modelId}:${q.n || questionIndex + 1} skipped (no options)`);
          return;
        }

        const essayEn = String(q.q_en || q.question_en || q.q || q.question || "").trim();
        const essayAr = String(q.q_ar || q.question_ar || "").trim();
        const ref = String(q.ref || q.slide_ref || "");
        prepared.push({
          id: `${def.code}:${modelId}:${q.n || questionIndex + 1}`,
          subject_code: def.code,
          model_id: modelId,
          orig_q_num: Number(q.n || questionIndex + 1),
          type: "essay",
          ...(q.essay_subtype ? { essay_subtype: q.essay_subtype } : {}),
          ...(q.points_label ? { points_label: q.points_label } : {}),
          ...(q.diagram ? { diagram: q.diagram } : {}),
          lecture_id: ref.includes("-") ? ref.split("-")[0] : undefined,
          slide_ref: ref || undefined,
          question_en: essayEn,
          question_ar: essayAr || cleanArabicOnly(essayEn),
          options_en: [],
          options_ar: [],
          correct_answer: -1,
          why_correct: String(q.why || q.why_correct || "").trim(),
          distractor_analysis: {},
          essay_answer_ar: String(q.ans_ar || q.answer_ar || "").trim() || undefined,
          essay_answer_en: String(q.ans_en || q.answer_en || "").trim() || undefined,
          exam_tip: q.tip || q.exam_tip || undefined,
          is_ai_predicted: /AI|تنبؤي|تنبؤ/i.test(String(model.kind || "")),
          twin_group_id: undefined,
          tg_msg_id: typeof q.tg_msg === "number" ? q.tg_msg : undefined,
          tg_url: q.tg_url || undefined
        });
        modelCount += 1;
        return;
      }

      let correct = options.findIndex((option) => option.ok);
      if (correct < 0) {
        const letter = String(q.answer_letter || q.ans_letter || q.answer || "").trim().toUpperCase();
        if (letter.length === 1 && letter >= "A" && letter <= "H") {
          correct = letter.charCodeAt(0) - 65;
        }
      }
      if (correct < 0) {
        const hinted = String(q.why || q.tip || q.exam_tip || "").match(
          /الخيار\s*\(?\s*([A-H])\s*\)?/i
        );
        if (hinted) {
          const idx = hinted[1].toUpperCase().charCodeAt(0) - 65;
          if (idx >= 0 && idx < options.length) correct = idx;
        }
      }
      if (correct < 0 || correct >= options.length) {
        warnings.push(`${def.code}:${modelId}:${q.n || questionIndex + 1} skipped (no correct answer)`);
        return;
      }

      const ref = String(q.ref || q.slide_ref || "");
      const questionEn = String(q.q_en || q.question_en || q.q || q.question || "").trim();
      const questionAr = String(q.q_ar || q.question_ar || "").trim();
      const correctText = String(options[correct].en || options[correct].ar || "").trim();
      const whyCorrect =
        options[correct].why ||
        String(q.why || q.why_correct || q.explain || "").trim() ||
        `الخيار الصحيح «${correctText}» هو الوحيد المطابق للتعريف أو الشرط المعتمد في السؤال.`;

      const distractorAnalysis = {};
      options.forEach((option, optionIndex) => {
        if (optionIndex === correct) return;
        const optionText = String(option.en || option.ar || "").trim();
        const whyWrong =
          String(option.why || "").trim() ||
          `الخيار «${optionText}» لا يطابق التعريف أو الشرط المطلوب في هذا السؤال؛ الصواب هو «${correctText}».`;
        const whenCorrect =
          String(option.when_correct || "").trim() ||
          `يكون هذا الخيار صحيحاً فقط إذا طُلب المفهوم «${optionText}» صراحةً أو عُكست صيغة السؤال.`;
        distractorAnalysis[String(optionIndex)] = {
          why_wrong: whyWrong,
          when_correct: whenCorrect
        };
      });

      const canonicalId = `${def.code}:${modelId}:${q.n || questionIndex + 1}`;
      const norm = normalizeText(questionEn);
      if (norm.length > 15) textFreq.set(norm, (textFreq.get(norm) || 0) + 1);

      prepared.push({
        id: canonicalId,
        subject_code: def.code,
        model_id: modelId,
        orig_q_num: Number(q.n || questionIndex + 1),
        type: String(q.type || "").toLowerCase() === "tf" ? "tf" : "mcq",
        lecture_id: ref.includes("-") ? ref.split("-")[0] : undefined,
        slide_ref: ref || undefined,
        question_en: questionEn,
        question_ar: questionAr || cleanArabicOnly(questionEn),
        options_en: options.map((option) => option.en),
        options_ar: options.map((option) => option.ar),
        correct_answer: correct,
        why_correct: whyCorrect,
        distractor_analysis: distractorAnalysis,
        exam_tip: q.tip || q.exam_tip || undefined,
        is_ai_predicted: /AI|تنبؤي|تنبؤ/i.test(String(model.kind || "")),
        twin_group_id: undefined,
        tg_msg_id: typeof q.tg_msg === "number" ? q.tg_msg : undefined,
        tg_url: q.tg_url || undefined
      });
      modelCount += 1;
    });

    models.push({
      id: modelId,
      title_ar: model.title_ar || model.short_label || `نموذج ${modelId}`,
      kind: model.kind || "رسمي",
      short_label: model.short_label,
      origin_ar: model.origin_ar || "",
      origin_tag: model.origin_tag,
      origin_url: model.origin_url || "",
      origin_sources: model.origin_sources,
      questions_count: modelCount,
      ...(model.is_midterm ? { is_midterm: true } : {}),
      ...(model.archived ? { archived: true } : {})
    });
  });

  const twinGroups = new Map();
  let twinCounter = 1;
  for (const item of prepared) {
    const norm = normalizeText(item.question_en);
    if (norm.length > 15 && (textFreq.get(norm) || 0) > 1) {
      if (!twinGroups.has(norm)) twinGroups.set(norm, `twin_${def.code}_${twinCounter++}`);
      item.twin_group_id = twinGroups.get(norm);
    }
    questions.push(item);
  }

  stampSimilarityOrder(questions);
  return { questions, models };
}

const SIM_STOP_WORDS = new Set([
  "the", "is", "are", "was", "were", "a", "an", "of", "in", "to", "for", "and",
  "or", "not", "by", "with", "on", "at", "from", "as", "which", "what", "when",
  "where", "how", "why", "who", "does", "do", "did", "can", "if", "that", "this",
  "it", "its", "be", "have", "has", "any", "all", "only", "true", "false",
  "في", "من", "على", "إلى", "عن", "مع", "أو", "و", "ما", "هل", "أي", "التي",
  "الذي", "هذا", "هذه", "تلك", "ذلك", "عند", "بين", "كل", "لا", "أن", "إن",
  "هو", "هي", "كان", "يكون", "تكون", "صواب", "خطأ", "فقط", "دائماً"
]);

function extractLecNum(q) {
  const raw = q.lecture_id || (q.slide_ref ? String(q.slide_ref).split("-")[0] : "");
  const m = String(raw).match(/L(\d+)/i);
  return m ? Number(m[1]) : 999;
}

function extractSlideNum(q) {
  if (!q.slide_ref) return 9999;
  const m = String(q.slide_ref).match(/S0*(\d+)/i);
  return m ? Number(m[1]) : 9999;
}

function tokenizeForSimilarity(q) {
  const raw = [
    q.question_en || "",
    q.question_ar || "",
    ...(q.options_en || []),
    ...(q.options_ar || []),
    q.exam_tip || ""
  ]
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, " ");
  const tokens = new Set();
  for (const w of raw.split(/\s+/)) {
    if (w.length < 2 || SIM_STOP_WORDS.has(w)) continue;
    tokens.add(w);
  }
  return tokens;
}

function stampSimilarityOrder(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return;
  const base = [...questions].sort((a, b) => {
    const la = extractLecNum(a);
    const lb = extractLecNum(b);
    if (la !== lb) return la - lb;
    const sa = extractSlideNum(a);
    const sb = extractSlideNum(b);
    if (sa !== sb) return sa - sb;
    return (a.orig_q_num || 0) - (b.orig_q_num || 0);
  });

  const n = base.length;
  const tokens = base.map(tokenizeForSimilarity);
  const used = new Uint8Array(n);
  const orderMap = new Map();

  let cur = 0;
  used[0] = 1;
  orderMap.set(base[0].id, 1);

  for (let step = 1; step < n; step++) {
    const curQ = base[cur];
    const curTok = tokens[cur];
    let bestIdx = -1;
    let bestScore = -1;

    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      const cand = base[j];
      let score = 0;

      if (curQ.twin_group_id && cand.twin_group_id && curQ.twin_group_id === cand.twin_group_id) {
        score += 10;
      }
      if (curQ.slide_ref && cand.slide_ref && curQ.slide_ref === cand.slide_ref) {
        score += 0.85;
      } else if (curQ.lecture_id && cand.lecture_id && curQ.lecture_id === cand.lecture_id) {
        score += 0.35;
      }

      const candTok = tokens[j];
      if (curTok.size > 0 && candTok.size > 0) {
        let inter = 0;
        for (const t of curTok) {
          if (candTok.has(t)) inter++;
        }
        if (inter > 0) {
          const union = curTok.size + candTok.size - inter;
          score += (inter / union) * 3.0;
        }
      }

      if (curQ.type === cand.type) score += 0.04;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = j;
      }
    }

    if (bestIdx < 0) {
      for (let j = 0; j < n; j++) {
        if (!used[j]) {
          bestIdx = j;
          break;
        }
      }
    }

    used[bestIdx] = 1;
    orderMap.set(base[bestIdx].id, step + 1);
    cur = bestIdx;
  }

  for (const q of questions) {
    q.similarity_order = orderMap.get(q.id) || 0;
  }
}

function buildSlides(def, data) {
  const slides = [];
  const lectures = [];

  let metaLectures = data.meta?.lectures || [];
  if (metaLectures.length === 0 && def.code === "rm") {
    metaLectures = [
      { id: "L1", ar: "مدخل إلى البحث العلمي ومفهومه", en: "Introduction to Scientific Research", count: 0, slides: [] },
      { id: "L2", ar: "صياغة مشكلة البحث والفرضيات", en: "Research Problem & Hypotheses", count: 0, slides: [] },
      { id: "L3", ar: "مراجعة الأدبيات والدراسات السابقة", en: "Literature Review", count: 0, slides: [] },
      { id: "L4", ar: "تصاميم ومناهج البحث العلمي", en: "Research Design & Methodologies", count: 0, slides: [] },
      { id: "L5", ar: "طرق جمع البيانات والعينات الإحصائية", en: "Data Collection & Sampling", count: 0, slides: [] },
      { id: "L6", ar: "كتابة التقرير النهائي والأخلاقيات", en: "Research Writing & Ethics", count: 0, slides: [] }
    ];
  }

  metaLectures.forEach((lecture, index) => {
    const lectureId = lecture.id;
    const arMap = data.ar?.[lectureId] || {};
    const exMap = data.ex?.[lectureId] || {};
    const lectureSlides = lecture.slides || [];

    lectures.push({
      id: lectureId,
      subject_code: def.code,
      title_ar: lecture.ar || `المحاضرة ${index + 1}`,
      title_en: lecture.en || lectureId,
      sort_order: index + 1,
      slides_count: lectureSlides.length || lecture.count || 0
    });

    lectureSlides.forEach((slide) => {
      const slideNum = Number(slide.n);
      const ref = `${lectureId}-S${String(slideNum).padStart(3, "0")}`;
      const arEntry = arMap[ref];
      const contentAr = Array.isArray(arEntry?.ar) ? arEntry.ar.join("\n") : (arEntry?.ar || "");
      const contentMd = typeof arEntry?.md === "string" && arEntry.md.trim() ? arEntry.md : contentAr;
      const notesAr = exMap[ref] || arEntry?.explain || "";
      slides.push({
        subject_code: def.code,
        lecture_id: lectureId,
        slide_num: slideNum,
        ref,
        title: slide.t || ref,
        image_url: resolveSlideAssetUrl(def.code, lectureId, slideNum, false),
        ...(contentMd ? { content_md: contentMd } : {}),
        content_ar: contentAr,
        content_en: slide.t || "",
        notes_ar: notesAr
      });
    });
  });

  return { slides, lectures };
}

function buildTables(rawTables = []) {
  return rawTables.map((table, index) => ({
    id: table.id || `table-${index + 1}`,
    lec: table.lec || "L1",
    title: table.title || table.title_ar || `جدول ${index + 1}`,
    title_ar: table.title_ar || table.title || `جدول ${index + 1}`,
    desc: table.desc || table.note_ar || "",
    note_ar: table.note_ar || table.desc || "",
    refs: table.refs || [],
    cols: table.cols || [],
    rows: table.rows || [],
    imps: table.imps || (table.rows || []).map(() => 4)
  }));
}

function buildSummary(rawSummary) {
  if (!rawSummary || !Array.isArray(rawSummary.parts)) return undefined;
  return {
    title_ar: rawSummary.title_ar || "الملخص النظري",
    sub_ar: rawSummary.scope_ar || rawSummary.sub_ar || "",
    parts: rawSummary.parts.map((part, index) => ({
      lec: part.lec || `L${index + 1}`,
      title: part.title_ar || part.title || part.lec || `المحاضرة ${index + 1}`,
      interactive: part.interactive || undefined,
      blocks: (part.blocks || []).map((block) => ({
        kind: block.kind || "p",
        head: block.title || (typeof block.head === "string" ? block.head : ""),
        title: block.title || "",
        body: block.body || "",
        items: block.items || [],
        table_head: Array.isArray(block.head) ? block.head : [],
        rows: block.rows || [],
        refs: block.refs || [],
        callout: block.callout || undefined,
        interactive: block.interactive || undefined
      }))
    }))
  };
}

function buildEmergency(rawEmergency, patterns, def) {
  const looksPlaceholder =
    !rawEmergency ||
    !rawEmergency.title_ar ||
    rawEmergency.title_ar.includes("{المادة}") ||
    rawEmergency.title_ar.includes("التجريبي");

  if (!looksPlaceholder) return rawEmergency;
  if (!patterns || !Array.isArray(patterns.rules) || patterns.rules.length === 0) {
    return rawEmergency;
  }

  const rules = patterns.rules;
  const cards = rules.map((rule) => ({
    num: rule.id.toUpperCase(),
    title: rule.title,
    body: rule.rule
  }));

  const trapRules = rules.filter((rule) => (rule.exceptions || []).length > 0);
  const traps = trapRules.map((rule) => ({
    num: rule.id.toUpperCase(),
    title: rule.title,
    points: (rule.exceptions || []).map(
      (item) =>
        `<strong>${item.m.toUpperCase()}#${item.n}</strong> — ${
          item.note || "استثناء موثق يخالف القاعدة العامة."
        }`
    )
  }));

  const shortcutRules = rules.filter((rule) => ["r1", "r2", "r3"].includes(rule.id));
  const shortcuts = shortcutRules.map((rule) => ({
    num: rule.id.toUpperCase(),
    problem: rule.title,
    rule: rule.rule,
    example_title: rule.trigger || undefined,
    steps: [
      `ابحث في نص السؤال عن: ${rule.trigger || "الكلمة المفتاحية"}.`,
      rule.accuracy ? `دقة القاعدة الموثقة: ${rule.accuracy}.` : "راجع حالات النمط الموثقة.",
      (rule.exceptions || []).length > 0
        ? `احذر ${rule.exceptions.length} استثناء موثق يخالف القاعدة.`
        : "لا استثناءات موثقة لهذه القاعدة."
    ]
  }));

  const doctorTips = [
    "ابدأ بأسلوب الحسم بالكلمات المطلقة: always / only / exclusively / proves تقود غالباً إلى False مباشرة.",
    "إذا ظهر All of the above فلن تكون صحيحة إلا إذا كانت كل العناصر صحيحة ومكتملة.",
    "لا تعتمد على طول الخيار أو الحرف وحدهما؛ استخدمهما بعد الاستبعاد فقط.",
    "الاستثناءات الموثقة في مختبر الأنماط هي أخطر الأسئلة لأنها تخالف الحدس الإحصائي."
  ];

  return {
    title_ar: `ملخص الملخص 80/20 — ${def.name_ar}`,
    sub_ar:
      "زبدة قواعد الحسم والاستثناءات الموثقة في البنك الرسمي، مستخرجة آلياً من مختبر الأنماط.",
    doctor_tips: doctorTips,
    sections: [
      {
        id: "em_rm_rules",
        type: "cards",
        nav_title: "1. قواعد الحسم السريع",
        title: "قواعد الحسم السريع المستخرجة من البنك",
        badge: "7 قواعد",
        desc: "كل قاعدة مع دقتها الموثقة وعدد حالاتها؛ اقرأها قبل أي جلسة أسئلة.",
        cards
      },
      {
        id: "em_rm_traps",
        type: "traps_grid",
        nav_title: "2. شبكة الفخاخ والاستثناءات",
        title: "الفخاخ الامتحانية والاستثناءات التي تخالف القاعدة",
        badge: `${traps.reduce((sum, trap) => sum + trap.points.length, 0)} استثناء`,
        desc: "هذه الحالات كسرت القاعدة الإحصائية؛ احفظها منفردة.",
        traps
      },
      {
        id: "em_rm_shortcuts",
        type: "shortcuts",
        nav_title: "3. الحل بالعين",
        title: "طرق الحل السريع بالعين (True / False والاستبعاد)",
        badge: "3 طرق",
        desc: "خطوات عملية لتحسم السؤال في ثوانٍ دون قراءة كل الخيارات.",
        shortcuts
      }
    ]
  };
}

const GLOSSARY_STOP_WORDS = new Set([
  "a", "about", "above", "across", "act", "actual", "add", "added", "adding", "after",
  "again", "against", "all", "allow", "allowed", "allows", "almost", "along", "already",
  "also", "altering", "alternating", "alters", "always", "among", "an", "and", "another",
  "any", "anyone", "appear", "applying", "approach", "approaches", "are", "aren't",
  "around", "as", "asb", "at", "back", "be", "became", "because", "become", "becomes",
  "becoming", "been", "before", "begin", "behind", "being", "below", "beside", "between",
  "beyond", "both", "but", "by", "can", "cannot", "can't", "case", "cases", "certain",
  "clear", "clearly", "come", "comes", "could", "did", "didn't", "do", "does", "doesn't",
  "doing", "done", "don't", "down", "during", "each", "early", "either", "end", "enough",
  "even", "ever", "every", "few", "first", "for", "from", "further", "get", "gets",
  "give", "given", "gives", "giving", "go", "goes", "going", "gone", "got", "had",
  "has", "have", "having", "he", "her", "here", "hers", "herself", "him", "himself",
  "his", "how", "however", "if", "in", "into", "is", "isn't", "it", "its", "itself",
  "just", "keep", "keeps", "kept", "know", "known", "knows", "large", "last", "later",
  "least", "less", "let", "like", "likely", "little", "look", "looks", "made", "make",
  "makes", "making", "many", "may", "me", "mean", "means", "might", "more", "most",
  "much", "must", "my", "myself", "near", "neither", "never", "new", "next", "no",
  "none", "noone", "nor", "not", "now", "of", "off", "often", "on", "once", "one",
  "only", "onto", "or", "other", "others", "our", "ours", "ourselves", "out", "over",
  "own", "part", "per", "perhaps", "put", "puts", "rather", "same", "saw", "say",
  "saying", "says", "see", "seem", "seemed", "seeming", "seems", "seen", "sees",
  "several", "shall", "she", "should", "show", "showed", "showing", "shown", "shows",
  "side", "since", "so", "some", "someone", "something", "somewhere", "still", "such",
  "take", "taken", "takes", "taking", "than", "that", "the", "their", "theirs", "them",
  "themselves", "then", "there", "therefore", "these", "they", "thing", "things", "this",
  "those", "though", "through", "thus", "to", "too", "toward", "towards", "under",
  "until", "up", "upon", "us", "use", "used", "uses", "using", "very", "want", "was",
  "wasn't", "way", "we", "well", "went", "were", "weren't", "what", "whatever", "when",
  "where", "whether", "which", "while", "who", "whoever", "whole", "whom", "whose",
  "why", "will", "with", "within", "without", "won't", "would", "wouldn't", "yes",
  "yet", "you", "your", "yours", "yourself", "yourselves"
]);

const CURATED_SUBJECT_GLOSSARIES = {
  toc: [
    {
      term_en: "Deterministic Finite Automaton (DFA)",
      term_ar: "آلة حتمية منتهية (DFA)",
      importance: 1,
      kind: "phrase",
      category: "Automata",
      ref: "L1-S005",
      context: "نموذج حسابي بحالات منتهية وانتقال محدد وحيد لكل رمز إدخال"
    },
    {
      term_en: "Nondeterministic Finite Automaton (NFA)",
      term_ar: "آلة غير حتمية منتهية (NFA)",
      importance: 1,
      kind: "phrase",
      category: "Automata",
      ref: "L2-S003",
      context: "آلة تسمح بانتقالات متعددة أو فارغة (Lambda) للرمز الواحد"
    },
    {
      term_en: "Context-Free Grammar (CFG)",
      term_ar: "قواعد خالية من السياق (CFG)",
      importance: 1,
      kind: "phrase",
      category: "Grammars",
      ref: "L5-S002",
      context: "قواعد توليدية بصيغة A -> alpha تحكم بناء لغات البرمجة"
    },
    {
      term_en: "Pushdown Automaton (PDA)",
      term_ar: "آلة ذات مكدس (PDA)",
      importance: 1,
      kind: "phrase",
      category: "Automata",
      ref: "L6-S004",
      context: "آلة حالات منتهية مزودة بذاكرة مكدس LIFO للتعرف على اللغات خالية السياق"
    },
    {
      term_en: "Turing Machine",
      term_ar: "آلة تورنغ (TM)",
      importance: 1,
      kind: "phrase",
      category: "Turing",
      ref: "L7-S001",
      context: "النموذج الرياضي القياسي الشامل للحوسبة بشريط قراءة وكتابة لا نهائي"
    },
    {
      term_en: "Chomsky Hierarchy",
      term_ar: "تسلسل تشومسكي الهرمي للغات",
      importance: 1,
      kind: "phrase",
      category: "Chomsky",
      ref: "L7-S046",
      context: "تصنيف اللغات الصورية إلى 4 مستويات: منتظمة، خالية السياق، حساسة للسياق، وغير مقيدة"
    },
    {
      term_en: "Pumping Lemma",
      term_ar: "توطئة الضخ (Pumping Lemma)",
      importance: 1,
      kind: "phrase",
      category: "Regular Languages",
      ref: "L3-S012",
      context: "برهان إثبات عدم انتظام اللغات عبر مبدأ برج الحمام والتكرار اللانهائي"
    },
    {
      term_en: "Halting Problem",
      term_ar: "مسألة التوقف (Halting Problem)",
      importance: 1,
      kind: "phrase",
      category: "Decidability",
      ref: "L8-S010",
      context: "أشهر مسألة غير قابلة للحسم أثبت تورنغ استحالة حلها بخوارزمية عامة"
    },
    {
      term_en: "Decidability",
      term_ar: "قابلية التقرير (الحسم الخوارزمي)",
      importance: 1,
      kind: "word",
      category: "Decidability",
      ref: "L8-S005",
      context: "وجود آلة تورنغ تتوقف دائماً بنعم أو لا لكل مدخلات المسألة"
    },
    {
      term_en: "Transition Function",
      term_ar: "دالة الانتقال",
      importance: 2,
      kind: "phrase",
      category: "Automata",
      ref: "L1-S008",
      context: "الدالة الرياضية التي تحدد الحالة التالية بناء على الحالة الحالية ورمز الإدخال"
    },
    {
      term_en: "Regular Expression",
      term_ar: "تعبير نمطي (Regex)",
      importance: 2,
      kind: "phrase",
      category: "Regular Languages",
      ref: "L3-S001",
      context: "صيغة جبرية لتمثيل اللغات المنتظمة باستخدام الاتحاد والدمج ونجمة كلين"
    },
    {
      term_en: "Ambiguity",
      term_ar: "غموض القواعد الصورية",
      importance: 2,
      kind: "word",
      category: "Grammars",
      ref: "L5-S022",
      context: "وجود أكثر من شجرة اشتقاق يسارية لسلسلة واحدة في نفس القواعد"
    },
    {
      term_en: "Chomsky Normal Form (CNF)",
      term_ar: "صيغة تشومسكي المعيارية",
      importance: 3,
      kind: "phrase",
      category: "Grammars",
      ref: "L5-S040",
      context: "صيغة مقيدة لقواعد CFG يكون فيها كل إنتاج إما متغيرين أو رمزاً طرفياً واحداً"
    },
    {
      term_en: "Instantaneous Description (ID)",
      term_ar: "التوصيف اللحظي لهيئة الآلة",
      importance: 3,
      kind: "phrase",
      category: "Automata",
      ref: "L6-S015",
      context: "ثلاثية تسجل الحالة الحالية وما تبقى من الإدخال ومحتوى المكدس أو الشريط"
    }
  ],
  rm: [
    {
      term_en: "Research Methodology",
      term_ar: "منهجية البحث العلمي",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S001",
      context: "الإطار الفلسفي والإجرائي المنظم لجمع البيانات وتحليلها والوصول إلى المعرفة"
    },
    {
      term_en: "Empirical Research",
      term_ar: "البحث التجريبي الواقعي",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S006",
      context: "البحث المبني على الملاحظة والقياس والأدلة الميدانية القابلة للتحقق"
    },
    {
      term_en: "Null Hypothesis (H0)",
      term_ar: "فرضية العدم (الصفرية)",
      importance: 1,
      kind: "phrase",
      category: "Hypotheses",
      ref: "L3-S004",
      context: "الادعاء الإحصائي بعدم وجود فرق أو أثر جوهري بين المتغيرات في المجتمع"
    },
    {
      term_en: "Alternative Hypothesis (H1)",
      term_ar: "الفرضية البديلة",
      importance: 1,
      kind: "phrase",
      category: "Hypotheses",
      ref: "L3-S005",
      context: "فرضية الباحث التي تدعي وجود أثر أو علاقة دالة إحصائياً"
    },
    {
      term_en: "P-Value",
      term_ar: "القيمة الاحتمالية الدلالية (P-Value)",
      importance: 1,
      kind: "word",
      category: "Statistics",
      ref: "L4-S010",
      context: "احتمال الحصول على النتائج بافتراض صحة فرضية العدم؛ تُرفض H0 إذا كانت p < 0.05"
    },
    {
      term_en: "Internal Validity",
      term_ar: "الصدق الداخلي",
      importance: 1,
      kind: "phrase",
      category: "Validity",
      ref: "L2-S014",
      context: "مدى صحة عزو التغير في المتغير التابع إلى المتغير المستقل حصراً"
    },
    {
      term_en: "External Validity",
      term_ar: "الصدق الخارجي (التعميم)",
      importance: 1,
      kind: "phrase",
      category: "Validity",
      ref: "L2-S016",
      context: "إمكانية تعميم نتائج الدراسة على مجتمعات وسياقات وأوقات أخرى"
    },
    {
      term_en: "Reliability",
      term_ar: "ثبات أداة القياس",
      importance: 1,
      kind: "word",
      category: "Measurement",
      ref: "L2-S020",
      context: "اتساق واستقرار نتائج أداة القياس عند تكرار تطبيقها في ظروف مماثلة"
    },
    {
      term_en: "Independent Variable",
      term_ar: "المتغير المستقل",
      importance: 2,
      kind: "phrase",
      category: "Variables",
      ref: "L2-S005",
      context: "المتغير الذي يتحكم فيه الباحث أو يفحصه لمعرفة أثره على المتغيرات الأخرى"
    },
    {
      term_en: "Dependent Variable",
      term_ar: "المتغير التابع",
      importance: 2,
      kind: "phrase",
      category: "Variables",
      ref: "L2-S006",
      context: "المتغير المقاس الذي يتوقع الباحث تغيره بتغير المتغير المستقل"
    },
    {
      term_en: "Stratified Sampling",
      term_ar: "العينة الطبقية العشوائية",
      importance: 2,
      kind: "phrase",
      category: "Sampling",
      ref: "L3-S015",
      context: "تقسيم المجتمع إلى فئات متجانسة ثم اختيار عينات عشوائية ممثلة لكل فئة"
    },
    {
      term_en: "Thematic Analysis",
      term_ar: "التحليل الموضوعي النوعي",
      importance: 2,
      kind: "phrase",
      category: "Qualitative",
      ref: "L5-S008",
      context: "منهجية نوعية لتحديد وتحليل وتوثيق الأنماط والموضوعات المتكررة في البيانات"
    },
    {
      term_en: "Cronbach's Alpha",
      term_ar: "معامل ألفا كرونباخ للاتساق",
      importance: 3,
      kind: "phrase",
      category: "Measurement",
      ref: "L4-S022",
      context: "مقياس إحصائي للاتساق الداخلي لمقاييس ليكرت؛ القيمة المقبولة عادة >= 0.7"
    },
    {
      term_en: "Triangulation",
      term_ar: "التثليث المنهجي",
      importance: 3,
      kind: "word",
      category: "Methodology",
      ref: "L5-S018",
      context: "استخدام مصادر متعددة للبيانات أو باحثين أو مناهج لتعزيز مصداقية النتائج"
    }
  ],
  sec: [
    {
      term_en: "CIA Triad",
      term_ar: "ثالوث أمن المعلومات (السرية والنزاهة والتوافر)",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S004",
      context: "المحددات الثلاثة المركزية لأي نظام أمني: Confidentiality, Integrity, Availability"
    },
    {
      term_en: "Symmetric Encryption",
      term_ar: "التشفير المتماثل",
      importance: 1,
      kind: "phrase",
      category: "Cryptography",
      ref: "L2-S008",
      context: "نظام تشفير يعتمد على مفتاح سري موحد ومشترك لعمليتي التشفير وفك التشفير"
    },
    {
      term_en: "Asymmetric Encryption",
      term_ar: "التشفير غير المتماثل (المفتاح العام)",
      importance: 1,
      kind: "phrase",
      category: "Cryptography",
      ref: "L3-S002",
      context: "نظام تشفير بزوج مفاتيح متكامل: مفتاح عام معلن ومفتاح خاص سري"
    },
    {
      term_en: "Public Key Infrastructure (PKI)",
      term_ar: "البنية التحتية للمفتاح العام",
      importance: 1,
      kind: "phrase",
      category: "Cryptography",
      ref: "L3-S020",
      context: "منظومة إدارية وتقنية تصدر الشهادات الرقمية وتوثق مصداقية المفاتيح العامة"
    },
    {
      term_en: "Buffer Overflow",
      term_ar: "طفح المخزن المؤقت للذاكرة",
      importance: 1,
      kind: "phrase",
      category: "Vulnerabilities",
      ref: "L4-S012",
      context: "ثغرة أمنية ناتجة عن كتابة بيانات تتجاوز الحدود المخصصة في الذاكرة لتعديل سجل التعليمات"
    },
    {
      term_en: "SQL Injection",
      term_ar: "حقن تعليمات قواعد البيانات (SQLi)",
      importance: 1,
      kind: "phrase",
      category: "Vulnerabilities",
      ref: "L4-S025",
      context: "هجوم خبيث يتضمن إدخال أوامر SQL ضارة في حقول الإدخال لتجاوز المصادقة أو سرقة البيانات"
    },
    {
      term_en: "Denial of Service (DoS)",
      term_ar: "هجوم حجب الخدمة",
      importance: 1,
      kind: "phrase",
      category: "Attacks",
      ref: "L5-S004",
      context: "إغراق خادم أو شبكة بحركة مرور مكثفة لتعطيل الخدمة ومنع المستخدمين الشرعيين من الوصول"
    },
    {
      term_en: "Principle of Least Privilege",
      term_ar: "مبدأ الحد الأدنى من الصلاحيات",
      importance: 1,
      kind: "phrase",
      category: "Access Control",
      ref: "L1-S018",
      context: "منح المستخدم أو البرنامج أدنى مستوى من الصلاحيات الكافي لإتمام المهمة فقط"
    },
    {
      term_en: "Access Control List (ACL)",
      term_ar: "قائمة التحكم بالوصول",
      importance: 2,
      kind: "phrase",
      category: "Access Control",
      ref: "L1-S022",
      context: "جدول أذونات يحدد للمستخدمين أو المجموعات العمليات المسموح بها على ملف أو مورد"
    },
    {
      term_en: "Digital Signature",
      term_ar: "التوقيع الرقمي",
      importance: 2,
      kind: "phrase",
      category: "Cryptography",
      ref: "L3-S015",
      context: "آلية تشفير تضمن توثيق هوية المرسل ونزاهة الرسالة وعدم قابلية الإنكار (Non-repudiation)"
    },
    {
      term_en: "Firewall",
      term_ar: "جدار الحماية الشبكي",
      importance: 2,
      kind: "word",
      category: "Network",
      ref: "L5-S012",
      context: "جهاز أو برنامج يراقب ويصفي حزم البيانات الداخلة والخارجة وفق قواعد أمنية محددة"
    },
    {
      term_en: "Initialization Vector (IV)",
      term_ar: "متجه التهيئة في التشفير",
      importance: 3,
      kind: "phrase",
      category: "Cryptography",
      ref: "L2-S030",
      context: "كتلة بيانات عشوائية تضاف للتشفير لضمان عدم تشابه النصوص المشفرة عند تكرار النص الأصلي"
    },
    {
      term_en: "Demilitarized Zone (DMZ)",
      term_ar: "المنطقة منزوعة السلاح في الشبكة",
      importance: 3,
      kind: "phrase",
      category: "Network",
      ref: "L5-S028",
      context: "شبكة فرعية معزولة تفصل بين الشبكة الداخلية الموثوقة والإنترنت الخارجي غير الموثوق"
    }
  ],
  se: [
    {
      term_en: "Software Development Life Cycle (SDLC)",
      term_ar: "دورة حياة تطوير البرمجيات",
      importance: 1,
      kind: "phrase",
      category: "Process Models",
      ref: "L1-S004",
      context: "المراحل المنظمة والمتتابعة لإنشاء وتطوير وصيانة الأنظمة البرمجية"
    },
    {
      term_en: "Waterfall Model",
      term_ar: "نموذج الشلال الخطي",
      importance: 1,
      kind: "phrase",
      category: "Process Models",
      ref: "L2-S003",
      context: "نموذج تطوير خطي متسلسل لا ينتقل لمرحلة تالية إلا بعد اكتمال سابقتها تماماً"
    },
    {
      term_en: "Agile Methodology",
      term_ar: "المنهجية الرشيقة (Agile)",
      importance: 1,
      kind: "phrase",
      category: "Agile",
      ref: "L3-S001",
      context: "فلسفة تطوير برمجية مرنة تركز على التسليم التكراري السريع والتكيف مع التغيير"
    },
    {
      term_en: "Cohesion",
      term_ar: "التماسك الداخلي للموديول",
      importance: 1,
      kind: "word",
      category: "Design",
      ref: "L4-S010",
      context: "مدى تركيز وترابط عناصر الوحدة البرمجية الواحدة لتحقيق هدف وظيفي موحد (المستهدف: تماسك عالٍ)"
    },
    {
      term_en: "Coupling",
      term_ar: "الاقتران والارتباط بين الموديولات",
      importance: 1,
      kind: "word",
      category: "Design",
      ref: "L4-S014",
      context: "مدى اعتمادية وتشابك الموديولات البرمجية مع بعضها البعض (المستهدف: اقتران ضعيف Loose Coupling)"
    },
    {
      term_en: "Cyclomatic Complexity",
      term_ar: "مقياس التعقيد الدوري (مكابي)",
      importance: 1,
      kind: "phrase",
      category: "Metrics",
      ref: "L5-S008",
      context: "مقياس كمي لعدد المسارات الخطية المستقلة في الكود البرمجي؛ يحسب بالصيغة: V(G) = E - N + 2P"
    },
    {
      term_en: "Black-Box Testing",
      term_ar: "اختبار الصندوق الأسود (الوظيفي)",
      importance: 1,
      kind: "phrase",
      category: "Testing",
      ref: "L6-S005",
      context: "فحص وظائف النظام ومطابقتها للمتطلبات دون النظر في بنيته البرمجية الداخلية أو كوده"
    },
    {
      term_en: "White-Box Testing",
      term_ar: "اختبار الصندوق الأبيض (الهيكلي)",
      importance: 1,
      kind: "phrase",
      category: "Testing",
      ref: "L6-S012",
      context: "فحص البنية الهيكلية الداخلية والمسارات والشروط البرمجية والتأكد من تغطية الكود"
    },
    {
      term_en: "Functional Requirements",
      term_ar: "المتطلبات الوظيفية",
      importance: 2,
      kind: "phrase",
      category: "Requirements",
      ref: "L1-S015",
      context: "الخدمات والوظائف المحددة التي يجب أن يقدمها النظام للمستخدمين واستجاباته للمدخلات"
    },
    {
      term_en: "Non-Functional Requirements",
      term_ar: "المتطلبات غير الوظيفية (صفات الجودة)",
      importance: 2,
      kind: "phrase",
      category: "Requirements",
      ref: "L1-S018",
      context: "محددات الأداء والأمان والموثوقية وقابلية التوسع والامتثال لمعايير النظام"
    },
    {
      term_en: "Refactoring",
      term_ar: "إعادة هيكلة وتحسين الكود",
      importance: 2,
      kind: "word",
      category: "Maintenance",
      ref: "L7-S004",
      context: "تعديل بنية الكود الداخلية لتحسين قابلية القراءة والصيانة دون تغيير سلوكه الخارجي"
    },
    {
      term_en: "Equivalence Partitioning",
      term_ar: "تجزئة فئات التكافؤ",
      importance: 2,
      kind: "phrase",
      category: "Testing",
      ref: "L6-S020",
      context: "تقسيم مدخلات البرنامج إلى فئات بيانات متماثلة واختيار عنصر ممثل واحد من كل فئة"
    },
    {
      term_en: "Technical Debt",
      term_ar: "الدين التقني في التصميم",
      importance: 3,
      kind: "phrase",
      category: "Architecture",
      ref: "L7-S015",
      context: "التكلفة الضمنية للإصلاحات وإعادة العمل الناتجة عن اختيار حل سريع بدلاً من الحل الهندسي الأمثل"
    },
    {
      term_en: "Mutation Testing",
      term_ar: "اختبار الطفرات البرمجية",
      importance: 3,
      kind: "phrase",
      category: "Testing",
      ref: "L6-S035",
      context: "إدخال أخطاء متعمدة (طفرات) في الكود لقياس قدرة حالات الاختبار على اكتشافها وقتلها"
    }
  ],
  pm: [
    {
      term_en: "Project",
      term_ar: "المشروع",
      importance: 1,
      kind: "word",
      category: "Foundations",
      ref: "L1-S005",
      context: "جهد مؤقت يُبذل لإنشاء منتج أو خدمة أو نتيجة فريدة وتقديم قيمة ملموسة للمستفيدين"
    },
    {
      term_en: "Progressive Elaboration",
      term_ar: "التفصيل التدريجي",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S006",
      context: "تزايد وضوح وتفصيل المتطلبات والخطط والتقديرات تدريجياً مع تقدم المشروع وتوفر المعلومات"
    },
    {
      term_en: "Project vs Operations",
      term_ar: "المشروع مقابل العمل التشغيلي",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S008",
      context: "المشروع مؤقت وفريد يُحدث التغيير ثم ينتهي، بينما التشغيل مستمر ومتكرر يحافظ على سير العمل"
    },
    {
      term_en: "Project Management",
      term_ar: "إدارة المشاريع",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S009",
      context: "تطبيق المعرفة والمهارات والأدوات والتقنيات على أنشطة المشروع لتحقيق متطلباته وتقديم قيمة مستدامة"
    },
    {
      term_en: "Triple Constraint",
      term_ar: "مثلث القيود الثلاثية",
      importance: 1,
      kind: "phrase",
      category: "Foundations",
      ref: "L1-S010",
      context: "إطار التوازن المركزي بين النطاق (Scope) والوقت (Schedule) والتكلفة (Cost) حول هدف الجودة والقيمة"
    },
    {
      term_en: "Value Delivery System",
      term_ar: "نظام تقديم القيمة",
      importance: 1,
      kind: "phrase",
      category: "Value",
      ref: "L1-S013",
      context: "منظومة استراتيجية خماسية تتدفق فيها التوجهات من الاستراتيجية إلى المحافظ والبرامج والمشاريع فالتشغيل"
    },
    {
      term_en: "Portfolio vs Program vs Project",
      term_ar: "المحفظة مقابل البرنامج مقابل المشروع",
      importance: 1,
      kind: "phrase",
      category: "Governance",
      ref: "L1-S014",
      context: "المحفظة تختار الاستثمارات الاستراتيجية، والبرنامج ينسق مشاريع مترابطة وظيفياً، والمشروع ينجز مخرجاً محدداً"
    },
    {
      term_en: "Value Chain (Outputs -> Outcomes -> Benefits -> Value)",
      term_ar: "سلسلة القيمة الرباعية",
      importance: 1,
      kind: "phrase",
      category: "Value",
      ref: "L1-S017",
      context: "المخرجات تسليمات تقنية مباشرة، تتحول بالاستخدام إلى نتائج سلوكية، فتولّد فوائد قابلة للقياس، فتثمر قيمة صافية"
    },
    {
      term_en: "Enterprise Environmental Factors (EEF)",
      term_ar: "العوامل البيئية للمشروع (EEF)",
      importance: 1,
      kind: "phrase",
      category: "Environment",
      ref: "L1-S020",
      context: "ظروف داخلية وخارجية تحيط بالمشروع وتؤثر فيه أو تقيده ولا تخضع للسيطرة المباشرة لفريق المشروع"
    },
    {
      term_en: "Organizational Process Assets (OPA)",
      term_ar: "الأصول العملياتية للمنظمة (OPA)",
      importance: 1,
      kind: "phrase",
      category: "Environment",
      ref: "L1-S022",
      context: "الخطط والسياسات والإجراءات والقوالب المعيارية وقواعد المعرفة والدروس المستفادة التاريخية للمنظمة"
    },
    {
      term_en: "Tailoring",
      term_ar: "التكييف والمواءمة المنهجية",
      importance: 1,
      kind: "word",
      category: "Methodology",
      ref: "L1-S026",
      context: "المواءمة الواعية للعمليات والممارسات في أربع خطوات (اعرف سياقك، اختر ما يناسب، راجع، حسّن)"
    },
    {
      term_en: "PMBOK 8 Architecture (6-7-5-40)",
      term_ar: "الهيكل الرباعي للإصدار الثامن (6-7-5-40)",
      importance: 1,
      kind: "phrase",
      category: "Architecture",
      ref: "L1-S028",
      context: "6 مبادئ توجيهية (لماذا)، 7 مجالات أداء (ماذا)، 5 مجالات تركيز، و40 عملية إدارية (كيف ومتى)"
    },
    {
      term_en: "Systems View",
      term_ar: "تبني نظرة شمولية للمنظومة",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S004",
      context: "رؤية المشروع كعنصر داخل نظام كلي يتفاعل مع بيئته وتجنب التحسين المحلي الضار بالمنظومة"
    },
    {
      term_en: "Focus on Value",
      term_ar: "التركيز الدائم على القيمة",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S008",
      context: "توجيه كافة أنشطة وقرارات المشروع نحو تحقيق الفوائد؛ فالقيمة هي الغاية والمخرجات وسيلة"
    },
    {
      term_en: "Embed Quality",
      term_ar: "تضمين الجودة في العمليات",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S011",
      context: "بناء الجودة في صلب العمليات بالوقاية والتحقق المستمر بدلاً من التفتيش العلاجي المتأخر"
    },
    {
      term_en: "Lead with Accountability",
      term_ar: "القيادة بمساءلة ونزاهة",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S015",
      context: "تحديد ملكية القرارات والشفافية التامة في نقل الحقائق وتطبيق مصفوفة RACI دون إبهام"
    },
    {
      term_en: "Integrate Sustainability",
      term_ar: "دمج الاستدامة الشاملة",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S019",
      context: "مراعاة الأثر البيئي والاجتماعي والاقتصادي ودورة حياة المنتج الكاملة لتقليل البصمة الكربونية"
    },
    {
      term_en: "Build Empowered Teams",
      term_ar: "بناء فرق ممكنة ومسؤولة",
      importance: 1,
      kind: "phrase",
      category: "Principles",
      ref: "L2-S023",
      context: "توفير الأمان النفسي وتفويض الصلاحيات الفنية وتشجيع التنظيم الذاتي ونبذ الرقابة الخانقة"
    },
    {
      term_en: "Project Management Office (PMO)",
      term_ar: "مكتب إدارة المشاريع (PMO)",
      importance: 2,
      kind: "phrase",
      category: "Governance",
      ref: "L1-S016",
      context: "هيكل تنظيمي يوحد معايير الحوكمة ويدرب الفرق ويدير الموارد المشتركة ولوحات متابعة الإدارة العليا"
    },
    {
      term_en: "Stakeholders",
      term_ar: "أصحاب المصلحة والمعنيون",
      importance: 2,
      kind: "word",
      category: "Environment",
      ref: "L1-S021",
      context: "كل فرد أو جهة تؤثر في المشروع أو تتأثر به إيجاباً أو سلباً، ويشمل الراعي والعميل والفريق والمعارضين"
    },
    {
      term_en: "Development Approaches",
      term_ar: "مناهج التطوير الخمسة",
      importance: 2,
      kind: "phrase",
      category: "Life Cycle",
      ref: "L1-S023",
      context: "التنبؤي (شلالي)، التكراري (تعلم)، التزايدي (دفعات)، التكيفي (رشيق)، والهجين (مزج مدروس)"
    },
    {
      term_en: "Project Life Cycle Phases",
      term_ar: "مراحل دورة حياة المشروع الأربع",
      importance: 2,
      kind: "phrase",
      category: "Life Cycle",
      ref: "L1-S024",
      context: "البدء (ميثاق المشروع)، التنظيم والتحضير (خطة المشروع)، تنفيذ العمل (التسليمات)، والإغلاق (الأرشفة)"
    },
    {
      term_en: "Life Cycle Curves (Risk vs Cost of Change)",
      term_ar: "منحنيات المخاطر وتكلفة التغيير",
      importance: 2,
      kind: "phrase",
      category: "Life Cycle",
      ref: "L1-S025",
      context: "المخاطر وعدم اليقين في أعلى مستوياتها عند البداية وتنخفض تدريجياً، بينما تكلفة التغيير منخفضة في البداية وتتصاعد بحدة في النهاية"
    },
    {
      term_en: "Performance Domains (7 Domains)",
      term_ar: "مجالات الأداء السبعة في PMBOK 8",
      importance: 2,
      kind: "phrase",
      category: "Architecture",
      ref: "L1-S029",
      context: "الحوكمة، النطاق، الجدول الزمني، التمويل، أصحاب المصلحة، الموارد، والمخاطر (بعد دمج الجودة والتواصل والمشتريات)"
    },
    {
      term_en: "Focus Areas (5 Process Groups)",
      term_ar: "مجالات التركيز الخمسة",
      importance: 2,
      kind: "phrase",
      category: "Architecture",
      ref: "L1-S030",
      context: "المسمى المحدث لمجموعات العمليات الخمس: البدء، التخطيط، التنفيذ، الرصد والتحكم، والإغلاق"
    },
    {
      term_en: "RACI Matrix",
      term_ar: "مصفوفة تحديد المسؤوليات (RACI)",
      importance: 2,
      kind: "phrase",
      category: "Accountability",
      ref: "L2-S017",
      context: "أداة تعيين الأدوار: Responsible (المنفذ)، Accountable (المسؤول)، Consulted (المستشار)، Informed (المبلّغ)"
    },
    {
      term_en: "Psychological Safety",
      term_ar: "الأمان النفسي للفريق",
      importance: 2,
      kind: "phrase",
      category: "Teams",
      ref: "L2-S024",
      context: "مناخ ثقة متبادلة يجرؤ فيه أعضاء الفريق على طرح الأسئلة والاعتراف بالأخطاء دون خوف"
    },
    {
      term_en: "Scope Creep",
      term_ar: "زحف النطاق العشوائي",
      importance: 3,
      kind: "phrase",
      category: "Scope",
      ref: "L1-S010",
      context: "التوسع غير المضبوط في متطلبات أو ميزات المشروع دون تعديل مقابل في الجدول أو الميزانية"
    },
    {
      term_en: "Emerging Trends (AI, PMO, Procurement)",
      term_ar: "المواضيع الناشئة في PMBOK 8",
      importance: 3,
      kind: "phrase",
      category: "Architecture",
      ref: "L1-S031",
      context: "توظيف الذكاء الاصطناعي في التقديرات والمخاطر، وتطور PMO شريكاً استراتيجياً، ومرونة عقود المشتريات"
    },
    {
      term_en: "Triple Bottom Line",
      term_ar: "المحصلة الثلاثية للاستدامة",
      importance: 3,
      kind: "phrase",
      category: "Sustainability",
      ref: "L2-S019",
      context: "إطار تقييم يقيس نجاح المشروع عبر ثلاثة أبعاد: الكوكب (البيئة)، الناس (المجتمع)، والربح (الاقتصاد)"
    }
  ]
};

function filterCleanGlossary(rawMap) {
  if (!rawMap || typeof rawMap !== "object") return {};
  const cleaned = {};
  for (const [key, val] of Object.entries(rawMap)) {
    const k = key.trim().toLowerCase();
    if (!k || k.length < 2) continue;
    if (k.includes("'") || k.includes('"') || /^[a-z]-[a-z0-9\-]*$/i.test(k) || /^[a-z][0-9]+$/i.test(k)) continue;
    if (/^(.)\1+$/.test(k) || /^[ab01]+$/.test(k) || /^a+[s0-9]*b+$/.test(k)) continue;
    if (GLOSSARY_STOP_WORDS.has(k)) continue;
    cleaned[key] = val;
  }
  return cleaned;
}

function buildGlossary(def, data) {
  const curated = CURATED_SUBJECT_GLOSSARIES[def.code] || [];
  const rawWords = filterCleanGlossary(data.glossary);
  const rawPhrases = filterCleanGlossary(data.phrases);

  // إذا لم يتوفر معجم خاص ولم تتوفر مفردات منتقاة، لا نعيد فارغاً إذا وُجدت مفردات نخبية
  if (!curated.length && !Object.keys(rawWords).length) return undefined;

  return {
    title_ar: `معجم ${def.name_ar} ثنائي اللغة ونظام الأهمية الثلاثي`,
    sub_ar: "مصطلحات منتقاة ومصنفة بنظام الأهمية الثلاثي (حتمي، داعم، تكميلي) وفق السلايدات والامتحانات الرسمية.",
    words: rawWords,
    phrases: rawPhrases,
    curated_items: curated,
    items: curated
  };
}

function buildDefinitions(data) {
  if (!data.definitions || !Array.isArray(data.definitions.items)) return undefined;
  return {
    title_ar: data.definitions.title_ar || "بنك التعاريف والمصطلحات",
    sub_ar: data.definitions.sub_ar || "",
    items: data.definitions.items
  };
}

function toPatternCase(item) {
  return {
    m: item.m || "",
    n: Number(item.n || 0),
    q: item.q || "",
    q_ar: item.q_ar || "",
    ans: item.ans || "",
    ans_ar: item.ans_ar || "",
    ans_letter: item.ans_letter,
    note: item.note || "",
    trap_type: item.trap_type,
    trigger_word: item.trigger_word
  };
}

function buildPatterns(data) {
  const raw = data.patterns;
  if (!raw) return undefined;
  if (Array.isArray(raw.rules) && raw.rules.length > 0) {
    return raw;
  }

  const rules = [
    {
      id: "r1",
      title: "قاعدة الكلمات المطلقة والحسم الفوري (True/False)",
      subtitle: "أكبر مكسب في أسئلة الصح والخطأ",
      rule:
        "إذا احتوى نص السؤال على كلمة مطلقة (always, only, exclusively, proves, guaranteed) أو ادعاء نمطي باطل مثل «p-value = احتمال صحة فرضية العدم» فالإجابة False مباشرة. وإذا خلا السؤال من هذه الكلمات فالأصل True.",
      trigger: "always · only · exclusively · proves · guaranteed · true",
      total: raw.r1?.total,
      accuracy: raw.r1?.accuracy,
      cases: (raw.r1?.traps || []).map(toPatternCase),
      exceptions: (raw.r1?.exceptions || []).map(toPatternCase)
    },
    {
      id: "r2",
      title: "خريطة مقاييس القياس ومقاييس النزعة المركزية",
      subtitle: "Nominal / Ordinal / Interval / Ratio",
      rule:
        "Nominal ← Mode، Ordinal ← Median، Interval و Ratio ← Mean. احفظ الاستثناءات الرسمية للبنك ولا تعمم القاعدة على كل صياغة.",
      trigger: "nominal scale · ordinal scale · interval scale · ratio scale · central tendency",
      total: raw.r2?.total,
      cases: (raw.r2?.cases || []).map(toPatternCase),
      exceptions: (raw.r2?.exceptions || []).map(toPatternCase)
    },
    {
      id: "r3",
      title: "مصيدة All of the above",
      subtitle: "متى تكون صحيحة ومتى تكون مشتتاً خادعاً",
      rule:
        "«All of the above» صحيحة فقط عندما تكون كل العناصر المذكورة مكتملة وصحيحة. إذا كان أحد العناصر ناقصاً أو خارج السياق فهي مشتت خادع، وعندها اقرأ الخيارات الأخرى بدقة.",
      trigger: "All of the above · All the above · Both of the above",
      total: raw.r3?.total,
      accuracy: raw.r3?.accuracyWithOf,
      cases: (raw.r3?.cases || []).map(toPatternCase),
      exceptions: (raw.r3?.exceptions || []).map(toPatternCase)
    },
    {
      id: "r4",
      title: "إشارة الخيار الأطول",
      subtitle: "مؤشر مساعد لا قاعدة مطلقة",
      rule:
        "في بنك المنهجية يميل الخيار الصحيح إلى أن يكون الأطول والأكثر تفصيلاً. استخدم هذا كمؤشر ترجيح فقط بعد استبعاد المشتتات، ولا تعتمد عليه منفرداً.",
      trigger: "اختر أطول خيار بعد التحقق من المضمون",
      total: raw.r4?.total,
      cases: (raw.r4?.cases || []).map(toPatternCase),
      exceptions: (raw.r4?.exceptions || []).map(toPatternCase)
    },
    {
      id: "r5",
      title: "خريطة الكلمات المحفزة (Trigger Map)",
      subtitle: `${Object.keys(raw.r5 || {}).length} نمطاً متكرراً`,
      rule:
        "كل كلمة محفزة في السؤال تقود إلى مفهوم محدد. اربط الكلمة بالمفهوم مباشرة بدل قراءة كل الخيارات قراءة كاملة.",
      trigger: "first step · research gap · sampling frame · thematic analysis · validity · reliability",
      total: Object.values(raw.r5 || {}).length,
      cases: Object.values(raw.r5 || {})
        .flatMap((rule) => [...(rule.examples || []), ...(rule.tf || [])])
        .map(toPatternCase)
        .slice(0, 120),
      exceptions: Object.values(raw.r5 || {})
        .flatMap((rule) => rule.exceptions || [])
        .map(toPatternCase)
    },
    {
      id: "r6",
      title: "توزيع الحروف وميل البنك",
      subtitle: "إحصاء لا يُغني عن المعرفة",
      rule:
        "يظهر البنك ميلاً نحو الخيارين C و D. لا تخمن اعتماداً على الحرف وحده، لكنه مؤشر مساعد عند الاستبعاد الكامل لخيارين.",
      trigger: "C · D",
      total: (raw.r6?.dist || []).reduce((sum, item) => sum + (item.total || 0), 0),
      cases: (raw.r6?.exceptions || []).map(toPatternCase)
    },
    {
      id: "r7",
      title: "الاستثناءات التي لا تتبع أي نمط",
      subtitle: "احفظها كما هي",
      rule:
        "هذه الأسئلة كسرت كل القواعد الإحصائية السابقة. راجعها منفردة قبل الاختبار، فهي الأكثر خطراً لأنها تخالف الحدس.",
      trigger: "مراجعة فردية",
      cases: (Array.isArray(raw.r7) ? raw.r7 : Object.values(raw.r7 || {})).map(toPatternCase)
    }
  ];

  return {
    title_ar: "مختبر أنماط الحل وحسم الاختيارات",
    sub_ar: "قواعد مستخرجة من تحليل كامل لبنك الأسئلة الرسمي، مع نسبة دقة كل قاعدة واستثناءاتها.",
    rules
  };
}

function buildLab(def) {
  if (!def.has_lab) return undefined;
  const labRoot = path.join(ROOT, "Sec_Lab_Viewer");
  const labDataDir = path.join(labRoot, "data");
  if (!fs.existsSync(labDataDir)) return undefined;

  const index = ["meta", "config", "L1_ar", "L1_ex", "L2_ar", "L2_ex", "L3_ar", "L3_ex", "L4_ar", "L4_ex", "L5_ar", "L5_ex", "L6_ar", "L6_ex", "L7_ar", "L7_ex", "L8_ar", "L8_ex"];
  const window = loadWindow(index.map((name) => path.join(labDataDir, `${name}.js`)));
  const meta = window.TOC_META || { lectures: [] };
  const config = window.TOC_CONFIG || {};
  const ar = window.TOC_AR || {};
  const ex = window.TOC_EX || {};
  const sessions = [];
  const slides = [];

  (meta.lectures || []).forEach((lecture, indexValue) => {
    sessions.push({
      id: lecture.id,
      title_ar: lecture.ar || `الجلسة ${indexValue + 1}`,
      title_en: lecture.en || lecture.id,
      slides_count: (lecture.slides || []).length || lecture.count || 0
    });
    (lecture.slides || []).forEach((slide) => {
      const slideNum = Number(slide.n);
      const ref = `${lecture.id}-S${String(slideNum).padStart(3, "0")}`;
      const arEntry = (ar[lecture.id] || {})[ref];
      const contentAr = Array.isArray(arEntry?.ar) ? arEntry.ar.join("\n") : (arEntry?.ar || "");
      slides.push({
        subject_code: "sec",
        lecture_id: lecture.id,
        slide_num: slideNum,
        ref,
        title: slide.t || ref,
        image_url: resolveSlideAssetUrl("sec", lecture.id, slideNum, true),
        content_ar: contentAr,
        content_en: slide.t || "",
        notes_ar: (ex[lecture.id] || {})[ref] || arEntry?.explain || ""
      });
    });
  });

  return {
    title_ar: "ملحق معمل أمن المعلومات",
    sub_ar:
      "مساحة معزولة تماماً عن النظري: سلايدات المعمل وجلساته العملية فقط، دون أن تزاحم مراجعة الاختبار النهائي النظري.",
    professor_name: config.teachers || "",
    external_url: def.lab_url || "",
    sessions,
    slides
  };
}

function copySlides(sourceDir, targetCode, lab = false) {
  if (!fs.existsSync(sourceDir)) return 0;
  let count = 0;
  const lectureDirs = fs.readdirSync(sourceDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  for (const lectureEntry of lectureDirs) {
    const lectureDir = path.join(sourceDir, lectureEntry.name);
    const targetDir = path.join(PUBLIC_DIR, "slides", targetCode, lab ? "lab" : "", lectureEntry.name);
    fs.mkdirSync(targetDir, { recursive: true });
    const files = fs.readdirSync(lectureDir).filter((name) => /\.(png|jpg|jpeg|webp)$/i.test(name));
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      const match = file.match(/S(\d+)\.[a-z]+$/i);
      const baseName = match ? `slide_${Number(match[1])}` : path.basename(file, path.extname(file));
      // لا تنسخ PNG/JPG قديمة إذا كانت النسخة الخفيفة WebP موجودة بالفعل في public/slides
      if (ext !== ".webp" && fs.existsSync(path.join(targetDir, `${baseName}.webp`))) {
        continue;
      }
      const targetName = `${baseName}${ext}`;
      fs.copyFileSync(path.join(lectureDir, file), path.join(targetDir, targetName));
      count += 1;
    }
  }
  return count;
}

function stampTwinGroups(questions, subjectCode) {
  if (!Array.isArray(questions) || questions.length === 0) return false;
  const textFreq = new Map();
  for (const q of questions) {
    const norm = normalizeText(q.question_en || q.question_ar || "");
    if (norm.length > 15) textFreq.set(norm, (textFreq.get(norm) || 0) + 1);
  }
  const twinGroups = new Map();
  let twinCounter = 1;
  let changed = false;
  for (const q of questions) {
    const norm = normalizeText(q.question_en || q.question_ar || "");
    if (norm.length > 15 && (textFreq.get(norm) || 0) > 1) {
      if (!twinGroups.has(norm)) twinGroups.set(norm, `twin_${subjectCode}_${twinCounter++}`);
      const nextId = twinGroups.get(norm);
      if (q.twin_group_id !== nextId) {
        q.twin_group_id = nextId;
        changed = true;
      }
    } else if (q.twin_group_id) {
      delete q.twin_group_id;
      changed = true;
    }
  }
  return changed;
}

function buildSubject(def) {
  const dataDir = def.dir ? path.join(ROOT, def.dir, "data") : "";
  if (!dataDir || !fs.existsSync(dataDir)) {
    const existingBundlePath = path.join(PUBLIC_DIR, "data", def.code, "bundle.json");
    if (fs.existsSync(existingBundlePath)) {
      console.log(`[Build] ${def.code}: source dir not found, syncing pre-built bundle.json metadata`);
      const existing = JSON.parse(fs.readFileSync(existingBundlePath, "utf-8"));
      let dirty = false;

      if (Array.isArray(existing.questions) && existing.questions.length > 0) {
        if (stampTwinGroups(existing.questions, def.code)) dirty = true;
        if (existing.questions.some((q) => typeof q.similarity_order !== "number")) {
          stampSimilarityOrder(existing.questions);
          dirty = true;
        }
      }

      const lecturesLen = Array.isArray(existing.lectures) ? existing.lectures.length : 0;
      const questionsLen = Array.isArray(existing.questions) ? existing.questions.length : 0;
      const tablesLen = Array.isArray(existing.tables) ? existing.tables.length : 0;
      const slidesLen = Array.isArray(existing.slides) ? existing.slides.length : 0;
      const resolvedArOnly = Boolean(
        def.arabicOnly || def.arabic_only || existing.meta?.arabic_only || def.source_language === "ar"
      );
      const resolvedTrack = def.track || existing.meta?.track;
      const resolvedParent = def.parent_subject_code || existing.meta?.parent_subject_code;
      const syncedMeta = {
        ...existing.meta,
        code: def.code,
        name_ar: def.name_ar || existing.meta?.name_ar,
        name_en: def.name_en || existing.meta?.name_en,
        term: def.term ?? existing.meta?.term ?? 2,
        professor_name: def.professor_name || existing.meta?.professor_name || "",
        accent_color: def.accent_color || existing.meta?.accent_color || "#f5b13d",
        icon_name: def.icon_name || existing.meta?.icon_name || "slides",
        ...(resolvedTrack ? { track: resolvedTrack } : {}),
        ...(resolvedParent ? { parent_subject_code: resolvedParent } : {}),
        is_active: true,
        arabic_only: resolvedArOnly,
        ...(def.source_language || existing.meta?.source_language
          ? { source_language: def.source_language || existing.meta?.source_language }
          : {}),
        page_layout: def.page_layout || existing.meta?.page_layout || "slides",
        lectures_count: lecturesLen,
        questions_count: questionsLen,
        tables_count: tablesLen,
        bundle_version: BUNDLE_VERSION,
        has_lab: Boolean(existing.lab?.slides?.length || def.has_lab),
        ...(def.lab_url ? { lab_url: def.lab_url } : {}),
        ...(def.lab_title ? { lab_title: def.lab_title } : {}),
        data_status:
          questionsLen > 0 && slidesLen > 0
            ? "full"
            : resolvedTrack === "practical"
              ? "practical-only"
              : "theory-only"
      };

      if (JSON.stringify(existing.meta) !== JSON.stringify(syncedMeta)) {
        existing.meta = syncedMeta;
        dirty = true;
      }
      if (dirty) {
        fs.writeFileSync(existingBundlePath, JSON.stringify(existing), "utf-8");
      }
      return existing.meta;
    }
    throw new Error(
      `[Build] ${def.code}: neither upstream viewer dir (${dataDir}) nor pre-built bundle (${existingBundlePath}) exists.`
    );
  }
  const data = loadSubjectData(def);
  console.log(`[Debug] ${def.code} models=${data.models?.length} lectures=${data.meta?.lectures?.length} arKeys=${Object.keys(data.ar || {}).length}`);
  const isArabicOnly = Boolean(
    def.arabicOnly ||
      def.arabic_only ||
      def.source_language === "ar" ||
      data.config?.arabicOnly ||
      data.config?.arabic_only
  );
  const warnings = [];
  const { questions, models } = buildQuestions(def, data, warnings);
  const { slides, lectures } = buildSlides(def, data);
  const tables = buildTables(data.tables);
  const summary = buildSummary(data.summary);
  const glossary = isArabicOnly ? undefined : buildGlossary(def, data);
  const definitions = buildDefinitions(data);
  const patterns = buildPatterns(data);
  const emergency = buildEmergency(data.emergency, patterns, def);
  const lab = buildLab(def);

  const bundle = {
    meta: {
      code: def.code,
      name_ar: def.name_ar,
      name_en: def.name_en,
      term: def.term,
      professor_name: def.professor_name,
      accent_color: def.accent_color,
      icon_name: def.icon_name,
      ...(def.track ? { track: def.track } : {}),
      ...(def.parent_subject_code ? { parent_subject_code: def.parent_subject_code } : {}),
      is_active: true,
      arabic_only: isArabicOnly,
      ...(def.source_language ? { source_language: def.source_language } : {}),
      page_layout: def.page_layout || "slides",
      lectures_count: lectures.length,
      questions_count: questions.length,
      tables_count: tables.length,
      bundle_version: BUNDLE_VERSION,
      has_lab: Boolean(lab),
      lab_url: def.lab_url,
      lab_title: def.lab_title,
      data_status:
        questions.length > 0 && slides.length > 0
          ? "full"
          : def.track === "practical"
            ? "practical-only"
            : "theory-only"
    },
    lectures,
    slides,
    emergency,
    tables,
    summary,
    glossary,
    definitions,
    patterns,
    lab,
    question_models: models,
    questions
  };

  const outDir = path.join(PUBLIC_DIR, "data", def.code);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "bundle.json"), JSON.stringify(bundle), "utf-8");

  const imageCount =
    slides.length > 0 && def.dir ? copySlides(path.join(ROOT, def.dir, "slides"), def.code) : 0;
  if (def.has_lab) copySlides(path.join(ROOT, "Sec_Viewer", "slides_labs"), def.code, true);

  console.log(
    `[Build] ${def.code.toUpperCase()}: ${lectures.length} lectures, ${slides.length} slides (${imageCount} images), ` +
      `${questions.length} questions, ${tables.length} tables, summary=${Boolean(summary)}, emergency=${Boolean(emergency)}, ` +
      `glossary=${Boolean(glossary)}, definitions=${Boolean(definitions)}, patterns=${Boolean(patterns)}, lab=${Boolean(lab)}`
  );
  if (warnings.length) {
    console.log(`[Build] ${def.code}: ${warnings.length} skipped questions`);
    if (warnings.length <= 5) warnings.forEach((warning) => console.log(`  - ${warning}`));
  }
  return bundle.meta;
}

const subjectMetas = Object.values(SUBJECTS).map(buildSubject);

const subjectsPath = path.join(PUBLIC_DIR, "data", "subjects.json");
fs.writeFileSync(subjectsPath, JSON.stringify(subjectMetas, null, 2), "utf-8");
console.log(`[Build] subjects.json updated with ${subjectMetas.length} subjects. Bundle version ${BUNDLE_VERSION}.`);




