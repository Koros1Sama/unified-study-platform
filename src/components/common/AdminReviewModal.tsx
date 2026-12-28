// ==============================================================================
// المنصة التعليمية الموحدة — لوحة المراجعة والموافقة الاحترافية للمشرف (Admin Console)
// Server-Side Secret Auth · KPI Filters · Search · Instant Undo · Reopen ·
// Inline Admin Notes · Copy-as-Agent-Prompt (Single & Batch) · Latin Digits Only
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import {
  buildBatchAgentPrompt,
  buildReportAgentPrompt,
  buildRequestAgentPrompt,
  deleteAdminSubmission,
  fetchAdminSubmissions,
  formatLatinDateTime,
  purgeSelfAdminAnalytics,
  updateAdminSubmission,
  type ContentReportRecord,
  type SubjectRequestRecord
} from "../../lib/submissionsService";
import {
  getVisitorIdSync,
  isAnalyticsExcluded,
  setAnalyticsExcluded,
  type AdminAnalyticsSnapshot
} from "../../lib/analyticsService";
import {
  formatDurationCompact,
  type VideoExplainerManifest
} from "../../lib/videoExplainers";
import { popcount20 } from "../../lib/videoAppreciation";
import { AdminTestsPanel } from "./AdminTestsPanel";
import type { SubjectMeta } from "../../types";

interface AdminReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  manifest?: VideoExplainerManifest | null;
  subjects?: SubjectMeta[];
  currentSubjectCode?: string;
  authUserId?: string | null;
  onJumpToReportedItem?: (subjectCode: string, viewType: string, itemRef?: string) => void;
}

const SESSION_KEY = "usp_admin_session_secret";

type StatusFilter = "all" | "pending" | "active" | "done" | "closed";

const REPORT_STATUS_LABELS: Record<ContentReportRecord["status"], string> = {
  pending: "بانتظار المراجعة",
  in_progress: "قيد المعالجة",
  resolved: "تم الإصلاح",
  dismissed: "متجاهَل"
};

const REQUEST_STATUS_LABELS: Record<SubjectRequestRecord["status"], string> = {
  pending: "بانتظار الموافقة",
  approved: "تمت الموافقة",
  completed: "تمت الإضافة",
  rejected: "مرفوض"
};

const ISSUE_TYPE_LABELS: Record<string, string> = {
  translation: "خطأ ترجمة",
  explanation: "خطأ شرح",
  answer: "سؤال / إجابة",
  image: "صورة غير واضحة",
  suggestion: "اقتراح تحسين",
  other: "مشكلة أخرى"
};

const CONTENT_TYPE_LABELS: Record<string, string> = {
  full_course: "مادة كاملة",
  slides: "سلايدات / كتاب",
  summary: "ملخصات",
  questions: "بنك أسئلة",
  lab: "عملي",
  other: "محتوى إضافي"
};

interface UndoAction {
  table: "content_reports" | "subject_requests";
  id: string;
  prevStatus: string;
  prevNote: string;
  label: string;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const AdminReviewModal: React.FC<AdminReviewModalProps> = ({
  isOpen,
  onClose,
  manifest = null,
  subjects = [],
  currentSubjectCode = "cg",
  authUserId = null,
  onJumpToReportedItem
}) => {
  const [secret, setSecret] = useState<string>(() => sessionStorage.getItem(SESSION_KEY) || "");
  const [secretInput, setSecretInput] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMeta, setStatusMeta] = useState<{
    telegramReady?: boolean;
    supabaseReady?: boolean;
    analyticsReady?: boolean;
  }>({});

  const [tab, setTab] = useState<"analytics" | "reports" | "requests" | "tests">("analytics");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [requests, setRequests] = useState<SubjectRequestRecord[]>([]);
  const [reports, setReports] = useState<ContentReportRecord[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalyticsSnapshot | null>(null);
  const [expandedVideoSlug, setExpandedVideoSlug] = useState<string | null>(null);
  const [hoveredBucket, setHoveredBucket] = useState<{ slug: string; idx: number } | null>(null);
  const [showVisitorsList, setShowVisitorsList] = useState(false);
  const [excludeMe, setExcludeMe] = useState<boolean>(() => isAnalyticsExcluded());
  const [purgingSelf, setPurgingSelf] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // ميزات الحماية والإنتاجية: تراجع فوري + ملاحظات المشرف + تحديد متعدد + نسخ كبرومبت + تأكيد حذف
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const initialAutoFetchDoneRef = useRef(false);

  const loadData = useCallback(async (token: string) => {
    if (!token.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAdminSubmissions(token.trim());
    setLoading(false);
    setStatusMeta({
      telegramReady: res.telegramReady,
      supabaseReady: res.supabaseReady,
      analyticsReady: res.analyticsReady
    });

    if (!res.ok) {
      setAuthenticated(false);
      setErrorMsg(res.error || "تعذر الدخول للوحة المشرف.");
      if (res.configured && res.error?.includes("غير صحيح")) {
        sessionStorage.removeItem(SESSION_KEY);
        setSecret("");
      }
      return;
    }

    sessionStorage.setItem(SESSION_KEY, token.trim());
    try {
      localStorage.setItem("usp_admin_device_v1", "1");
      window.dispatchEvent(new Event("usp-admin-device-change"));
    } catch {}
    setSecret(token.trim());
    setAuthenticated(true);
    setRequests(res.requests);
    setReports(res.reports);
    setAnalytics(res.analytics ?? null);

    // تلقائياً عند أول دخول للمشرف: نفعّل استثناء جهاز المشرف من العداد حتى لا تتلوث إحصائيات الطلاب
    try {
      if (localStorage.getItem("usp_analytics_exclude_initialized") !== "1") {
        localStorage.setItem("usp_analytics_exclude_initialized", "1");
        setAnalyticsExcluded(true);
        setExcludeMe(true);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      initialAutoFetchDoneRef.current = false;
      return;
    }
    if (secret && !initialAutoFetchDoneRef.current) {
      initialAutoFetchDoneRef.current = true;
      loadData(secret);
    }
  }, [isOpen, secret, loadData]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setSelectedIds(new Set());
    setConfirmDeleteId(null);
  }, [tab, statusFilter]);

  const showUndoToast = useCallback((action: UndoAction) => {
    setUndoAction(action);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoAction(null), 8500);
  }, []);

  const flashCopied = useCallback((key: string) => {
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2200);
  }, []);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    initialAutoFetchDoneRef.current = true;
    loadData(secretInput);
  };

  const applyStatusUpdate = useCallback(
    async (
      table: "subject_requests" | "content_reports",
      id: string,
      nextStatus: string,
      nextNote: string,
      opts?: { recordUndo?: boolean; prevStatus?: string; prevNote?: string; label?: string }
    ) => {
      if (!secret || busyId) return;
      setBusyId(id);
      setErrorMsg(null);
      const res = await updateAdminSubmission(secret, {
        table,
        id,
        status: nextStatus,
        admin_note: nextNote
      });
      setBusyId(null);
      if (!res.ok) {
        setErrorMsg(res.error || "تعذر تحديث الحالة.");
        return;
      }

      if (table === "subject_requests") {
        setRequests((prev) =>
          prev.map((r) =>
            r.id === id
              ? { ...r, status: nextStatus as SubjectRequestRecord["status"], admin_note: nextNote }
              : r
          )
        );
      } else {
        setReports((prev) =>
          prev.map((r) =>
            r.id === id
              ? { ...r, status: nextStatus as ContentReportRecord["status"], admin_note: nextNote }
              : r
          )
        );
      }

      if (opts?.recordUndo && opts.prevStatus && opts.prevStatus !== nextStatus) {
        showUndoToast({
          table,
          id,
          prevStatus: opts.prevStatus,
          prevNote: opts.prevNote ?? nextNote,
          label: opts.label || "تم تحديث الحالة"
        });
      }
    },
    [secret, busyId, showUndoToast]
  );

  const handleUndo = async () => {
    if (!undoAction) return;
    const target = undoAction;
    setUndoAction(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    await applyStatusUpdate(target.table, target.id, target.prevStatus, target.prevNote, {
      recordUndo: false
    });
  };

  const handleDeleteConfirmed = async (table: "subject_requests" | "content_reports", id: string) => {
    if (!secret || busyId) return;
    setBusyId(id);
    setErrorMsg(null);
    const res = await deleteAdminSubmission(secret, { table, id });
    setBusyId(null);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setErrorMsg(res.error || "تعذر حذف السجل.");
      return;
    }
    if (table === "subject_requests") {
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } else {
      setReports((prev) => prev.filter((r) => r.id !== id));
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  // حساب إحصائيات التبويب الحالي (KPIs)
  const kpis = useMemo(() => {
    if (tab === "reports") {
      return {
        all: reports.length,
        pending: reports.filter((r) => r.status === "pending").length,
        active: reports.filter((r) => r.status === "in_progress").length,
        done: reports.filter((r) => r.status === "resolved").length,
        closed: reports.filter((r) => r.status === "dismissed").length
      };
    }
    return {
      all: requests.length,
      pending: requests.filter((r) => r.status === "pending").length,
      active: requests.filter((r) => r.status === "approved").length,
      done: requests.filter((r) => r.status === "completed").length,
      closed: requests.filter((r) => r.status === "rejected").length
    };
  }, [tab, reports, requests]);

  // فهرس موحّد لعناوين الفيديوهات يدعم كلاً من manifest.videos (v2) والمدخلات المدمجة (v1 مثل pm)!
  const videoMetaBySlug = useMemo(() => {
    const map = new Map<string, { title_ar?: string; episode_code?: string; duration_sec?: number }>();
    if (!manifest) return map;
    if (manifest.videos) {
      for (const [slug, entry] of Object.entries(manifest.videos)) {
        if (entry && typeof entry === "object") map.set(slug, entry);
      }
    }
    if (manifest.subjects) {
      for (const subMap of Object.values(manifest.subjects)) {
        if (!subMap || typeof subMap !== "object") continue;
        for (const raw of Object.values(subMap)) {
          if (raw && typeof raw === "object" && raw.slug && !map.has(raw.slug)) {
            map.set(raw.slug, raw);
          }
        }
      }
    }
    return map;
  }, [manifest]);

  const availableSubjects = useMemo(() => {
    const map = new Map<string, string>();
    reports.forEach((r) => {
      if (r.subject_code) map.set(r.subject_code, r.subject_name || r.subject_code.toUpperCase());
    });
    requests.forEach((q) => {
      const key = q.target_subject_code || q.subject_name_ar;
      if (key && !map.has(key)) map.set(key, q.subject_name_ar);
    });
    analytics?.videos.forEach((v) => {
      if (v.subject_code && !map.has(v.subject_code)) {
        map.set(v.subject_code, v.subject_code.toUpperCase());
      }
    });
    return Array.from(map.entries());
  }, [reports, requests, analytics]);

  const visibleAnalyticsVideos = useMemo(() => {
    if (!analytics?.videos) return [];
    const q = searchQuery.trim().toLowerCase();
    return analytics.videos.filter((v) => {
      if (subjectFilter !== "all" && v.subject_code.toLowerCase() !== subjectFilter.toLowerCase()) {
        return false;
      }
      if (q) {
        const meta = videoMetaBySlug.get(v.slug);
        const hay = `${v.slug} ${v.subject_code} ${meta?.title_ar || ""} ${meta?.episode_code || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analytics, subjectFilter, searchQuery, videoMetaBySlug]);

  const handleToggleExcludeMe = () => {
    const next = !excludeMe;
    setAnalyticsExcluded(next);
    setExcludeMe(next);
  };

  const handlePurgeMyDevice = async () => {
    if (!secret || purgingSelf) return;
    setPurgingSelf(true);
    setErrorMsg(null);
    const res = await purgeSelfAdminAnalytics(secret, getVisitorIdSync(), authUserId);
    setPurgingSelf(false);
    if (!res.ok) {
      setErrorMsg(res.error || "تعذر حذف سجل جهازك من الإحصائيات.");
      return;
    }
    setAnalyticsExcluded(true);
    setExcludeMe(true);
    await loadData(secret);
  };

  const visibleReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter === "pending" && r.status !== "pending") return false;
      if (statusFilter === "active" && r.status !== "in_progress") return false;
      if (statusFilter === "done" && r.status !== "resolved") return false;
      if (statusFilter === "closed" && r.status !== "dismissed") return false;
      if (subjectFilter !== "all" && r.subject_code !== subjectFilter) return false;
      if (q) {
        const hay = `${r.subject_code} ${r.subject_name} ${r.item_ref} ${r.item_label} ${r.description} ${r.reporter_name} ${r.admin_note} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, statusFilter, subjectFilter, searchQuery]);

  const visibleRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter === "pending" && r.status !== "pending") return false;
      if (statusFilter === "active" && r.status !== "approved") return false;
      if (statusFilter === "done" && r.status !== "completed") return false;
      if (statusFilter === "closed" && r.status !== "rejected") return false;
      if (
        subjectFilter !== "all" &&
        r.target_subject_code !== subjectFilter &&
        r.subject_name_ar !== subjectFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.subject_name_ar} ${r.target_subject_code} ${r.professor_name} ${r.telegram_url} ${r.notes} ${r.requester_name} ${r.admin_note} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, subjectFilter, searchQuery]);

  const pendingReportsCount = reports.filter((r) => r.status === "pending").length;
  const pendingRequestsCount = requests.filter((r) => r.status === "pending").length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyBatchPrompt = async () => {
    const selectedReports =
      tab === "reports"
        ? selectedIds.size > 0
          ? visibleReports.filter((r) => selectedIds.has(r.id))
          : visibleReports
        : [];
    const selectedRequests =
      tab === "requests"
        ? selectedIds.size > 0
          ? visibleRequests.filter((r) => selectedIds.has(r.id))
          : visibleRequests
        : [];
    if (selectedReports.length === 0 && selectedRequests.length === 0) return;
    const prompt = buildBatchAgentPrompt(selectedReports, selectedRequests);
    const ok = await copyToClipboard(prompt);
    if (ok) flashCopied("batch");
  };

  if (!isOpen) return null;

  const currentVisibleIds =
    tab === "reports"
      ? visibleReports.map((r) => r.id)
      : tab === "requests"
        ? visibleRequests.map((r) => r.id)
        : [];
  const allVisibleSelected =
    currentVisibleIds.length > 0 && currentVisibleIds.every((id) => selectedIds.has(id));

  return (
    <div
      id="adminReviewModal"
      className="usp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="لوحة المراجعة والموافقة للمشرف"
      onClick={onClose}
    >
      <div className="card usp-modal-card usp-admin-modal" onClick={(e) => e.stopPropagation()}>
        <div className="usp-sub-head">
          <div className="usp-sub-title-wrap">
            <span className="usp-sub-icon is-acc">
              <Icons.Shield size={18} />
            </span>
            <div>
              <h2>مركز إدارة المشرف والإحصائيات</h2>
              <p>زوار المنصة بدون تكرار، تتبّع وصول كل مشاهد داخل الفيديوهات، وإدارة البلاغات وطلبات المواد.</p>
            </div>
          </div>
          <button type="button" className="btn btn-icon btn-sm" onClick={onClose} aria-label="إغلاق">
            <Icons.Cross size={16} />
          </button>
        </div>

        {!authenticated ? (
          <form onSubmit={handleLogin} className="usp-sub-form" style={{ maxWidth: 420, margin: "14px auto" }}>
            <div className="usp-field">
              <label htmlFor="adminSecretInput">رمز الدخول السري للمشرف</label>
              <input
                id="adminSecretInput"
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="أدخل رمز المشرف..."
                autoFocus
                required
              />
            </div>

            {errorMsg && (
              <div className="usp-sub-error" role="alert">
                <Icons.Alert size={15} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="usp-sub-actions">
              <button type="button" className="btn btn-sm" onClick={onClose}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
                <Icons.Shield size={14} />
                <span>{loading ? "جارٍ التحقق..." : "دخول المشرف"}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="usp-admin-body">
            {/* شريط التراجع الفوري (يمنع أي نكبة عند التجاهل أو الرفض بالخطأ) */}
            {undoAction && (
              <div className="usp-admin-undo" role="status" aria-live="polite">
                <span>{undoAction.label}</span>
                <button type="button" className="btn btn-sm btn-primary" onClick={handleUndo}>
                  <Icons.Reset size={13} />
                  <span>تراجع فوري (Undo)</span>
                </button>
              </div>
            )}

            {/* شريط التبويبات الرئيسي + حالة الاتصال */}
            <div className="usp-admin-toprow">
              <div className="usp-kind-tabs" style={{ flex: "1 1 360px" }}>
                <button
                  type="button"
                  className={`usp-kind-tab ${tab === "analytics" ? "active" : ""}`}
                  onClick={() => setTab("analytics")}
                >
                  <Icons.Video size={14} />
                  <span>
                    الإحصائيات والفيديوهات (
                    <span className="usp-num">{analytics?.summary.totalVisitors ?? 0}</span>)
                  </span>
                </button>
                <button
                  type="button"
                  className={`usp-kind-tab ${tab === "reports" ? "active" : ""}`}
                  onClick={() => setTab("reports")}
                >
                  <Icons.Flag size={14} />
                  <span>
                    البلاغات (
                    <span className="usp-num">{pendingReportsCount}</span> /{" "}
                    <span className="usp-num">{reports.length}</span>)
                  </span>
                </button>
                <button
                  type="button"
                  className={`usp-kind-tab ${tab === "requests" ? "active" : ""}`}
                  onClick={() => setTab("requests")}
                >
                  <Icons.Plus size={14} />
                  <span>
                    الطلبات (
                    <span className="usp-num">{pendingRequestsCount}</span> /{" "}
                    <span className="usp-num">{requests.length}</span>)
                  </span>
                </button>
                <button
                  type="button"
                  className={`usp-kind-tab ${tab === "tests" ? "active" : ""}`}
                  onClick={() => setTab("tests")}
                >
                  <Icons.Interactive size={14} />
                  <span>الاختبارات (Tests)</span>
                </button>
              </div>

              <div className="usp-admin-health-actions">
                <span className={`usp-health-dot ${statusMeta.supabaseReady ? "is-ok" : "is-warn"}`}>
                  Supabase: {statusMeta.supabaseReady ? "متصل" : "غير مضبوط"}
                </span>
                <span className={`usp-health-dot ${statusMeta.telegramReady ? "is-ok" : "is-warn"}`}>
                  تيليجرام: {statusMeta.telegramReady ? "مفعّل" : "معطّل"}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => loadData(secret)}
                  disabled={loading}
                  title="تحديث البيانات"
                >
                  <Icons.Rotate size={13} />
                  <span>تحديث</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    sessionStorage.removeItem(SESSION_KEY);
                    try {
                      localStorage.removeItem("usp_admin_device_v1");
                      window.dispatchEvent(new Event("usp-admin-device-change"));
                    } catch {}
                    setSecret("");
                    setSecretInput("");
                    setAuthenticated(false);
                  }}
                >
                  خروج
                </button>
              </div>
            </div>

            {/* بطاقات إحصائيات تفاعلية تعمل كفلاتر سريعة (لبلاغات الأخطاء والطلبات) */}
            {(tab === "reports" || tab === "requests") && (
              <div className="usp-admin-kpis">
                <button
                  type="button"
                  className={`usp-kpi-card is-pending ${statusFilter === "pending" ? "active" : ""}`}
                  onClick={() => setStatusFilter("pending")}
                >
                  <b className="usp-num">{kpis.pending}</b>
                  <span>{tab === "reports" ? "بانتظار المراجعة" : "بانتظار الموافقة"}</span>
                </button>
                <button
                  type="button"
                  className={`usp-kpi-card is-active ${statusFilter === "active" ? "active" : ""}`}
                  onClick={() => setStatusFilter("active")}
                >
                  <b className="usp-num">{kpis.active}</b>
                  <span>{tab === "reports" ? "قيد المعالجة" : "تمت الموافقة"}</span>
                </button>
                <button
                  type="button"
                  className={`usp-kpi-card is-done ${statusFilter === "done" ? "active" : ""}`}
                  onClick={() => setStatusFilter("done")}
                >
                  <b className="usp-num">{kpis.done}</b>
                  <span>{tab === "reports" ? "تم الإصلاح" : "تمت الإضافة"}</span>
                </button>
                <button
                  type="button"
                  className={`usp-kpi-card is-closed ${statusFilter === "closed" ? "active" : ""}`}
                  onClick={() => setStatusFilter("closed")}
                >
                  <b className="usp-num">{kpis.closed}</b>
                  <span>{tab === "reports" ? "متجاهَلة (قابلة للاسترجاع)" : "مرفوضة (قابلة للاسترجاع)"}</span>
                </button>
                <button
                  type="button"
                  className={`usp-kpi-card is-all ${statusFilter === "all" ? "active" : ""}`}
                  onClick={() => setStatusFilter("all")}
                >
                  <b className="usp-num">{kpis.all}</b>
                  <span>الإجمالي</span>
                </button>
              </div>
            )}

            {/* شريط البحث والفلترة ونسخ الدفعة كبرومبت للوكيل */}
            {tab !== "tests" && (
            <div className="usp-admin-controls">
              <div className="usp-admin-search">
                <Icons.Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    tab === "analytics"
                      ? "ابحث باسم الفيديو أو رمز المادة (cg, alg, pm)..."
                      : "ابحث بالمادة، رقم الشريحة (L1-S005)، النص، أو رابط تيليجرام..."
                  }
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="usp-search-clear"
                    onClick={() => setSearchQuery("")}
                    aria-label="مسح البحث"
                  >
                    <Icons.Cross size={12} />
                  </button>
                )}
              </div>

              {availableSubjects.length > 0 && (
                <select
                  className="usp-admin-select"
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  aria-label="تصفية حسب المادة"
                >
                  <option value="all">كل المواد</option>
                  {availableSubjects.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name} ({code.toUpperCase()})
                    </option>
                  ))}
                </select>
              )}

              {(tab === "reports" || tab === "requests") && currentVisibleIds.length > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (allVisibleSelected) setSelectedIds(new Set());
                      else setSelectedIds(new Set(currentVisibleIds));
                    }}
                  >
                    <span>{allVisibleSelected ? "إلغاء التحديد" : "تحديد الكل"}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${copiedId === "batch" ? "btn-primary" : ""}`}
                    onClick={handleCopyBatchPrompt}
                    title="نسخ العناصر المحددة (أو كل الظاهر) كبرومبت منظم للصقه مباشرة للوكيل"
                  >
                    <Icons.Copy size={13} />
                    <span>
                      {copiedId === "batch"
                        ? "تم نسخ البرومبت!"
                        : selectedIds.size > 0
                          ? `نسخ المحدد كبرومبت (${selectedIds.size})`
                          : `نسخ الكل كبرومبت (${currentVisibleIds.length})`}
                    </span>
                  </button>
                </>
              )}
            </div>
            )}

            {errorMsg && (
              <div className="usp-sub-error" role="alert">
                <Icons.Alert size={15} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* تبويب الاختبارات والمعاينة الحية (Tests) */}
            {tab === "tests" ? (
              <AdminTestsPanel
                manifest={manifest}
                subjects={subjects}
                currentSubjectCode={currentSubjectCode}
                authUserId={authUserId}
              />
            ) : tab === "analytics" ? (
              <div className="usp-analytics-panel">
                {/* شريط حماية دقة العداد (استثناء جهاز المشرف) */}
                <div className="usp-analytics-guard">
                  <label className="usp-analytics-toggle">
                    <input
                      type="checkbox"
                      checked={excludeMe}
                      onChange={handleToggleExcludeMe}
                    />
                    <span>استثناء جهازي من الإحصائيات (لا تُحسب زياراتك ومشاهداتك للتجربة)</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={purgingSelf}
                    onClick={handlePurgeMyDevice}
                    title="حذف أي زيارات سابقة سُجلت لهذا المتصفح/الحساب من قاعدة الإحصائيات"
                  >
                    <Icons.Trash size={12} />
                    <span>{purgingSelf ? "جارٍ التنظيف..." : "حذف زيارات جهازي السابقة"}</span>
                  </button>
                </div>

                {!analytics ? (
                  <div className="usp-admin-empty">
                    جداول الإحصائيات غير مهيّأة بعد أو لم تُحمّل البيانات. انقر «تحديث» أعلاه.
                  </div>
                ) : (
                  <>
                    {/* بطاقات ملخص الموقع (أشخاص فريدون بدون أي تكرار) */}
                    <div className="usp-analytics-kpis">
                      <div className="usp-an-kpi is-acc">
                        <b className="usp-num">{analytics.summary.totalVisitors}</b>
                        <span>إجمالي الزوار الفريدين</span>
                      </div>
                      <div className="usp-an-kpi is-ok">
                        <b className="usp-num">{analytics.summary.activeToday}</b>
                        <span>نشطون اليوم</span>
                      </div>
                      <div className="usp-an-kpi">
                        <b className="usp-num">{analytics.summary.activeLast7d}</b>
                        <span>نشطون آخر 7 أيام</span>
                      </div>
                      <div className="usp-an-kpi">
                        <b className="usp-num">{analytics.summary.returningVisitors}</b>
                        <span>زوار عائدون (+2 أيام)</span>
                      </div>
                      <div className="usp-an-kpi is-vid">
                        <b className="usp-num">{analytics.summary.totalVideoViewers}</b>
                        <span>مشاهدو الفيديوهات (فريدون)</span>
                      </div>
                      <div className="usp-an-kpi is-done">
                        <b className="usp-num">
                          {analytics.summary.totalVideoCompletions} / {analytics.summary.totalVideoDownloads}
                        </b>
                        <span>إكمال +90% / تحميلات فريدة</span>
                      </div>
                    </div>

                    {/* توزيع الأجهزة والمواد الأكثر زيارة */}
                    <div className="usp-analytics-meta-strip">
                      <span className="usp-ctx-chip">
                        <Icons.Mobile size={12} />
                        <span>جوال: <b className="usp-num">{analytics.summary.devices.mobile}</b></span>
                      </span>
                      <span className="usp-ctx-chip">
                        <Icons.Laptop size={12} />
                        <span>كمبيوتر: <b className="usp-num">{analytics.summary.devices.desktop}</b></span>
                      </span>
                      {analytics.summary.devices.tablet > 0 && (
                        <span className="usp-ctx-chip">
                          <span>تابلت: <b className="usp-num">{analytics.summary.devices.tablet}</b></span>
                        </span>
                      )}
                      <span className="usp-ctx-chip is-muted">
                        <span>تطبيق PWA: <b className="usp-num">{analytics.summary.pwaVisitors}</b></span>
                      </span>
                      <span className="usp-ctx-chip is-muted">
                        <span>بحساب مسجّل: <b className="usp-num">{analytics.summary.loggedInVisitors}</b></span>
                      </span>
                      {analytics.summary.topSubjects.slice(0, 5).map((s) => (
                        <span key={s.subject} className="usp-ctx-chip is-ref">
                          <bdi dir="ltr">{s.subject.toUpperCase()}</bdi>: <b className="usp-num">{s.visitors}</b>
                        </span>
                      ))}
                    </div>

                    {/* قسم تحليلات كل فيديو وخريطة الوصول بالثانية */}
                    <div className="usp-analytics-section-head">
                      <h3>
                        <Icons.Video size={15} />
                        <span>
                          تتبّع الفيديوهات بدقة (
                          <span className="usp-num">{visibleAnalyticsVideos.length}</span> فيديو · بدون تكرار لنفس الشخص)
                        </span>
                      </h3>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setShowVisitorsList((s) => !s)}
                      >
                        <Icons.User size={13} />
                        <span>
                          {showVisitorsList
                            ? "إخفاء قائمة الزوار"
                            : `أحدث الزوار الفريدين (${analytics.recentVisitors.length})`}
                        </span>
                      </button>
                    </div>

                    {showVisitorsList && analytics.recentVisitors.length > 0 && (
                      <div className="usp-an-visitors-box">
                        <div className="usp-an-visitors-grid">
                          {analytics.recentVisitors.map((v) => (
                            <div key={v.personKey} className="usp-an-visitor-row">
                              <span className="usp-an-v-name">
                                {v.deviceType === "mobile" ? (
                                  <Icons.Mobile size={12} />
                                ) : (
                                  <Icons.Laptop size={12} />
                                )}
                                <b>{v.label}</b>
                                {v.isPwa && <span className="usp-mini-tag">PWA</span>}
                              </span>
                              <span className="usp-an-v-meta">
                                {v.lastSubject && (
                                  <span className="usp-mini-tag">
                                    <bdi dir="ltr">{v.lastSubject.toUpperCase()}</bdi>
                                  </span>
                                )}
                                <span><b className="usp-num">{v.visitDays}</b> يوم</span>
                                <span><b className="usp-num">{v.videosCount}</b> فيديو</span>
                                <span className="usp-num" dir="ltr">{formatLatinDateTime(v.lastSeenAt)}</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {visibleAnalyticsVideos.length === 0 ? (
                      <div className="usp-admin-empty">
                        لا توجد مشاهدات فيديو مسجّلة بعد في هذا التصنيف. ستظهر هنا فوراً مع خريطة وصول دقيقة لكل 5% من مدة الفيديو فور بدء الطلاب بالمشاهدة.
                      </div>
                    ) : (
                      <div className="usp-an-video-list">
                        {visibleAnalyticsVideos.map((vid) => {
                          const meta = videoMetaBySlug.get(vid.slug);
                          const dur = vid.duration_sec || meta?.duration_sec || 0;
                          const isExpanded = expandedVideoSlug === vid.slug;
                          const activeBucket =
                            hoveredBucket && hoveredBucket.slug === vid.slug ? hoveredBucket.idx : null;
                          const bucketDur = dur > 0 ? dur / 20 : 0;

                          return (
                            <div key={vid.slug} className="usp-an-video-card">
                              <div className="usp-an-vid-head">
                                <div className="usp-an-vid-title-col">
                                  <div className="usp-an-vid-badges">
                                    {meta?.episode_code && (
                                      <span className="pv-series-badge">{meta.episode_code}</span>
                                    )}
                                    {vid.subject_code && (
                                      <span className="usp-ctx-chip is-ref">
                                        <bdi dir="ltr">{vid.subject_code.toUpperCase()}</bdi>
                                      </span>
                                    )}
                                    {dur > 0 && (
                                      <span className="usp-ctx-chip is-muted">
                                        <bdi dir="ltr">{formatDurationCompact(dur)}</bdi>
                                      </span>
                                    )}
                                  </div>
                                  <div className="usp-an-vid-name">
                                    {meta?.title_ar || vid.slug}
                                  </div>
                                </div>

                                <div className="usp-an-vid-metrics">
                                  <div className="usp-an-metric">
                                    <b className="usp-num">{vid.uniqueViewers}</b>
                                    <span>مشاهد فريد</span>
                                  </div>
                                  <div className="usp-an-metric is-ok">
                                    <b className="usp-num">{vid.avgMaxPct}%</b>
                                    <span>
                                      متوسط الوصول (<bdi dir="ltr">{formatDurationCompact(vid.avgMaxSec)}</bdi>)
                                    </span>
                                  </div>
                                  <div className="usp-an-metric">
                                    <b className="usp-num">
                                      {vid.completedCount} ({vid.completionRatePct}%)
                                    </b>
                                    <span>أكملوا +90%</span>
                                  </div>
                                  <div className="usp-an-metric">
                                    <b className="usp-num">{vid.downloadedCount}</b>
                                    <span>تحميل أوفلاين</span>
                                  </div>
                                </div>
                              </div>

                              {/* خريطة البقاء داخل الفيديو: 20 شريحة (كل شريحة = 5% من الفيديو) */}
                              <div className="usp-an-heatmap-wrap">
                                <div className="usp-an-heatmap-head">
                                  <span>خريطة المشاهدة داخل الفيديو (كل عمود = 5% من المدة):</span>
                                  {activeBucket !== null ? (
                                    <span className="usp-an-bucket-readout">
                                      <bdi dir="ltr">
                                        {dur > 0
                                          ? `${formatDurationCompact(activeBucket * bucketDur)} – ${formatDurationCompact((activeBucket + 1) * bucketDur)}`
                                          : `${activeBucket * 5}% – ${(activeBucket + 1) * 5}%`}
                                      </bdi>
                                      {" · "}
                                      شاهدها فعلياً{" "}
                                      <b className="usp-num">{vid.retentionBuckets[activeBucket]}</b> /{" "}
                                      <b className="usp-num">{vid.uniqueViewers}</b> (
                                      <b className="usp-num">
                                        {Math.round(
                                          (vid.retentionBuckets[activeBucket] /
                                            Math.max(1, vid.uniqueViewers)) *
                                            100
                                        )}
                                        %
                                      </b>
                                      )
                                    </span>
                                  ) : (
                                    <span className="usp-an-bucket-hint">
                                      مرّر أو اضغط على أي عمود لمعرفة الدقيقة الدقيقة وعدد المشاهدين
                                    </span>
                                  )}
                                </div>

                                <div className="usp-an-heatmap" dir="ltr">
                                  {vid.retentionBuckets.map((count, idx) => {
                                    const pct = Math.round((count / Math.max(1, vid.uniqueViewers)) * 100);
                                    const reachPct = Math.round(
                                      ((vid.reachBuckets[idx] || 0) / Math.max(1, vid.uniqueViewers)) * 100
                                    );
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        className={`usp-an-bar-col ${activeBucket === idx ? "is-active" : ""}`}
                                        onMouseEnter={() => setHoveredBucket({ slug: vid.slug, idx })}
                                        onFocus={() => setHoveredBucket({ slug: vid.slug, idx })}
                                        onClick={() => setHoveredBucket({ slug: vid.slug, idx })}
                                        aria-label={`شريحة ${idx * 5}% إلى ${(idx + 1) * 5}%: ${count} مشاهد (${pct}%)`}
                                      >
                                        <span
                                          className="usp-an-bar-reach"
                                          style={{ height: `${Math.max(4, reachPct)}%` }}
                                        />
                                        <span
                                          className="usp-an-bar-watched"
                                          style={{ height: `${Math.max(count > 0 ? 10 : 0, pct)}%` }}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                                <div className="usp-an-heatmap-axis" dir="ltr">
                                  <span>0:00</span>
                                  <span>{dur > 0 ? formatDurationCompact(dur * 0.25) : "25%"}</span>
                                  <span>{dur > 0 ? formatDurationCompact(dur * 0.5) : "50%"}</span>
                                  <span>{dur > 0 ? formatDurationCompact(dur * 0.75) : "75%"}</span>
                                  <span>{dur > 0 ? formatDurationCompact(dur) : "100%"}</span>
                                </div>
                              </div>

                              {/* تفاصيل كل مشاهد فريد وأين وصل بالضبط */}
                              <div className="usp-an-vid-foot">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    setExpandedVideoSlug(isExpanded ? null : vid.slug)
                                  }
                                >
                                  {isExpanded ? <Icons.ChevronUp size={13} /> : <Icons.ChevronDown size={13} />}
                                  <span>
                                    {isExpanded
                                      ? "إخفاء تفاصيل المشاهدين"
                                      : `تفاصيل وصول كل مشاهد (${vid.viewers.length})`}
                                  </span>
                                </button>
                                <span className="usp-an-sessions-note">
                                  إجمالي مرات الفتح (متضمناً الإعادات): <b className="usp-num">{vid.totalSessions}</b> ·
                                  متوسط المشاهدة الفعلية: <bdi dir="ltr" className="usp-num">{formatDurationCompact(vid.avgWatchedSec)}</bdi>
                                </span>
                              </div>

                              {isExpanded && (
                                <div className="usp-an-viewer-table">
                                  {vid.viewers.map((vw) => {
                                    const genuinePct = Math.round((popcount20(vw.segmentsMask) / 20) * 100);
                                    return (
                                    <div key={vw.personKey} className="usp-an-viewer-item">
                                      <div className="usp-an-viewer-main">
                                        <span className="usp-an-v-name">
                                          {vw.deviceType === "mobile" ? (
                                            <Icons.Mobile size={12} />
                                          ) : (
                                            <Icons.Laptop size={12} />
                                          )}
                                          <b>{vw.label}</b>
                                          {genuinePct >= 80 && (
                                            <span className="usp-mini-tag is-ok">
                                              حقيقي <b className="usp-num">{genuinePct}%</b>
                                            </span>
                                          )}
                                          {vw.completed && genuinePct < 80 && (
                                            <span className="usp-mini-tag is-ok">مكتمل</span>
                                          )}
                                          {vw.downloaded && (
                                            <span className="usp-mini-tag is-acc">حمّله</span>
                                          )}
                                        </span>
                                        <span className="usp-an-viewer-pos">
                                          وصل حتى{" "}
                                          <b className="usp-num" dir="ltr">
                                            {formatDurationCompact(vw.maxSec)}
                                          </b>{" "}
                                          (<b className="usp-num">{vw.maxPct}%</b>) · توقّف عند{" "}
                                          <b className="usp-num" dir="ltr">
                                            {formatDurationCompact(vw.lastSec)}
                                          </b>{" "}
                                          · مشاهدة حقيقية{" "}
                                          <b className="usp-num">{genuinePct}%</b> (
                                          <b className="usp-num" dir="ltr">
                                            {formatDurationCompact(vw.watchedSec)}
                                          </b>
                                          )
                                        </span>
                                      </div>

                                      <div className="usp-an-viewer-sub">
                                        <div
                                          className="usp-an-mini-slices"
                                          dir="ltr"
                                          title="الأجزاء التي شاهدها فعلياً باللون الأخضر (كل خانة = 5%)"
                                        >
                                          {Array.from({ length: 20 }, (_, i) => (
                                            <span
                                              key={i}
                                              className={`usp-an-slice ${
                                                (vw.segmentsMask & (1 << i)) !== 0 ? "is-lit" : ""
                                              }`}
                                            />
                                          ))}
                                        </div>
                                        <span className="usp-an-viewer-time usp-num" dir="ltr">
                                          {vw.playSessions}× · {formatLatinDateTime(vw.lastWatchedAt)}
                                        </span>
                                      </div>
                                    </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : tab === "reports" ? (
              visibleReports.length === 0 ? (
                <div className="usp-admin-empty">
                  لا توجد بلاغات في هذا التصنيف حالياً. يمكنك الضغط على بطاقة «متجاهَلة» أو «الإجمالي» أعلاه لاستعراض البلاغات المؤرشفة أو استرجاعها.
                </div>
              ) : (
                <div className="usp-admin-list">
                  {visibleReports.map((rep) => {
                    const isChecked = selectedIds.has(rep.id);
                    const isEditingNote = editingNoteId === rep.id;
                    const isConfirmDel = confirmDeleteId === rep.id;
                    return (
                      <div key={rep.id} className={`usp-admin-item ${isChecked ? "is-selected" : ""}`}>
                        <div className="usp-admin-item-head">
                          <div className="usp-admin-item-badges">
                            <input
                              type="checkbox"
                              className="usp-admin-check"
                              checked={isChecked}
                              onChange={() => toggleSelect(rep.id)}
                              aria-label="تحديد البلاغ للنسخ الجماعي"
                            />
                            <span className={`usp-status-pill is-${rep.status}`}>
                              {REPORT_STATUS_LABELS[rep.status]}
                            </span>
                            <span className="usp-ctx-chip">{rep.subject_name || rep.subject_code.toUpperCase()}</span>
                            <span className="usp-ctx-chip is-muted">
                              {ISSUE_TYPE_LABELS[rep.issue_type] || rep.issue_type}
                            </span>
                            {rep.item_ref && <span className="usp-ctx-chip is-ref">{rep.item_ref}</span>}
                            <span className="usp-admin-id" title={rep.id}>#{rep.id.slice(0, 8)}</span>
                          </div>
                          <span className="usp-admin-date usp-num" dir="ltr">
                            {formatLatinDateTime(rep.created_at)}
                          </span>
                        </div>

                        {rep.item_label && <div className="usp-admin-title">{rep.item_label}</div>}
                        {rep.description ? (
                          <p className="usp-admin-desc">{rep.description}</p>
                        ) : (
                          <p className="usp-admin-desc is-muted">(بدون وصف إضافي من الطالب)</p>
                        )}
                        {rep.reporter_name && (
                          <div className="usp-admin-meta">المُبلّغ: {rep.reporter_name}</div>
                        )}

                        {rep.admin_note && !isEditingNote && (
                          <div className="usp-admin-saved-note">
                            <b>ملاحظة المشرف:</b> {rep.admin_note}
                          </div>
                        )}

                        {isEditingNote && (
                          <div className="usp-admin-note-editor">
                            <input
                              type="text"
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="اكتب ملاحظة داخلية أو ملخص الإصلاح..."
                              maxLength={600}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={busyId === rep.id}
                              onClick={async () => {
                                await applyStatusUpdate("content_reports", rep.id, rep.status, noteDraft.trim());
                                setEditingNoteId(null);
                              }}
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingNoteId(null)}
                            >
                              إلغاء
                            </button>
                          </div>
                        )}

                        <div className="usp-admin-actions">
                          {/* زر نسخ كبرومبت للوكيل */}
                          <button
                            type="button"
                            className={`btn btn-sm usp-prompt-btn ${copiedId === rep.id ? "is-copied" : ""}`}
                            onClick={async () => {
                              const ok = await copyToClipboard(buildReportAgentPrompt(rep));
                              if (ok) flashCopied(rep.id);
                            }}
                            title="نسخ تفاصيل هذا البلاغ كبرومبت جاهز للصقه للوكيل"
                          >
                            <Icons.Copy size={13} />
                            <span>{copiedId === rep.id ? "تم النسخ" : "نسخ كبرومبت"}</span>
                          </button>

                          {onJumpToReportedItem && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                onClose();
                                onJumpToReportedItem(rep.subject_code, rep.view_type, rep.item_ref);
                              }}
                            >
                              <Icons.Jump size={13} />
                              <span>فتح الموضع</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setEditingNoteId(isEditingNote ? null : rep.id);
                              setNoteDraft(rep.admin_note || "");
                            }}
                          >
                            <Icons.Pen size={12} />
                            <span>ملاحظة</span>
                          </button>

                          <div className="usp-admin-status-group">
                            {rep.status !== "resolved" && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busyId === rep.id}
                                onClick={() =>
                                  applyStatusUpdate("content_reports", rep.id, "resolved", rep.admin_note || "", {
                                    recordUndo: true,
                                    prevStatus: rep.status,
                                    prevNote: rep.admin_note || "",
                                    label: `تم تعليم البلاغ #${rep.id.slice(0, 6)} كمُصلَح`
                                  })
                                }
                              >
                                <Icons.Check size={13} />
                                <span>تم الإصلاح</span>
                              </button>
                            )}
                            {rep.status !== "in_progress" && rep.status !== "resolved" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyId === rep.id}
                                onClick={() =>
                                  applyStatusUpdate("content_reports", rep.id, "in_progress", rep.admin_note || "", {
                                    recordUndo: true,
                                    prevStatus: rep.status,
                                    prevNote: rep.admin_note || "",
                                    label: `تم نقل البلاغ #${rep.id.slice(0, 6)} إلى قيد المعالجة`
                                  })
                                }
                              >
                                <span>قيد المعالجة</span>
                              </button>
                            )}
                            {rep.status !== "pending" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyId === rep.id}
                                onClick={() =>
                                  applyStatusUpdate("content_reports", rep.id, "pending", rep.admin_note || "", {
                                    recordUndo: true,
                                    prevStatus: rep.status,
                                    prevNote: rep.admin_note || "",
                                    label: `أُعيد البلاغ #${rep.id.slice(0, 6)} لقائمة المراجعة`
                                  })
                                }
                              >
                                <Icons.Reset size={12} />
                                <span>إعادة للمراجعة</span>
                              </button>
                            )}
                            {rep.status !== "dismissed" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyId === rep.id}
                                onClick={() =>
                                  applyStatusUpdate("content_reports", rep.id, "dismissed", rep.admin_note || "", {
                                    recordUndo: true,
                                    prevStatus: rep.status,
                                    prevNote: rep.admin_note || "",
                                    label: `تم تجاهل البلاغ #${rep.id.slice(0, 6)} (يمكنك التراجع الآن أو استرجاعه من تبويب المتجاهَلة)`
                                  })
                                }
                              >
                                <span>تجاهل</span>
                              </button>
                            )}
                            {rep.status === "dismissed" &&
                              (isConfirmDel ? (
                                <span className="usp-confirm-del">
                                  <button
                                    type="button"
                                    className="btn btn-sm is-danger"
                                    disabled={busyId === rep.id}
                                    onClick={() => handleDeleteConfirmed("content_reports", rep.id)}
                                  >
                                    تأكيد الحذف
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setConfirmDeleteId(null)}
                                  >
                                    إلغاء
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm is-danger-ghost"
                                  onClick={() => setConfirmDeleteId(rep.id)}
                                >
                                  حذف نهائي
                                </button>
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : visibleRequests.length === 0 ? (
              <div className="usp-admin-empty">
                لا توجد طلبات مواد في هذا التصنيف حالياً. يمكنك الضغط على بطاقة «مرفوضة» أو «الإجمالي» أعلاه لاسترجاع أي طلب سابق.
              </div>
            ) : (
              <div className="usp-admin-list">
                {visibleRequests.map((req) => {
                  const isChecked = selectedIds.has(req.id);
                  const isEditingNote = editingNoteId === req.id;
                  const isConfirmDel = confirmDeleteId === req.id;
                  return (
                    <div key={req.id} className={`usp-admin-item ${isChecked ? "is-selected" : ""}`}>
                      <div className="usp-admin-item-head">
                        <div className="usp-admin-item-badges">
                          <input
                            type="checkbox"
                            className="usp-admin-check"
                            checked={isChecked}
                            onChange={() => toggleSelect(req.id)}
                            aria-label="تحديد الطلب للنسخ الجماعي"
                          />
                          <span className={`usp-status-pill is-${req.status}`}>
                            {REQUEST_STATUS_LABELS[req.status]}
                          </span>
                          <span className="usp-ctx-chip">
                            {req.request_kind === "new_subject" ? "مادة جديدة" : "إضافة لمادة"}
                          </span>
                          <span className="usp-ctx-chip is-muted">
                            {CONTENT_TYPE_LABELS[req.content_type] || req.content_type} · ترم{" "}
                            <span className="usp-num">{req.term}</span>
                          </span>
                          <span className="usp-admin-id" title={req.id}>#{req.id.slice(0, 8)}</span>
                        </div>
                        <span className="usp-admin-date usp-num" dir="ltr">
                          {formatLatinDateTime(req.created_at)}
                        </span>
                      </div>

                      <div className="usp-admin-title">
                        {req.subject_name_ar}
                        {req.professor_name ? ` — ${req.professor_name}` : ""}
                      </div>

                      <a
                        href={req.telegram_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="usp-admin-link"
                        dir="ltr"
                      >
                        <Icons.Jump size={13} />
                        <span>{req.telegram_url}</span>
                      </a>

                      {req.notes && <p className="usp-admin-desc">{req.notes}</p>}
                      {req.requester_name && (
                        <div className="usp-admin-meta">مقدم الطلب: {req.requester_name}</div>
                      )}

                      {req.admin_note && !isEditingNote && (
                        <div className="usp-admin-saved-note">
                          <b>ملاحظة المشرف:</b> {req.admin_note}
                        </div>
                      )}

                      {isEditingNote && (
                        <div className="usp-admin-note-editor">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="اكتب ملاحظة داخلية حول قرار الطلب..."
                            maxLength={600}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busyId === req.id}
                            onClick={async () => {
                              await applyStatusUpdate("subject_requests", req.id, req.status, noteDraft.trim());
                              setEditingNoteId(null);
                            }}
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingNoteId(null)}
                          >
                            إلغاء
                          </button>
                        </div>
                      )}

                      <div className="usp-admin-actions">
                        <button
                          type="button"
                          className={`btn btn-sm usp-prompt-btn ${copiedId === req.id ? "is-copied" : ""}`}
                          onClick={async () => {
                            const ok = await copyToClipboard(buildRequestAgentPrompt(req));
                            if (ok) flashCopied(req.id);
                          }}
                          title="نسخ تفاصيل هذا الطلب كبرومبت جاهز للصقه للوكيل"
                        >
                          <Icons.Copy size={13} />
                          <span>{copiedId === req.id ? "تم النسخ" : "نسخ كبرومبت"}</span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setEditingNoteId(isEditingNote ? null : req.id);
                            setNoteDraft(req.admin_note || "");
                          }}
                        >
                          <Icons.Pen size={12} />
                          <span>ملاحظة</span>
                        </button>

                        <div className="usp-admin-status-group">
                          {req.status !== "approved" && req.status !== "completed" && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={busyId === req.id}
                              onClick={() =>
                                applyStatusUpdate("subject_requests", req.id, "approved", req.admin_note || "", {
                                  recordUndo: true,
                                  prevStatus: req.status,
                                  prevNote: req.admin_note || "",
                                  label: `تمت الموافقة على طلب «${req.subject_name_ar}»`
                                })
                              }
                            >
                              <Icons.Check size={13} />
                              <span>موافقة</span>
                            </button>
                          )}
                          {req.status !== "completed" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyId === req.id}
                              onClick={() =>
                                applyStatusUpdate("subject_requests", req.id, "completed", req.admin_note || "", {
                                  recordUndo: true,
                                  prevStatus: req.status,
                                  prevNote: req.admin_note || "",
                                  label: `تم تعليم طلب «${req.subject_name_ar}» كمكتمل`
                                })
                              }
                            >
                              <span>تمت الإضافة</span>
                            </button>
                          )}
                          {req.status !== "pending" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyId === req.id}
                              onClick={() =>
                                applyStatusUpdate("subject_requests", req.id, "pending", req.admin_note || "", {
                                  recordUndo: true,
                                  prevStatus: req.status,
                                  prevNote: req.admin_note || "",
                                  label: `أُعيد طلب «${req.subject_name_ar}» لقائمة الانتظار`
                                })
                              }
                            >
                              <Icons.Reset size={12} />
                              <span>إعادة للانتظار</span>
                            </button>
                          )}
                          {req.status !== "rejected" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyId === req.id}
                              onClick={() =>
                                applyStatusUpdate("subject_requests", req.id, "rejected", req.admin_note || "", {
                                  recordUndo: true,
                                  prevStatus: req.status,
                                  prevNote: req.admin_note || "",
                                  label: `تم رفض طلب «${req.subject_name_ar}» (يمكنك التراجع الآن أو استرجاعه من تبويب المرفوضة)`
                                })
                              }
                            >
                              <Icons.Cross size={13} />
                              <span>رفض</span>
                            </button>
                          )}
                          {req.status === "rejected" &&
                            (isConfirmDel ? (
                              <span className="usp-confirm-del">
                                <button
                                  type="button"
                                  className="btn btn-sm is-danger"
                                  disabled={busyId === req.id}
                                  onClick={() => handleDeleteConfirmed("subject_requests", req.id)}
                                >
                                  تأكيد الحذف
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  إلغاء
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm is-danger-ghost"
                                onClick={() => setConfirmDeleteId(req.id)}
                              >
                                حذف نهائي
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
