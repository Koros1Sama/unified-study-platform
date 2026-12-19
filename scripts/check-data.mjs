// ==============================================================================
// المنصة التعليمية الموحدة — بوابة فحص سلامة البيانات والصور (CI Data Gate)
// Verifies subjects.json, all bundles, unique question IDs, answer bounds,
// slide/lab image existence on disk, page_layout validity, and XSS safety.
// ==============================================================================

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const SUBJECTS_PATH = path.join(PUBLIC_DIR, "data", "subjects.json");

const errors = [];
const stats = [];

const UNSAFE_HTML_CHECKS = [
  { label: "<script>", re: /<\s*script\b/i },
  { label: "<iframe>", re: /<\s*iframe\b/i },
  { label: "<object>", re: /<\s*object\b/i },
  { label: "<embed>", re: /<\s*embed\b/i },
  { label: "<style>", re: /<\s*style\b/i },
  { label: "<link>", re: /<\s*link\b/i },
  { label: "<meta>", re: /<\s*meta\b/i },
  { label: "<base>", re: /<\s*base\b/i },
  { label: "<form>", re: /<\s*form\b/i },
  { label: "<svg>", re: /<\s*svg\b/i },
  { label: "inline event handler (on*=)", re: /<[^<>]*(?:\s|\/)on[a-z]+\s*=/i },
  { label: "javascript: URI", re: /\bjavascript\s*:/i },
  { label: "vbscript: URI", re: /\bvbscript\s*:/i },
  { label: "data:text/html URI", re: /data\s*:\s*text\/html/i }
];

function checkImageExists(relUrl, label) {
  if (!relUrl) return;
  if (/^(https?:|\/\/|data:|blob:)/i.test(String(relUrl))) return;
  const cleaned = String(relUrl).replace(/^\/+/, "");
  const fullPath = path.join(PUBLIC_DIR, cleaned);
  if (!fs.existsSync(fullPath)) {
    errors.push(`[Missing Image] ${label}: ${relUrl}`);
  }
}

function main() {
  if (!fs.existsSync(SUBJECTS_PATH)) {
    console.error("FATAL: public/data/subjects.json not found.");
    process.exit(1);
  }

  let subjects;
  try {
    subjects = JSON.parse(fs.readFileSync(SUBJECTS_PATH, "utf-8"));
  } catch (err) {
    console.error("FATAL: Invalid JSON in public/data/subjects.json:", err.message);
    process.exit(1);
  }

  if (!Array.isArray(subjects) || subjects.length === 0) {
    errors.push("subjects.json must be a non-empty array.");
  }

  const seenSubjectCodes = new Set();

  for (const subj of subjects) {
    if (!subj.code) {
      errors.push("Subject entry missing 'code'.");
      continue;
    }
    if (seenSubjectCodes.has(subj.code)) {
      errors.push(`Duplicate subject code in subjects.json: ${subj.code}`);
    }
    seenSubjectCodes.add(subj.code);

    if (subj.page_layout && !["slides", "book"].includes(subj.page_layout)) {
      errors.push(`[${subj.code}] Invalid page_layout: ${subj.page_layout}`);
    }
    if (subj.track && !["theory", "practical"].includes(subj.track)) {
      errors.push(`[${subj.code}] Invalid track: ${subj.track}`);
    }
    if (subj.parent_subject_code) {
      if (subj.parent_subject_code === subj.code) {
        errors.push(`[${subj.code}] parent_subject_code cannot reference itself`);
      } else if (!subjects.some((s) => s.code === subj.parent_subject_code)) {
        errors.push(
          `[${subj.code}] parent_subject_code="${subj.parent_subject_code}" not found in subjects.json`
        );
      }
    }

    const bundlePath = path.join(PUBLIC_DIR, "data", subj.code, "bundle.json");
    if (!fs.existsSync(bundlePath)) {
      errors.push(`[${subj.code}] Missing bundle.json at ${bundlePath}`);
      continue;
    }

    const rawText = fs.readFileSync(bundlePath, "utf-8");
    for (const check of UNSAFE_HTML_CHECKS) {
      if (check.re.test(rawText)) {
        errors.push(`[${subj.code}] Unsafe HTML (${check.label}) detected in bundle.json`);
      }
    }

    let bundle;
    try {
      bundle = JSON.parse(rawText);
    } catch (err) {
      errors.push(`[${subj.code}] Invalid JSON in bundle.json: ${err.message}`);
      continue;
    }

    if (bundle.meta?.code !== subj.code) {
      errors.push(`[${subj.code}] bundle.meta.code mismatch (${bundle.meta?.code})`);
    }
    if (bundle.meta?.bundle_version !== subj.bundle_version) {
      errors.push(
        `[${subj.code}] bundle_version mismatch: subjects.json=${subj.bundle_version} vs bundle.json=${bundle.meta?.bundle_version}`
      );
    }

    const lectures = Array.isArray(bundle.lectures) ? bundle.lectures : [];
    const tables = Array.isArray(bundle.tables) ? bundle.tables : [];
    const models = Array.isArray(bundle.question_models) ? bundle.question_models : [];
    const questions = Array.isArray(bundle.questions) ? bundle.questions : [];

    // 0. Validate subjects.json metadata count parity
    if (typeof subj.lectures_count === "number" && subj.lectures_count !== lectures.length) {
      errors.push(
        `[${subj.code}] lectures_count mismatch: subjects.json=${subj.lectures_count} vs bundle.json=${lectures.length}`
      );
    }
    if (typeof subj.questions_count === "number" && subj.questions_count !== questions.length) {
      errors.push(
        `[${subj.code}] questions_count mismatch: subjects.json=${subj.questions_count} vs bundle.json=${questions.length}`
      );
    }
    if (typeof subj.tables_count === "number" && subj.tables_count !== tables.length) {
      errors.push(
        `[${subj.code}] tables_count mismatch: subjects.json=${subj.tables_count} vs bundle.json=${tables.length}`
      );
    }

    // 1. Validate question_models and questions
    const modelIds = new Set();
    for (const m of models) {
      if (!m?.id) {
        errors.push(`[${subj.code}] Question model missing id`);
        continue;
      }
      if (modelIds.has(m.id)) {
        errors.push(`[${subj.code}] Duplicate question model id: ${m.id}`);
      }
      modelIds.add(m.id);
    }

    const seenQIds = new Set();
    for (const q of questions) {
      if (!q.id) {
        errors.push(`[${subj.code}] Question missing id`);
        continue;
      }
      if (seenQIds.has(q.id)) {
        errors.push(`[${subj.code}] Duplicate question id: ${q.id}`);
      }
      seenQIds.add(q.id);

      if (!q.model_id || (modelIds.size > 0 && !modelIds.has(q.model_id))) {
        errors.push(
          `[${subj.code}] Question ${q.id} references unknown model_id="${q.model_id}"`
        );
      }

      if (q.image_url) {
        checkImageExists(q.image_url, `${subj.code} question ${q.id}`);
      }

      if (q.type !== "essay") {
        const opts = Array.isArray(q.options_en) ? q.options_en : [];
        if (opts.length < 2) {
          errors.push(`[${subj.code}] Question ${q.id} has fewer than 2 options`);
        }
        if (
          typeof q.correct_answer !== "number" ||
          q.correct_answer < 0 ||
          q.correct_answer >= opts.length
        ) {
          errors.push(
            `[${subj.code}] Question ${q.id} has out-of-bounds correct_answer=${q.correct_answer} (options=${opts.length})`
          );
        }
      }
    }

    // 2. Validate explanatory tables (imps alignment & bounds)
    for (const tbl of tables) {
      const rows = Array.isArray(tbl.rows) ? tbl.rows : [];
      if (!Array.isArray(tbl.imps) || tbl.imps.length !== rows.length) {
        errors.push(
          `[${subj.code}] Table ${tbl.id || "(no id)"} imps length mismatch: imps=${Array.isArray(tbl.imps) ? tbl.imps.length : "missing"} vs rows=${rows.length}`
        );
      } else {
        const invalidImp = tbl.imps.find(
          (val) => typeof val !== "number" || !Number.isFinite(val) || val < 1 || val > 5
        );
        if (invalidImp !== undefined) {
          errors.push(
            `[${subj.code}] Table ${tbl.id || "(no id)"} has out-of-range imp value: ${invalidImp}`
          );
        }
      }
    }

    // 3. Validate slide images
    const slides = Array.isArray(bundle.slides) ? bundle.slides : [];
    for (const s of slides) {
      checkImageExists(s.image_url, `${subj.code} slide ${s.ref}`);
    }

    // 4. Validate lab slide images
    const labSlides = Array.isArray(bundle.lab?.slides) ? bundle.lab.slides : [];
    for (const ls of labSlides) {
      checkImageExists(ls.image_url, `${subj.code} lab ${ls.ref}`);
    }

    // 5. Validate whiteboard photos
    const boardPhotos = Array.isArray(bundle.boards?.photos) ? bundle.boards.photos : [];
    for (const bp of boardPhotos) {
      checkImageExists(bp.image_url, `${subj.code} board ${bp.id || bp.msg_id}`);
    }

    stats.push(
      `  ✓ ${subj.code.toUpperCase().padEnd(8)} | track=${(subj.track || "theory").padEnd(9)} | layout=${(subj.page_layout || "slides").padEnd(6)} | v${subj.bundle_version} | slides=${String(slides.length).padStart(3)} | lab=${String(labSlides.length).padStart(3)} | boards=${String(boardPhotos.length).padStart(2)} | questions=${String(questions.length).padStart(3)}`
    );
  }

  console.log("Unified Study Platform — Data Integrity Check");
  stats.forEach((line) => console.log(line));

  if (errors.length > 0) {
    console.error(`\nFAILED with ${errors.length} error(s):`);
    errors.slice(0, 40).forEach((e) => console.error(`  ✗ ${e}`));
    if (errors.length > 40) console.error(`  ... and ${errors.length - 40} more`);
    process.exit(1);
  }

  console.log(`\nPASSED: All ${subjects.length} subjects verified with 0 errors.`);
}

main();
