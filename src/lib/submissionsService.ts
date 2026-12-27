// ==============================================================================
// المنصة التعليمية الموحدة — خدمة بلاغات الأخطاء وطلبات المواد ولوحة المشرف
// Telegram Post Validation · Vercel API First · Lazy Supabase Fallback
// ==============================================================================

export type ReportIssueType = "translation" | "explanation" | "answer" | "image" | "suggestion" | "other";
export type SubjectRequestKind = "new_subject" | "add_to_subject";
export type SubjectContentType = "full_course" | "slides" | "summary" | "questions" | "lab" | "other";

export interface ReportContext {
  subjectCode: string;
  subjectName: string;
  viewType: string;
  itemRef?: string;
  itemLabel?: string;
  defaultIssueType?: ReportIssueType;
}

export interface ReportSubmissionInput {
  subject_code: string;
  subject_name: string;
  view_type: string;
  item_ref: string;
  item_label: string;
  issue_type: ReportIssueType;
  description: string;
  page_url: string;
  reporter_name?: string;
  website?: string;
}

export interface SubjectRequestInput {
  request_kind: SubjectRequestKind;
  target_subject_code?: string;
  subject_name_ar: string;
  professor_name?: string;
  term: number;
  content_type: SubjectContentType;
  telegram_url: string;
  notes?: string;
  requester_name?: string;
  page_url?: string;
  website?: string;
}

export interface SubmissionResult {
  ok: boolean;
  id?: string | null;
  savedToDb?: boolean;
  sentToTelegram?: boolean;
  error?: string;
}

export interface ContentReportRecord {
  id: string;
  subject_code: string;
  subject_name: string;
  view_type: string;
  item_ref: string;
  item_label: string;
  issue_type: ReportIssueType;
  description: string;
  page_url: string;
  reporter_name: string;
  status: "pending" | "in_progress" | "resolved" | "dismissed";
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export interface SubjectRequestRecord {
  id: string;
  request_kind: SubjectRequestKind;
  target_subject_code: string;
  subject_name_ar: string;
  professor_name: string;
  term: number;
  content_type: SubjectContentType;
  telegram_url: string;
  notes: string;
  requester_name: string;
  status: "pending" | "approved" | "completed" | "rejected";
  admin_note: string;
  created_at: string;
  updated_at: string;
}

import type { AdminAnalyticsSnapshot } from "./analyticsService";

export interface AdminFetchResult {
  ok: boolean;
  configured?: boolean;
  supabaseReady?: boolean;
  telegramReady?: boolean;
  analyticsReady?: boolean;
  reports: ContentReportRecord[];
  requests: SubjectRequestRecord[];
  analytics?: AdminAnalyticsSnapshot | null;
  error?: string;
}

const TELEGRAM_POST_RE =
  /^https?:\/\/(?:t\.me|telegram\.me)\/(?:(?:s\/)?[a-zA-Z][a-zA-Z0-9_]{2,31}|c\/\d{5,})(?:\/\d+){1,2}(?:\?[^\s#]*)?$/i;

export function normalizeTelegramPostUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^(?:t\.me|telegram\.me)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function validateTelegramPostUrl(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeTelegramPostUrl(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      error: "رابط منشور تيليجرام إجباري لإرسال الطلب."
    };
  }
  if (!TELEGRAM_POST_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "يرجى لصق رابط منشور تيليجرام صحيح (مثل: https://t.me/channel_name/123)."
    };
  }
  return { valid: true, normalized };
}

async function postToApi(payload: Record<string, unknown>): Promise<SubmissionResult | null> {
  try {
    const res = await fetch("/api/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    // إذا كان الموقع مستضافاً على استضافة ثابتة بدون Serverless API نعود للبديل المباشر
    if (!ct.includes("application/json")) {
      return null;
    }
    const data = (await res.json()) as SubmissionResult;
    if (res.ok && data.ok) {
      return data;
    }
    return {
      ok: false,
      error: data.error || "تعذر إرسال البيانات حالياً."
    };
  } catch {
    return null;
  }
}

export async function submitContentReport(input: ReportSubmissionInput): Promise<SubmissionResult> {
  const apiResult = await postToApi({ kind: "report", ...input });
  if (apiResult) return apiResult;

  const { isSupabaseConfigured, supabase } = await import("./supabase");
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("content_reports").insert({
      subject_code: input.subject_code,
      subject_name: input.subject_name,
      view_type: input.view_type,
      item_ref: input.item_ref,
      item_label: input.item_label,
      issue_type: input.issue_type,
      description: input.description,
      page_url: input.page_url,
      reporter_name: input.reporter_name || "",
      status: "pending"
    });
    if (!error) {
      return { ok: true, savedToDb: true, sentToTelegram: false };
    }
    return { ok: false, error: "تعذر حفظ البلاغ في قاعدة البيانات حالياً. تأكد من اتصالك بالإنترنت." };
  }

  return {
    ok: false,
    error: "تعذر الاتصال بخدمة استلام البلاغات حالياً. يرجى المحاولة لاحقاً عند توفر الإنترنت."
  };
}

export async function submitSubjectRequest(input: SubjectRequestInput): Promise<SubmissionResult> {
  const check = validateTelegramPostUrl(input.telegram_url);
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  const normalizedInput = { ...input, telegram_url: check.normalized };
  const apiResult = await postToApi({ kind: "subject_request", ...normalizedInput });
  if (apiResult) return apiResult;

  const { isSupabaseConfigured, supabase } = await import("./supabase");
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("subject_requests").insert({
      request_kind: normalizedInput.request_kind,
      target_subject_code:
        normalizedInput.request_kind === "add_to_subject"
          ? normalizedInput.target_subject_code || ""
          : "",
      subject_name_ar: normalizedInput.subject_name_ar,
      professor_name: normalizedInput.professor_name || "",
      term: normalizedInput.term === 1 ? 1 : 2,
      content_type: normalizedInput.content_type,
      telegram_url: normalizedInput.telegram_url,
      notes: normalizedInput.notes || "",
      requester_name: normalizedInput.requester_name || "",
      status: "pending"
    });
    if (!error) {
      return { ok: true, savedToDb: true, sentToTelegram: false };
    }
    return { ok: false, error: "تعذر حفظ الطلب في قاعدة البيانات حالياً. تأكد من اتصالك بالإنترنت." };
  }

  return {
    ok: false,
    error: "تعذر الاتصال بخدمة استلام الطلبات حالياً. يرجى المحاولة لاحقاً عند توفر الإنترنت."
  };
}

export async function fetchAdminSubmissions(secret: string): Promise<AdminFetchResult> {
  try {
    const res = await fetch("/api/admin", {
      method: "GET",
      headers: { "x-admin-secret": secret }
    });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      return {
        ok: false,
        configured: false,
        reports: [],
        requests: [],
        error: "لوحة المراجعة تعمل عبر النسخة المنشورة على Vercel (Serverless API)."
      };
    }
    const data = (await res.json()) as Partial<AdminFetchResult>;
    return {
      ok: Boolean(res.ok && data.ok),
      configured: data.configured,
      supabaseReady: data.supabaseReady,
      telegramReady: data.telegramReady,
      analyticsReady: data.analyticsReady,
      reports: Array.isArray(data.reports) ? data.reports : [],
      requests: Array.isArray(data.requests) ? data.requests : [],
      analytics: data.analytics ?? null,
      error: data.error
    };
  } catch {
    return {
      ok: false,
      reports: [],
      requests: [],
      error: "تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت."
    };
  }
}

export async function updateAdminSubmission(
  secret: string,
  payload: {
    table: "content_reports" | "subject_requests";
    id: string;
    status: string;
    admin_note?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-admin-secret": secret
      },
      body: JSON.stringify(payload)
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch {
    return { ok: false, error: "تعذر تحديث الحالة." };
  }
}

export async function deleteAdminSubmission(
  secret: string,
  payload: {
    table: "content_reports" | "subject_requests";
    id: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/admin", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-admin-secret": secret
      },
      body: JSON.stringify(payload)
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch {
    return { ok: false, error: "تعذر حذف السجل." };
  }
}

export async function purgeSelfAdminAnalytics(
  secret: string,
  visitorId: string,
  userId?: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/admin", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-admin-secret": secret
      },
      body: JSON.stringify({
        table: "analytics_self",
        visitor_id: visitorId,
        user_id: userId || ""
      })
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch {
    return { ok: false, error: "تعذر حذف سجل جهازك." };
  }
}

/**
 * تنسيق التاريخ والوقت بأرقام إنجليزية (0-9) دائماً بدون أي أرقام هندية
 */
export function formatLatinDateTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const REPORT_ISSUE_AR: Record<string, string> = {
  translation: "خطأ في الترجمة",
  explanation: "خطأ في الشرح",
  answer: "خطأ في السؤال / الإجابة",
  image: "صورة غير واضحة أو مقطوعة",
  suggestion: "اقتراح / توصية تحسين",
  other: "مشكلة تقنية / أخرى"
};

const REQUEST_CONTENT_AR: Record<string, string> = {
  full_course: "تحويل منشور إلى مادة/منهج كامل",
  slides: "إضافة سلايدات / كتاب مرجعي",
  summary: "إضافة ملخصات أو جداول",
  questions: "إضافة نماذج وبنك أسئلة",
  lab: "إضافة ملحق عملي",
  other: "إضافة محتوى إضافي"
};

export function buildReportAgentPrompt(rep: ContentReportRecord): string {
  const lines = [
    "استخدم مهارة `study-platform-triage` للتحقق من البلاغ التالي في منصة Unified_Study_Platform ثم أصلحه بعد التأكد من صحته:",
    "",
    `- **رقم البلاغ (ID):** \`${rep.id}\``,
    `- **المادة:** ${rep.subject_name || rep.subject_code.toUpperCase()} (\`${rep.subject_code}\`)`,
    `- **القسم:** \`${rep.view_type}\``,
    rep.item_ref ? `- **المرجع / الموضع:** \`${rep.item_ref}\`${rep.item_label ? ` (${rep.item_label})` : ""}` : "",
    `- **نوع البلاغ:** ${REPORT_ISSUE_AR[rep.issue_type] || rep.issue_type}`,
    rep.description ? `- **وصف الطالب:** ${rep.description}` : "- **وصف الطالب:** (لم يُكتب وصف تفصيلي — افحص الترجمة والشرح والصورة للموضع)",
    rep.page_url ? `- **الرابط المباشر:** ${rep.page_url}` : "",
    rep.admin_note ? `- **ملاحظة المشرف:** ${rep.admin_note}` : "",
    "",
    "**المطلوب منك:**",
    "1. افحص الموضع الفعلي في ملفات المصدر / `bundle.json` (وعبر `node scripts/triage-submissions.mjs show " + rep.id.slice(0, 8) + "`).",
    "2. تحقّق بدليل قاطع هل الخطأ حقيقي أم لا، واعرض لي النتيجة.",
    "3. إن كان صحيحاً، أصلحه في المصدر الصحيح، ارفع `BUNDLE_VERSION` إذا عُدّلت البيانات، شغّل `npm run build:data; npm run check:data; npx tsc --noEmit; npm run build`، وانقل حالة البلاغ في Supabase إلى `in_progress` مع ملاحظة بما تم إصلاحه حتى أتحقق منه بنفسي (أو `resolved` إذا طلبت منك إغلاقه مباشرة)."
  ].filter(Boolean);
  return lines.join("\n");
}

export function buildRequestAgentPrompt(req: SubjectRequestRecord): string {
  const kindLabel =
    req.request_kind === "new_subject"
      ? "تحويل منشور تيليجرام إلى مادة جديدة"
      : `إضافة محتوى لمادة موجودة (${req.target_subject_code || req.subject_name_ar})`;

  const lines = [
    "استخدم مهارة `study-platform-triage` و`telegram-tgcli-control` لفحص طلب إضافة المادة/المحتوى التالي في منصة Unified_Study_Platform:",
    "",
    `- **رقم الطلب (ID):** \`${req.id}\``,
    `- **نوع الطلب:** ${kindLabel}`,
    `- **المادة:** ${req.subject_name_ar}${req.target_subject_code ? ` (\`${req.target_subject_code}\`)` : ""}`,
    req.professor_name ? `- **الأستاذ:** ${req.professor_name}` : "",
    `- **الفصل ونوع المحتوى:** ترم ${req.term} · ${REQUEST_CONTENT_AR[req.content_type] || req.content_type}`,
    `- **رابط منشور تيليجرام:** ${req.telegram_url}`,
    req.notes ? `- **ملاحظات الطالب:** ${req.notes}` : "",
    req.admin_note ? `- **ملاحظة المشرف:** ${req.admin_note}` : "",
    "",
    "**المطلوب منك:**",
    "1. اقرأ الدستور المرجعي للمنصة في `D:\\College\\Coursework\\HW\\MASTER_VIEWER_PROMPT.md`، ثم افتح رابط منشور تيليجرام عبر `tgcli` وافحص الملفات/المحتوى المرفق فيه.",
    "2. أعطني ملخصاً سريعاً بالمحتوى الموجود (عدد الملفات/السلايدات/الأسئلة) وخطة تحويله وفق الدستور المرجعي قبل البدء بالتنفيذ.",
    "3. بعد موافقتي وإتمام الإضافة والتحقق من البوابات، حدّث حالة الطلب في Supabase عبر `node scripts/triage-submissions.mjs update " + req.id.slice(0, 8) + " --status completed`."
  ].filter(Boolean);
  return lines.join("\n");
}

export function buildBatchAgentPrompt(
  reports: ContentReportRecord[],
  requests: SubjectRequestRecord[]
): string {
  const lines = [
    "استخدم مهارة `study-platform-triage` لفرز العناصر التالية من لوحة مشرف Unified_Study_Platform والتحقق منها وترتيبها حسب الأولوية:",
    ""
  ];
  if (reports.length > 0) {
    lines.push(`### بلاغات الأخطاء (${reports.length})`);
    reports.forEach((r, idx) => {
      lines.push(
        `${idx + 1}. [\`${r.id.slice(0, 8)}\`] **${r.subject_code.toUpperCase()}** · \`${r.view_type}\`${r.item_ref ? ` · \`${r.item_ref}\`` : ""} · ${REPORT_ISSUE_AR[r.issue_type] || r.issue_type}${r.description ? ` — ${r.description}` : ""}`
      );
    });
    lines.push("");
  }
  if (requests.length > 0) {
    lines.push(`### طلبات إضافة المواد والمحتوى (${requests.length})`);
    requests.forEach((q, idx) => {
      lines.push(
        `${idx + 1}. [\`${q.id.slice(0, 8)}\`] **${q.subject_name_ar}** (${q.request_kind === "new_subject" ? "مادة جديدة" : `إضافة لـ ${q.target_subject_code}`}) · ${q.telegram_url}${q.notes ? ` — ${q.notes}` : ""}`
      );
    });
    lines.push("");
  }
  lines.push(
    "**المطلوب:** افرزها حسب الأولوية، تحقّق من صحة كل بلاغ من ملفات المصدر، واقترح خطة الإصلاح والتنفيذ (ولا تغيّر حالة أي عنصر إلا بعد التحقق)."
  );
  return lines.join("\n");
}
