---
name: study-platform-triage
description: Read, triage, verify, and fix student bug reports (translation, explanation, answer, image errors) and Telegram subject/content addition requests from the Unified Study Platform dedicated Supabase project. Trigger whenever the user asks in Arabic or English to check, sort, verify, or fix platform reports or subject requests (e.g., "افحص البلاغات", "فرز بلاغات المنصة", "شوف طلبات إضافة المواد", "تحقق من البلاغات", "صلح البلاغات", "بلاغات الطلاب", "study platform reports", "triage submissions", "/study-platform-triage") or pastes a prompt copied from the Admin Review Console.
---

# Unified Study Platform — Triage, Verification & Fix Skill

## Mandatory Reference & Isolation Rules (CRITICAL)
- **Canonical Master Specification (MUST READ before adding subjects, editing data contracts, or changing pipelines):**
  `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md`
- **Project Root:** `d:\College\Viewers\Unified_Study_Platform`
- **Dedicated Supabase Project:** `usitxpfixfycuywhwpho` (`StudyPlatform` org — completely isolated from `Erth` / `hissa-pool` / `ActiveRecall`).
- **Credentials File:** `.env.study.local` (gitignored via `.env*`). **NEVER print tokens, keys, or secrets in chat output.**
- **NEVER touch `hissa-pool` (`qxezkiovgoaatsitdilo`)** when working on this platform.
- **Deploy Rule (Yemen Zero-VPN Policy):** NEVER run `vercel deploy` locally. Always build & verify locally, then `git push origin master` so GitHub Actions deploys to Vercel & GitHub Pages.
- **Digits & Icons Standard:** Use **Western Latin digits (`0-9`) ONLY** (never Hindi numerals `٠-٩`) and **Zero Emojis** (`100%` SVG icons from `src/components/icons/SvgIcons.tsx`).

---

## Canonical Data Source Map (Avoid Overwriting Fixes!)
Before editing ANY subject's content (`questions`, `slides`, `summary`, `tables`, `definitions`, `emergency`, `patterns`), check which source pipeline owns that subject:
- **Upstream Viewer-Backed Subjects (`toc`, `rm`, `sec`, `se`, `pm`):** Sibling folder `d:\College\Viewers\<DIR>\data\*.js` exists locally! Edit the upstream `{ID}_Viewer/data/*.js` file first, then run `npm run build:data` (editing `public/data/{code}/bundle.json` directly would be overwritten by `build:data` locally!). Note: `pm` is `arabic_only: true` (`source_language: "ar"`), so do not expect `.ar.webp` or `words.json` translations for it.
- **Direct `bundle.json` Subjects (`phy`, `mad`, `comp`, `cg`, and all new Term 2 subjects built directly):** No upstream `{ID}_Viewer` folder exists. Edit `public/data/{code}/bundle.json` directly, then run `npm run build:data` (which preserves your content and auto-syncs `meta` counts, `bundle_version`, `twin_group_id`, `similarity_order`, and `subjects.json`).
- **Mandatory IndexedDB Cache Busting:** Whenever you modify content in ANY existing subject, **bump `BUNDLE_VERSION`** in `scripts/build-bundles.mjs` (and run `npm run build:data`) so returning students' IndexedDB caches actually refresh! Also bump `CORE`/`RUNTIME` in `public/sw.js` on UI/code changes.

---

## Built-in Triage CLI (One-Command Access)

Run commands from `d:\College\Viewers\Unified_Study_Platform`:

```powershell
# 1. Quick overview of pending/all counts by status & subject
node scripts/triage-submissions.mjs stats

# 2. List pending reports & requests (or filter by type/status/subject)
node scripts/triage-submissions.mjs list --status pending
node scripts/triage-submissions.mjs list --type reports --status pending --subject phy --json
node scripts/triage-submissions.mjs list --type requests --status all

# 3. Inspect ONE item + auto-load its exact slide/question from bundle.json
node scripts/triage-submissions.mjs show <8-char-id-prefix>

# 4. Update status and record an internal admin note in Supabase
node scripts/triage-submissions.mjs update <8-char-id-prefix> --type report --status in_progress --note "تم الإصلاح وجاهز لتحققك"
node scripts/triage-submissions.mjs update <8-char-id-prefix> --type report --status resolved --note "تم إصلاح الترجمة في L4-S053"
node scripts/triage-submissions.mjs update <8-char-id-prefix> --type report --status dismissed --note "البلاغ غير دقيق: يطابق الشريحة الرسمية"
node scripts/triage-submissions.mjs update <8-char-id-prefix> --type request --status approved --note "تمت الموافقة للتحويل"
node scripts/triage-submissions.mjs update <8-char-id-prefix> --type request --status completed --note "تمت الإضافة والنشر"
```

---

## Operating Modes (Follow What the User Asked)

Always match the exact scope the user requested — do NOT edit source files or mark items `resolved` unless the user explicitly asked!

### Mode 1: Triage & Sort (`افرزهم` / `شوف البلاغات`)
1. Run `node scripts/triage-submissions.mjs list --status pending --json`.
2. Group duplicates (multiple students reporting the same `subject_code` + `item_ref`).
3. Classify every item by priority:
   - **P0 (Critical):** Wrong answer key (`answer`), broken/missing slide image (`image`), or broken app feature.
   - **P1 (High):** Misleading academic explanation (`explanation`) or garbled/wrong translation (`translation`).
   - **P2 (Normal):** Minor wording polish or enhancement suggestions (`other` / `suggestion`).
4. Present a clean Arabic table with short IDs (`#a1b2c3d4`), subject, ref, issue type, summary, and recommended next action — using **Western Latin digits (`0-9`) only**.

### Mode 2: Verify Against Source (`تحقق منهم`)
1. Run `node scripts/triage-submissions.mjs show <id-prefix>` to extract the exact item from `public/data/<subject>/bundle.json`.
2. Cross-check against the real canonical source (official slide/book image, upstream viewer data, and R2 translated `.ar.webp` if `issue_type === "translation"`).
3. Deliver a clear verdict per report with concrete evidence:
   - **مؤكّد (Valid):** Exact quote of the mistake + exact fix needed.
   - **غير صحيح / غير دقيق (Invalid):** Evidence from official slides explaining why current content is correct (suggest `dismissed`).
   - **يحتاج توضيح (Ambiguous):** Explain what is unclear.

### Mode 3: Fix & Deploy (`صلّحهم`)
1. Verify first (never apply blind student edits to answer keys without checking the official slide/textbook!).
2. Apply the fix in the **canonical source** per the Data Source Map above (and bump `BUNDLE_VERSION` in `scripts/build-bundles.mjs` whenever content changed).
3. **If fixing a Google Lens translated slide image (`.ar.webp`):**
   - Never commit `.ar.webp` into git!
   - If you modified `scripts/translate_slides.py`, commit & push it to `origin/master` first (pushing `translate_slides.py` alone does NOT auto-trigger `translate-slides.yml`).
   - Re-render ONLY that single slide via cloud workflow (auto-increments per-slide `rv` in R2 `translation-manifest.json`):
     ```powershell
     gh workflow run translate-slides.yml -f subject=<code> -f path_filter=<code/L#/slide_#.webp> -f sync_originals=false -f translate=true -f force=true
     ```
   - Watch the run (`gh run list --workflow=translate-slides.yml --limit 1`), download the resulting `.ar.webp?rv=<N>` from R2, convert to PNG, and visually inspect it with `read_file` to verify the fix!
4. **If replacing a broken original slide image (`issue_type: "image"`):**
   - Replace `public/slides/{code}/L{n}/slide_{k}.webp`, commit & push — `translate-slides.yml` automatically detects the `sha256` change, uploads the new original to R2, and bumps BOTH `orig_rv` and `rv` in `translation-manifest.json` (`resolveOriginalSlideUrl` + `sw.js` honor `?rv=` to bust R2 & client caches automatically!).
5. Run the local verification gate (Windows PowerShell uses `;`, never `&&`):
   ```powershell
   npm run build:data; npm run check:data; npx tsc --noEmit; npm run build
   ```
6. **Status Update Guardrail:**
   - If the user asked to keep reports in review (`قيد المعالجة`) so they can verify first, set `--status in_progress` with a concise Arabic `--note` (commit hash / `rv` / summary) — **DO NOT** mark `resolved`!
   - Mark `--status resolved` only when the user explicitly asked to fix and close them.
7. Commit and push to `origin/master` (GitHub Actions deploys to Vercel & GitHub Pages) and watch `deploy-vercel.yml`.

### Mode 4: Telegram Subject / Content Requests (`طلبات إضافة المواد`)
1. Read pending requests with `node scripts/triage-submissions.mjs list --type requests --status pending`.
2. **MUST read `D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md`** before proposing the conversion plan or building any new subject/content!
3. When inspecting a `telegram_url`, load the **`telegram-tgcli-control`** skill (`C:\Users\KorosSama\.gemini\config\skills\telegram-tgcli-control\SKILL.md`) to read the post & attachments via `tgcli` (respecting `--json`, `--source live`, and Windows UTF-8 rules). If the source is the **CS25 Scientific Committee Telegram Forum (`-1002333768205`)**, load **`telegram-curriculum-sync`** (`scripts/tg-curriculum-sync.py`) to run the full 3-tier Zero-Guessing curriculum audit. If the source is a Gemini shared chat link, load **`gemini-share-reader`**.
4. Summarize what the source contains (files, PDFs, slide decks, question banks, language `arabic_only`, layout `slides` vs `book`) and ask the owner for approval before building a new subject bundle.
5. Once approved, execute Phases A–E and Gates 1–4 of **`D:\College\Coursework\HW\MASTER_VIEWER_PROMPT.md`** end-to-end, then update the request status (`approved` → `completed` or `rejected`) via `scripts/triage-submissions.mjs update`.
