// ==============================================================================
// المنصة التعليمية الموحدة — قسم الاختبارات والمعاينة الحية داخل لوحة المشرف (Tests)
// Live Preview of 80% Genuine-Watch Appreciation Modal · Clear Trigger Rules
// Local SW / 256KB Video Cache & Visitor Identity Diagnostics (Zero DB Pollution)
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Icons } from "../icons/SvgIcons";
import { VideoAppreciationModal } from "../slides/VideoAppreciationModal";
import {
  clearAppreciationSeenForSubject,
  evaluateSubjectGenuineWatch,
  hasSeenAppreciationForSubject,
  OWNER_CONTACT,
  type SubjectGenuineWatchSummary
} from "../../lib/videoAppreciation";
import {
  getSubjectVideoGroups,
  type VideoExplainerManifest
} from "../../lib/videoExplainers";
import {
  clearAllCachedVideos,
  formatBytesCompact,
  listAllCachedVideos
} from "../../lib/videoDownloadCache";
import {
  getAllVideoResumePositions,
  getVisitorIdSync,
  isAnalyticsExcluded
} from "../../lib/analyticsService";
import type { SubjectMeta } from "../../types";

interface AdminTestsPanelProps {
  manifest: VideoExplainerManifest | null;
  subjects: SubjectMeta[];
  currentSubjectCode: string;
  authUserId: string | null;
}

interface CacheDiagState {
  swActive: boolean;
  coreCacheName: string;
  videoCount: number;
  completeCount: number;
  totalBytes: number;
}

export const AdminTestsPanel: React.FC<AdminTestsPanelProps> = ({
  manifest,
  subjects,
  currentSubjectCode,
  authUserId
}) => {
  const videoSubjects = useMemo(() => {
    if (!manifest?.subjects) return [];
    const nameMap = new Map<string, string>();
    for (const s of subjects) nameMap.set(s.code.toLowerCase(), s.name_ar);

    return Object.keys(manifest.subjects)
      .map((code) => {
        const groups = getSubjectVideoGroups(manifest, code);
        return {
          code,
          nameAr: nameMap.get(code.toLowerCase()) || code.toUpperCase(),
          count: groups.length
        };
      })
      .filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [manifest, subjects]);

  const [selectedSub, setSelectedSub] = useState<string>(() => {
    const hasCur = videoSubjects.some((s) => s.code === currentSubjectCode);
    if (hasCur) return currentSubjectCode;
    return videoSubjects[0]?.code || currentSubjectCode || "cg";
  });

  useEffect(() => {
    if (videoSubjects.length > 0 && !videoSubjects.some((s) => s.code === selectedSub)) {
      const hasCur = videoSubjects.some((s) => s.code === currentSubjectCode);
      setSelectedSub(hasCur ? currentSubjectCode : videoSubjects[0].code);
    }
  }, [videoSubjects, selectedSub, currentSubjectCode]);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [diagTick, setDiagTick] = useState(0);
  const [cacheDiag, setCacheDiag] = useState<CacheDiagState>({
    swActive: false,
    coreCacheName: "",
    videoCount: 0,
    completeCount: 0,
    totalBytes: 0
  });
  const [clearingCache, setClearingCache] = useState(false);

  const selectedMeta = useMemo(
    () => videoSubjects.find((s) => s.code === selectedSub) || null,
    [videoSubjects, selectedSub]
  );

  const realSummary = useMemo(
    () => evaluateSubjectGenuineWatch(manifest, selectedSub),
    [manifest, selectedSub, diagTick]
  );

  const seenAlready = useMemo(
    () => hasSeenAppreciationForSubject(selectedSub),
    [selectedSub, diagTick]
  );

  const simulatedSummary = useMemo<SubjectGenuineWatchSummary>(() => {
    const total = Math.max(1, realSummary.totalVideos || selectedMeta?.count || 9);
    const required = Math.ceil(total * 0.8);
    const pct = Math.max(85, Math.min(96, Math.round((required / total) * 100)));
    return {
      subjectCode: selectedSub,
      totalVideos: total,
      genuinelyWatchedVideos: required,
      requiredVideos: required,
      overallGenuinePct: pct,
      qualified: true
    };
  }, [realSummary.totalVideos, selectedMeta?.count, selectedSub]);

  const loadDiagnostics = useCallback(async () => {
    const swActive = Boolean(typeof navigator !== "undefined" && navigator.serviceWorker?.controller);
    let coreCacheName = "";
    try {
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        coreCacheName = keys.find((k) => k.startsWith("usp-core-")) || "";
      }
    } catch {}
    const cachedVids = await listAllCachedVideos().catch(() => []);
    const activeVids = cachedVids.filter((v) => v.downloadedBytes > 0);
    setCacheDiag({
      swActive,
      coreCacheName,
      videoCount: activeVids.length,
      completeCount: activeVids.filter((v) => v.complete).length,
      totalBytes: activeVids.reduce((acc, v) => acc + (v.downloadedBytes || 0), 0)
    });
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics, diagTick]);

  const resumeCount = useMemo(() => {
    void diagTick;
    return Object.keys(getAllVideoResumePositions()).length;
  }, [diagTick]);

  const visitorId = getVisitorIdSync();
  const excluded = isAnalyticsExcluded();
  const isGhPagesHost =
    typeof window !== "undefined" && /\.github\.io$/i.test(window.location.hostname);

  return (
    <div className="usp-tests-panel">
      {/* 1. بطاقة معاينة واختبار إشعار الشكر لمن شاهد >= 80% بمشاهدة حقيقية */}
      <div className="usp-test-card is-featured">
        <div className="usp-test-card-head">
          <div className="usp-test-title-wrap">
            <span className="usp-vip-pill">
              <Icons.Heart size={12} />
              <span>إشعار الشكر والطلب الخاص (80% مشاهدة حقيقية)</span>
            </span>
            <h3>معاينة الإشعار وآلية عمله وتوقيت ظهوره</h3>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setPreviewOpen(true)}
          >
            <Icons.Eye size={14} />
            <span>معاينة الإشعار الآن</span>
          </button>
        </div>

        <ul className="usp-test-rules">
          <li>
            <b>شرط التأهل (مقاوم للقفز والتقديم):</b> يُحسب حصراً من قناع المشاهدة المستمرة (
            <span className="usp-num">20</span> شريحة × <span className="usp-num">5%</span> لكل فيديو).
            يتأهل الطالب عند مشاهدة <b className="usp-num">80%</b> فأكثر من فيديوهات المادة (على الأقل{" "}
            <span className="usp-num">16/20</span> شريحة لكل فيديو) أو <b className="usp-num">80%</b> من
            إجمالي مدة شروحات المادة بمشاهدة فعلية.
          </li>
          <li>
            <b>متى يظهر بالضبط (بدون مقاطعة):</b> يظهر مرة واحدة فقط لكل مادة فور{" "}
            <b>إغلاق مشغّل الفيديو</b> بعد تجاوز <span className="usp-num">80%</span>، أو بعد{" "}
            <b>إنهاء آخر حلقة</b> في المادة بـ <span className="usp-num">0.9</span> ثانية (مع الخروج
            التلقائي من ملء الشاشة).
          </li>
          <li>
            <b>عدم الإزعاج والبقاء متاحاً:</b> يُحفظ في المتصفح ويُزامَن سحابياً مع الحساب لئلا يتكرر،
            وتبقى بعده بطاقة شكر مختصرة داخل قسم «فيديوهات Pip» فيها نفس أزرار تيليجرام (
            <bdi dir="ltr">@{OWNER_CONTACT.telegramUsername}</bdi>) وواتساب (
            <bdi dir="ltr">{OWNER_CONTACT.whatsappDisplay}</bdi>).
          </li>
        </ul>

        <div className="usp-test-controls-row">
          <label className="usp-test-select-label">
            <span>اختر مادة للمعاينة:</span>
            <select
              className="usp-admin-select"
              value={selectedSub}
              onChange={(e) => setSelectedSub(e.target.value)}
            >
              {videoSubjects.length === 0 ? (
                <option value={selectedSub}>{selectedSub.toUpperCase()}</option>
              ) : (
                videoSubjects.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.nameAr} ({s.code.toUpperCase()}) · {s.count} فيديو (الحد: {Math.ceil(s.count * 0.8)})
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="usp-test-status-pills">
            <span className="usp-ctx-chip is-muted">
              تقدّم جهازك الحالي:{" "}
              <b className="usp-num">{realSummary.overallGenuinePct}%</b> (
              <span className="usp-num">{realSummary.genuinelyWatchedVideos}</span> /{" "}
              <span className="usp-num">{realSummary.totalVideos}</span>)
            </span>
            <span className={`usp-ctx-chip ${seenAlready ? "is-ref" : "is-muted"}`}>
              حالة الظهور على جهازك: {seenAlready ? "ظهر سابقاً" : "لم يظهر بعد"}
            </span>
          </div>
        </div>

        <div className="usp-test-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setPreviewOpen(true)}
          >
            <Icons.Eye size={14} />
            <span>فتح معاينة الإشعار ({selectedMeta?.nameAr || selectedSub.toUpperCase()})</span>
          </button>

          <button
            type="button"
            className="btn btn-sm"
            disabled={!seenAlready}
            onClick={() => {
              clearAppreciationSeenForSubject(selectedSub);
              setDiagTick((n) => n + 1);
            }}
            title="يعيد تصفير سجل الظهور المحلي لهذه المادة لتتمكن من إعادة تجربة ظهوره التلقائي"
          >
            <Icons.Reset size={13} />
            <span>تصفير حالة الظهور لهذه المادة</span>
          </button>
        </div>
      </div>

      {/* 2. بطاقة تشخيص محرك الفيديو الموحّد 256 KB (SW + IndexedDB) */}
      <div className="usp-test-card">
        <div className="usp-test-card-head">
          <div className="usp-test-title-wrap">
            <h3>تشخيص محرك الفيديو الموحّد (0 بايت استهلاك مكرر)</h3>
            <p className="usp-test-sub">
              كل جزء <bdi dir="ltr">256 KB</bdi> يُشاهد أونلاين يُحفظ تلقائياً في{" "}
              <bdi dir="ltr">usp_video_cache_v2</bdi> ويكمل عليه المحمّل الاستئنافي بدون إعادة تنزيل.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setDiagTick((n) => n + 1)}
          >
            <Icons.Rotate size={13} />
            <span>فحص الآن</span>
          </button>
        </div>

        <div className="usp-test-diag-grid">
          <div className="usp-test-diag-item">
            <span>حالة Service Worker</span>
            <b className={cacheDiag.swActive ? "is-ok" : "is-warn"}>
              {cacheDiag.swActive ? "مفعّل ومسيطر" : "غير نشط (حدّث الصفحة)"}
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>إصدار الكاش النشط</span>
            <b className="usp-num" dir="ltr">
              {cacheDiag.coreCacheName || "—"}
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>فيديوهات محفوظة محلياً</span>
            <b className="usp-num">
              {cacheDiag.videoCount} (مكتمل {cacheDiag.completeCount})
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>الحجم المخزّن على جهازك</span>
            <b className="usp-num" dir="ltr">
              {formatBytesCompact(cacheDiag.totalBytes)}
            </b>
          </div>
        </div>

        {cacheDiag.videoCount > 0 && (
          <div className="usp-test-actions">
            <button
              type="button"
              className="btn btn-sm"
              disabled={clearingCache}
              onClick={async () => {
                if (!window.confirm("تفريغ كاش الفيديوهات المحلي على جهازك لتجربة التحميل من الصفر؟")) {
                  return;
                }
                setClearingCache(true);
                await clearAllCachedVideos();
                setClearingCache(false);
                setDiagTick((n) => n + 1);
              }}
            >
              <Icons.Trash size={13} />
              <span>{clearingCache ? "جارٍ التفريغ..." : "تفريغ كاش الفيديوهات (لهذا الجهاز)"}</span>
            </button>
          </div>
        )}
      </div>

      {/* 3. بطاقة تشخيص عدّاد الزوار بدون تكرار */}
      <div className="usp-test-card">
        <div className="usp-test-card-head">
          <div className="usp-test-title-wrap">
            <h3>تشخيص هوية الزائر وعدّاد عدم التكرار</h3>
            <p className="usp-test-sub">
              معرّف دائم في 3 طبقات (<bdi dir="ltr">LS + Cookie + IDB</bdi>) يدمج الزائر المجهول
              بحسابه ذرياً عند الدخول عبر <bdi dir="ltr">auth.uid()</bdi>.
            </p>
          </div>
        </div>

        <div className="usp-test-diag-grid">
          <div className="usp-test-diag-item">
            <span>مسار الإرسال</span>
            <b className="usp-num" dir="ltr">
              {isGhPagesHost ? "GitHub Pages (RPC)" : "Vercel (/api/analytics)"}
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>استثناء جهازك</span>
            <b className={excluded ? "is-ok" : "is-warn"}>
              {excluded ? "مستثنى من العداد" : "يُحتسب كزائر"}
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>معرّف المتصفح</span>
            <b className="usp-num" dir="ltr">
              {visitorId ? `${visitorId.slice(0, 10)}...` : "غير مُنشأ"}
            </b>
          </div>
          <div className="usp-test-diag-item">
            <span>الحساب / مواضع الاستئناف</span>
            <b className="usp-num">
              {authUserId ? "مسجّل دخول" : "زائر"} · {resumeCount} فيديو
            </b>
          </div>
        </div>
      </div>

      {/* المعاينة الحية الفعلية لنافذة إشعار الشكر (فوق لوحة المشرف بدون تعديل localStorage!) */}
      <VideoAppreciationModal
        isOpen={previewOpen}
        subjectName={selectedMeta?.nameAr || selectedSub.toUpperCase()}
        summary={simulatedSummary}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
};
