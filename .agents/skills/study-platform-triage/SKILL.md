---
name: study-platform-triage
description: Read, triage, verify, and fix student bug reports and Telegram subject/content addition requests for Unified Study Platform via scripts/triage-submissions.mjs.
---

# Unified Study Platform — Triage & Fix Skill

See global skill instructions or use the local triage CLI directly from the workspace root:

```powershell
node scripts/triage-submissions.mjs stats
node scripts/triage-submissions.mjs list --status pending --json
node scripts/triage-submissions.mjs show <id-prefix>
node scripts/triage-submissions.mjs update <id-prefix> --status <resolved|in_progress|dismissed|approved|completed|rejected|pending> --note "..."
```

Key rules:
1. Always use the dedicated `StudyPlatform` Supabase project (`usitxpfixfycuywhwpho`) configured in `.env.study.local` (never touch `hissa-pool`).
2. Never print secrets or tokens.
3. Always verify a report against `public/data/<subject>/bundle.json` and canonical sources before editing answers/explanations/translations.
4. After fixes, run `npm run build:data; npm run check:data; npx tsc --noEmit; npm run build`, update report status to `resolved` with an `admin_note`, and deploy via `git push origin master` (never run local `vercel deploy`).
5. Use Western Latin digits (`0-9`) in all reports and summaries.
