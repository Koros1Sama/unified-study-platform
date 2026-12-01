---
name: telegram-curriculum-sync
description: Discover, audit, verify, download, and ingest official CS25 Scientific Committee university curricula from Telegram (filtered by Year.Term tag like 3.2) into Unified Study Platform. Handles PDF, PPT/PPTX, ZIP/RAR archives, multi-photo board albums, and text-only Telegram posts with a strict Zero-Guessing Certainty Gate (never guess on ambiguous/conflicting items). Trigger whenever the user asks in Arabic or English to scan the CS25 Scientific Committee Telegram group, find the official syllabus for a term (e.g. 3.2), download approved course files, add new Term 2 subjects/chapters from Telegram, or sync newly posted lectures (e.g. "ابحث في مجتمع اللجنة العلمية", "مزامنة المنهج من تيليجرام", "اسحب منهج 3.2", "شوف المنهج المعتمد في القناة", "اضف مواد الترم الثاني من تيليجرام", "telegram curriculum sync", "/telegram-curriculum-sync").
---

# Unified Study Platform — Telegram Curriculum Discovery, Verification & Ingestion Skill

## Mandatory Canon & Guardrails (CRITICAL)
1. **Single Canonical Master Specification (MUST READ before building or modifying ANY subject):**
   `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md` (specifically **Phase A.0** + **Phases A–E** + **Gates 1–4**).
2. **Project Root:** `d:\College\Viewers\Unified_Study_Platform`
3. **Target Telegram Source:** CS25 Scientific Committee Forum Supergroup (`-1002333768205`). Always filter topics dynamically by Year.Term tag `<Y.T>` (currently **`3.2`** for Year 3, Term 2) and check the shared MCQ topic (`440`) when building question banks.
4. **Zero-Guessing Law ("اللي مش متأكد منه لا يهبش"):**
   - NEVER guess when a caption lecture number conflicts with a filename (e.g. caption says L2 while file is `Lecture 3.pptx`).
   - NEVER silently mix practical/lab files (`#عملي`) into theory lectures (Law 5: Theory-Only Final Exam Standard).
   - NEVER auto-download `NEEDS_CONFIRMATION` or `EXCLUDED` items without explicit user approval via `--ids`.
   - NEVER extract an archive (`.zip`/`.rar`) blindly or guess illegible photo captures — stop and present exact evidence to the user.
5. **Storage Hygiene:** Raw downloaded Telegram files MUST live outside the git repository under `D:\College\Coursework\HW\Telegram_Curriculum\<term>\<topic_id>_<slug>\`. Only processed `WebP` slides (`public/slides/{code}/L{n}/slide_{k}.webp`) and `bundle.json` enter the repository.
6. **Deploy, Digits & Icons:** Zero local `vercel deploy` (push to `origin/master` for GitHub Actions CI), **Western Latin digits (`0-9`) ONLY**, and **Zero Emojis**.

---

## Built-in Deterministic CLI (`scripts/tg-curriculum-sync.py`)

Run from `d:\College\Viewers\Unified_Study_Platform` (wraps `tgcli` with UTF-8 BOM stripping, warmup retry, `--source live`, full `--before-id` pagination, automatic photo-album reconstruction, FloodWait delay, and SHA-256 verification):

```powershell
# 1. List all topics for the target Year.Term (e.g. 3.2) and cross-check against public/data/subjects.json
python scripts/tg-curriculum-sync.py topics --term 3.2

# 2. Full-history scan (ALL messages, --source live) + 3-Tier Certainty Audit + JSON Manifest
python scripts/tg-curriculum-sync.py scan --term 3.2
python scripts/tg-curriculum-sync.py scan --term 3.2 --topic 3680
python scripts/tg-curriculum-sync.py scan --term 3.2 --topic 3662 --show-excluded

# 3. Safe Download — ONLY after user confirms scope!
# 3a. Download ONLY Tier A (CONFIRMED_THEORY) items for one topic:
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3680 --tier confirmed

# 3b. Download specific user-approved message IDs (including approved Tier B items/albums/archives/text posts):
python scripts/tg-curriculum-sync.py download --manifest "D:\College\Coursework\HW\Telegram_Curriculum\3.2\curriculum_manifest_all_topics.json" --topic 3662 --ids 3685,3792,3841 --delay 2.0
```

---

## Structured 4-Stage Methodology

### Stage 1: Discovery & Full-Channel Audit (`الاستكشاف وجرد القناة`)
1. Run `python scripts/tg-curriculum-sync.py topics --term <Y.T>` to map every `<Y.T>` subject topic against `public/data/subjects.json` (`WIRED:<code>` vs `NEW`).
2. Run `python scripts/tg-curriculum-sync.py scan --term <Y.T>` (or `--topic <id>` if the user named one subject).
3. Inspect the generated manifest and ALWAYS read every **`INDEX_REFERENCE`** (`#الفهرس`, grading breakdown, and any **`DELETION NOTICE`** such as `محذوف "chapter 1"`) before judging any lecture.

### Stage 2: Certainty Triage & User Confirmation Gate (`بوابة اليقين — لا يهبش`)
Present a clean Arabic audit report (Western digits `0-9`, zero emojis) organized into 3 clear buckets before downloading or building anything uncertain:
1. **مؤكد نظري (`CONFIRMED_THEORY` — Tier A):** Official theory doctor lectures (`#محاضرة` + proven theory track) or primary textbook (`#مرجع`) in direct format (`PDF`, `PPT`, `PPTX`) with zero numbering conflicts.
2. **غامض / يحتاج قرارك (`NEEDS_CONFIRMATION` — Tier B — STOP & ASK):**
   - Caption-vs-filename numbering conflicts (quote exact `#msg_id`, caption text, and filename).
   - Archives (`.zip` / `.rar`, e.g. `compiler.zip`) needing confirmation to download & inspect contents first.
   - Committee summaries (`#ملخصات`) when official slides/textbook exist or when no doctor slides exist yet.
   - Photo captures / multi-photo albums (`photo_album(N)`) needing confirmation + visual quality check.
   - Text-only Telegram lectures (e.g. Professional Ethics with zero PDF/PPTX) needing confirmation to build as `arabic_only: true` structured text course.
   - Secondary references (`#مرجع ثانوي`), external links (`t.me/+...` / Drive), oversized files (`> 45 MB`), or unknown theory/practical track.
3. **مستبعد تلقائياً (`EXCLUDED` — Tier C):** `#عملي` / practical TAs, `#فيديو` / recordings, `#اثراء`, `#المشروع` / code archives (`RenderEngine.zip`, `glfw`, `glew`), `#تذكير`, and chatter. Summarize count & reason briefly so the user can override if desired.

Wait for the user's decision on Tier B items unless the user explicitly instructed: *"carry out Tier A confirmed items only and report Tier B to me"*.

### Stage 3: Safe Acquisition & Multi-Format Normalization (`التحميل وتوحيد الصيغ`)
1. Run `scripts/tg-curriculum-sync.py download` with ONLY approved `--ids` or `--tier confirmed`. Verify `download_receipt.json` reports `size > 0` and valid `sha256` for every file.
2. Normalize each source format strictly:
   - **`PDF`:** Determine `page_layout` (`"slides"` for landscape decks vs `"book"` for vertical A4 textbooks). Respect official deletions from `#الفهرس`. Render real pages to `public/slides/{code}/L{n}/slide_{k}.webp` (`max-width: 1600px`, `quality=84, method=6`, skip blank pages).
   - **`PPT / PPTX`:** Convert via LibreOffice (`soffice --headless --convert-to pdf`) -> `PyMuPDF` (`fitz`) -> `WebP` (`1600px`, `quality=84`). If LibreOffice is unavailable, notify the user instead of silently skipping slides.
   - **`ZIP / RAR`:** Read `zip_contents` in `download_receipt.json` (or `7z l` for `.rar`) FIRST. Exclude practical/code/duplicate files. If internal lecture numbering is ambiguous, STOP and ask the user before extracting.
   - **`Photo / Photo Album`:** Download the complete chronological album (`album_<id>/p01_msg_<mid>.jpg`, ...), **visually inspect every photo with `read_file`** for legibility and orientation, fix rotation if needed, and convert to `WebP`. Reject blurry/unreadable captures and report exact `#msg_id` to the user — never fabricate unreadable text!
   - **`Text-Only Posts`:** Read `msg_<id>_text.md` files, verify Arabic-only mode (`"arabic_only": true`), and build full structured sections (`summary`, `tables`, `definitions`, `emergency`, `questions`) cleanly without fabricating fake slide images.

### Stage 4: Platform Integration, Incremental Updates & Verification (`الربط الفعلي والنشر`)
1. Follow **Phases B–E** of `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md` strictly:
   - Direct `bundle.json` path for all new Term 2 subjects (`public/data/{code}/bundle.json` + `scripts/build-bundles.mjs` + `src/lib/dataService.ts` + `studioRegistry.ts` if interactive + `public/sw.js`).
   - For **existing subjects** receiving new mid-semester lectures (e.g. `pm`, `phy`): append new lectures without wiping existing ones, check canonical Data Source Map (`PM_Viewer/data/*.js` for `pm` vs direct `bundle.json` for `phy`), and **bump `BUNDLE_VERSION`** in `scripts/build-bundles.mjs` + `public/sw.js`.
2. Pass **ALL 4 Deterministic Gates** (`Gates 1–4` in `MASTER_VIEWER_PROMPT.md`), including `npm run build:data; npm run check:data; npx tsc --noEmit; npm run build`.
3. Commit and push to `origin/master` (never local `vercel deploy`), watch `translate-slides.yml` (if new/updated English slides exist) and `deploy-vercel.yml`, and report exact results (what was added, what was skipped/pending confirmation, commit hash, and CI run URL).
