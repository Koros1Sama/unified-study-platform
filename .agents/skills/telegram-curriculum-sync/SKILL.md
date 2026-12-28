---
name: telegram-curriculum-sync
description: Discover, audit, verify, download, and ingest official CS25 Scientific Committee university curricula (BOTH Theory and Practical exam tracks) from Telegram (filtered by Year.Term tag like 3.2) into Unified Study Platform. Handles PDF, PPT/PPTX, ZIP/RAR archives, multi-photo board albums, and text-only Telegram posts with a strict Zero-Guessing Certainty Gate (never guess on ambiguous/conflicting items). Trigger whenever the user asks in Arabic or English to scan the CS25 Scientific Committee Telegram group, find the official syllabus for a term (e.g. 3.2), download approved theory or practical course files, add new Term 2 subjects/labs/chapters from Telegram, or sync newly posted lectures (e.g. "ابحث في مجتمع اللجنة العلمية", "مزامنة المنهج من تيليجرام", "اسحب منهج 3.2", "شوف المنهج المعتمد في القناة", "اضف مواد الترم الثاني من تيليجرام", "اضف العملي من تيليجرام", "telegram curriculum sync", "/telegram-curriculum-sync").
---

# Unified Study Platform — Dual-Track Telegram Curriculum Discovery, Verification & Ingestion Skill

## Mandatory Canon & Guardrails (CRITICAL)
1. **Single Canonical Master Specification (MUST READ before building or modifying ANY subject):**
   `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md` (**Law 5 Dual-Track Standard** + **Phase A.0** + **Phases A–E** + **Gates 1–4**).
2. **Project Root:** `d:\College\Viewers\Unified_Study_Platform`
3. **Target Telegram Source:** CS25 Scientific Committee Forum Supergroup (`-1002333768205`). Always filter topics dynamically by Year.Term tag `<Y.T>` (currently **`3.2`** for Year 3, Term 2) and check the shared MCQ topic (`440`) when building question banks.
4. **Isolated Dual-Track Law (Theory vs Practical Exams):**
   - Most courses have **BOTH** a Theory instructor & exam AND a Practical instructor & exam.
   - NEVER mix practical slides/questions into a theory bundle or vice versa!
   - Build Theory as `{code}` (`track: "theory"` default) and Practical as a **full first-class linked bundle** `{code}_lab` (`track: "practical"`, `parent_subject_code: "{code}"`) with its own practical instructor, slides, R2 smart translation, summary, emergency cram, tables, question bank, exam simulator, and isolated progress — automatically wired to the Topbar `[ نظري | عملي ]` switcher and Portal Hub card!
5. **Zero-Guessing Law ("اللي مش متأكد منه لا يهبش"):**
   - NEVER guess when a caption lecture number conflicts with a filename (e.g. caption says L2 while file is `Lecture 3.pptx`).
   - NEVER auto-download `NEEDS_CONFIRMATION` or `EXCLUDED` items without explicit user approval via `--ids`.
   - NEVER extract an archive (`.zip`/`.rar`) blindly or guess illegible photo captures — stop and present exact evidence to the user.
6. **Storage Hygiene:** Raw downloaded Telegram files MUST live outside the git repository under `D:\College\Coursework\HW\Telegram_Curriculum\<term>\<topic_id>_<slug>\` separated cleanly into `theory/` and `practical/` subfolders. Only processed `WebP` slides (`public/slides/{code}/L{n}/slide_{k}.webp`) and `bundle.json` enter the repository.
7. **Deploy, Digits & Icons:** Zero local `vercel deploy` (push to `origin/master` for GitHub Actions CI), **Western Latin digits (`0-9`) ONLY**, and **Zero Emojis**.

---

## Built-in Deterministic CLI (`scripts/tg-curriculum-sync.py`)

Run from `d:\College\Viewers\Unified_Study_Platform` (wraps `tgcli` with UTF-8 BOM stripping, warmup retry, `--source live`, full `--before-id` pagination, automatic photo-album reconstruction, separate document-album handling, FloodWait delay, incremental `download_receipt.json`, and SHA-256 verification):

```powershell
# 1. List all topics for the target Year.Term (e.g. 3.2) showing BOTH Theory & Practical wiring status
python scripts/tg-curriculum-sync.py topics --term 3.2

# 2. Full-history Dual-Track scan (ALL messages, --source live) + Certainty Audit + JSON Manifest
python scripts/tg-curriculum-sync.py scan --term 3.2
python scripts/tg-curriculum-sync.py scan --term 3.2 --topic 3662 --track all
python scripts/tg-curriculum-sync.py scan --term 3.2 --topic 3662 --track practical
python scripts/tg-curriculum-sync.py scan --term 3.2 --topic 3680 --show-excluded

# 3. Safe Download — ONLY after user confirms scope! (Files auto-split into theory/ and practical/ folders)
# 3a. Download confirmed Theory only, Practical only, or both:
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3662 --tier confirmed-theory
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3662 --tier confirmed-practical
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3662 --tier confirmed

# 3b. Download specific user-approved message IDs (including approved Tier B items/albums/archives/text posts):
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3662 --ids 3685,3792,3825,3841 --delay 2.0

# 4. Text-First Conversion (.md + .pages.json + optional WebP) BEFORE generating notes/questions:
#    Default (--engine auto): smart hybrid PyMuPDF (safe Arabic PF normalization) + LiteParse (2-col reading order)
#    Add --ocr for local offline Arabic/English OCR drafts via OCRia-nano-1.5 (auto-recovers scanned & broken-CMap Arabic PDFs!)
#    Add --layout-tables for OCRia-nano-1.5 LayoutNet table reconstruction on complex table-heavy digital PDFs
python scripts/tg-curriculum-sync.py extract-md --input "<path_to_pdf_pptx_docx_or_album_dir>" --lecture L1 --slides-out "public/slides/<code>/L1" --image-url-prefix "/slides/<code>/L1"
python scripts/tg-curriculum-sync.py extract-md --input "<scanned_or_arabic_pdf_or_album>" --lecture L1 --slides-out "public/slides/<code>/L1" --image-url-prefix "/slides/<code>/L1" --ocr --layout-tables
```

---

## Structured 4-Stage Methodology

### Stage 1: Discovery & Full-Channel Dual-Track Audit (`الاستكشاف وجرد النظري والعملي`)
1. Run `python scripts/tg-curriculum-sync.py topics --term <Y.T>` to map every `<Y.T>` topic against `public/data/subjects.json` (`TH:<code> | LAB:<code_lab>` vs `NEW`).
2. Run `python scripts/tg-curriculum-sync.py scan --term <Y.T>` (or `--topic <id>` and optional `--track theory|practical`).
3. Always inspect every **`INDEX_REFERENCE`** (`#الفهرس`, grading breakdown, and any **`DELETION NOTICE`** such as `محذوف "chapter 1"`) and the detected **Theory vs Practical instructors** before judging any file.

### Stage 2: Dual-Track Certainty Triage & User Confirmation Gate (`بوابة اليقين — لا يهبش`)
Present a clean Arabic audit report (Western digits `0-9`, zero emojis) cleanly separated into **النظري** and **العملي** before downloading or building anything uncertain:
1. **مؤكد نظري (`CONFIRMED_THEORY`):** Official theory instructor lectures (`#محاضرة`) or primary textbook (`#مرجع`) in direct format (`PDF`, `PPT`, `PPTX`) with zero numbering conflicts.
2. **مؤكد عملي (`CONFIRMED_PRACTICAL`):** Official practical instructor lectures (`#محاضرة`) or practical reference (`#مرجع`) in direct format (`PDF`, `PPT`, `PPTX`) with zero numbering conflicts.
3. **غامض / يحتاج قرارك (`NEEDS_CONFIRMATION` — STOP & ASK):**
   - Caption-vs-filename numbering conflicts (quote exact `#msg_id`, track, caption text, and filename).
   - Lecture archives (`.zip` / `.rar`) for either theory (`compiler.zip`) or practical (`Algorithm analysis lec2,3,4 (1).rar`, `Compilers_عملي 1.zip`) needing confirmation to download & inspect contents first.
   - Committee summaries (`#ملخصات`) for either track when official slides/textbook exist or when no instructor slides exist yet.
   - Photo captures / multi-photo albums (`photo_album(N)`) needing confirmation + visual quality check.
   - Text-only Telegram lectures (e.g. Professional Ethics with zero PDF/PPTX) needing confirmation to build as `arabic_only: true` structured text course.
   - Secondary references (`#مرجع ثانوي`), external links (`t.me/+...` such as a practical instructor's channel / Google Drive), oversized files (`> 45 MB`), or unknown theory/practical track.
4. **مستبعد تلقائياً (`EXCLUDED`):** `#فيديو` / audio / recordings, `#اثراء`, `#المشروع` admin templates, pure tool/SDK/code binaries (`RenderEngine.zip`, `glfw`, `glew`), `#تذكير`, and chatter. Summarize count & reason briefly so the user can override if desired.

Wait for the user's decision on `NEEDS_CONFIRMATION` items unless the user explicitly instructed: *"proceed with confirmed items only and report ambiguous items to me"*.

### Stage 3: Safe Acquisition, Text-First `.md` Extraction & Visual OCR (`التحميل والتحويل إلى .md أولاً`)
1. Run `scripts/tg-curriculum-sync.py download` with ONLY approved `--ids` or `--tier confirmed-theory | confirmed-practical | confirmed`. Verify `download_receipt.json` reports `size > 0`, `track`, and valid `sha256` for every file inside `theory/` and `practical/`.
2. **MANDATORY Text-First Rule (Convert to `.md` BEFORE extracting notes/questions):**
   - Run `python scripts/tg-curriculum-sync.py extract-md --input <file_or_album> --lecture L{n} --slides-out public/slides/{code}/L{n} --image-url-prefix /slides/{code}/L{n}` (add `--ocr` when pages are scanned, photo albums, or flagged `corrupted-arabic-cmap`, and `--layout-tables` for table-heavy PDFs) to generate `extracted_md/L{n}.md` + `L{n}.pages.json` + `slide_{k}.webp`.
   - **Visual OCR Completion (CRITICAL — Zero-Guessing Guard):** Even when `--ocr` generates a high-accuracy Arabic/English draft via `OCRia-nano-1.5`, **NEVER trust OCR blindly on scanned math equations, symbols (e.g. `∉`, Greek letters), charts/diagrams, or handwritten names** (`OCRia-nano-1.5` scores `0%` on scanned LaTeX math and `3.5%` on charts). Always inspect every slide tagged `[NEEDS_VISUAL_OCR]` or `[HAS_VISUAL_DIAGRAMS]` with `read_file` on `slide_{k}.webp` and verify/complete its exact Markdown text inside `L{n}.md` & `L{n}.pages.json` BEFORE starting Stage 4. Reject blurry/unreadable photo captures and report exact `#msg_id` to the user — never fabricate unreadable text!
   - **Site Search & Ask AI Attachment:** Copy each slide's finalized Markdown into `SlideItem.content_md` inside `bundle.json` so **Global Search (`Ctrl+K`)**, **Slide Search**, and the **«اسأل AI»** prompt modal work with 100% fidelity!
   - **`ZIP / RAR`:** Read `zip_contents` in `download_receipt.json` (or `7z l` for `.rar`) FIRST. Exclude pure binary/duplicate/wrong-track files. If internal lecture numbering is ambiguous, STOP and ask the user before extracting.
   - **`Text-Only Posts`:** Read `msg_<id>_text.md` files, verify Arabic-only mode (`"arabic_only": true`), and build full structured sections (`summary`, `tables`, `definitions`, `emergency`, `questions`) cleanly without fabricating fake slide images.

### Stage 4: Platform Integration, Dual-Track Wiring & Verification (`الربط الفعلي والنشر`)
1. Follow **Phases B–E** of `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md` strictly:
   - Theory bundle: `public/data/{code}/bundle.json` + `public/slides/{code}/L{n}/slide_{k}.webp` (`track: "theory"` default).
   - Practical bundle: `public/data/{code}_lab/bundle.json` + `public/slides/{code}_lab/L{n}/slide_{k}.webp`, registered in `scripts/build-bundles.mjs` (`SUBJECTS`) and `src/lib/dataService.ts` (`DEFAULT_SUBJECTS`) with **`track: "practical"`** and **`parent_subject_code: "{code}"`** (automatically activates Topbar `[ نظري | عملي ]` switcher, Portal Hub card link, and isolated `isLab` GPA handling!).
   - For **existing subjects** receiving new mid-semester lectures (e.g. `pm`, `phy`, or any `{code}_lab`): append new lectures without wiping existing ones, check canonical Data Source Map (`PM_Viewer/data/*.js` for `pm` vs direct `bundle.json` for `phy`, `mad`, `comp`, `cg` & all new Term 2 subjects), and **bump `BUNDLE_VERSION`** in `scripts/build-bundles.mjs` + `public/sw.js`.
   - For **bilingual/English slides (`!arabic_only`)**: `scripts/translate_slides.py` handles cloud Google Lens `.ar.webp` (`ar_ratio >= 0.60` Arabic gate + automatic `stale_ar_key` deletion for `arabic_only` subjects), and `scripts/extract_slide_words.py` extracts `words.json` (`onnxtr` / `lens` / `ocria-nano` with `_ARABIC_CHAR_RE` guard, automatically skipping `arabic_only` subjects).
2. Pass **ALL 4 Deterministic Gates** (`Gates 1–4` in `MASTER_VIEWER_PROMPT.md`), including `npm run build:data; npm run check:data; npx tsc --noEmit; npm run build`.
3. Commit and push to `origin/master` (never local `vercel deploy`), watch `translate-slides.yml` (if new/updated English slides exist) and `deploy-vercel.yml`, and report exact results (what was added per track, what is pending confirmation, commit hash, and CI run URL).
