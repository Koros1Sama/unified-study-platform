// ==============================================================================
// المنصة التعليمية الموحدة — نافذة الحساب وتسجيل الدخول الاختياري والمزامنة السحابية
// Optional Login / Sign Up / Password Reset / Cloud Sync Dashboard · Zero Emojis
// ==============================================================================

import React, { useState, useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import { Icons } from "../icons/SvgIcons";
import {
  AuthSyncService,
  getUserDisplayName,
  getUserInitials,
  isCloudAuthReady,
  translateAuthError,
  type CloudSyncStatus,
  type CloudSyncSummary
} from "../../lib/authSyncService";

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  syncStatus: CloudSyncStatus;
  syncSummary: CloudSyncSummary | null;
  isOnline: boolean;
  onManualSync: () => Promise<void>;
  onUserUpdated: (user: User | null) => void;
  onSuccessToast?: (msg: string) => void;
}

type AuthTab = "signin" | "signup" | "reset";

function formatSyncTime(iso?: string): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  user,
  syncStatus,
  syncSummary,
  isOnline,
  onManualSync,
  onUserUpdated,
  onSuccessToast
}) => {
  const [tab, setTab] = useState<AuthTab>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // حقول إدارة الحساب بعد تسجيل الدخول
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [changingPass, setChangingPass] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (user) {
      setNameDraft(getUserDisplayName(user));
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, user, onClose]);

  if (!isOpen) return null;

  const cloudReady = isCloudAuthReady();

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!cloudReady) {
      setErrorMsg("خدمة المزامنة السحابية غير مفعّلة في هذه النسخة المحلية.");
      return;
    }
    if (!isOnline) {
      setErrorMsg("أنت غير متصل بالإنترنت حالياً — يمكنك المتابعة كضيف وسيتم الحفظ محلياً.");
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("أدخل بريداً إلكترونياً صحيحاً.");
      return;
    }

    if (tab === "reset") {
      setBusy(true);
      try {
        await AuthSyncService.resetPassword(cleanEmail);
        setInfoMsg("تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.");
      } catch (err) {
        setErrorMsg(translateAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg("كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.");
      return;
    }

    if (tab === "signup" && password !== confirmPassword) {
      setErrorMsg("كلمتا المرور غير متطابقتين.");
      return;
    }

    setBusy(true);
    try {
      if (tab === "signin") {
        const signedIn = await AuthSyncService.signIn(cleanEmail, password);
        onUserUpdated(signedIn);
        onSuccessToast?.("تم تسجيل الدخول — جارٍ مزامنة تقدمك ودرجاتك سحابياً.");
        setPassword("");
        setConfirmPassword("");
      } else {
        const res = await AuthSyncService.signUp(cleanEmail, password, displayName);
        if (res.session && res.user) {
          onUserUpdated(res.user);
          onSuccessToast?.("تم إنشاء حسابك وحفظ تقدمك المحلي سحابياً بنجاح.");
          setPassword("");
          setConfirmPassword("");
        } else {
          setInfoMsg("تم إنشاء الحساب — تفقد بريدك الإلكتروني لتأكيد التفعيل ثم سجّل الدخول.");
          setTab("signin");
        }
      }
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveName = async () => {
    const clean = nameDraft.trim();
    if (!clean) {
      setErrorMsg("أدخل اسماً صالحاً.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await AuthSyncService.updateDisplayName(clean);
      onUserUpdated(updated);
      setEditingName(false);
      onSuccessToast?.("تم تحديث اسم العرض بنجاح.");
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.length < 6) {
      setErrorMsg("كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.");
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setErrorMsg("كلمتا المرور غير متطابقتين.");
      return;
    }
    setBusy(true);
    try {
      await AuthSyncService.updatePassword(newPassword);
      setNewPassword("");
      setNewPasswordConfirm("");
      setChangingPass(false);
      setInfoMsg("تم تحديث كلمة المرور بنجاح.");
      onSuccessToast?.("تم تحديث كلمة المرور بنجاح.");
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await AuthSyncService.signOut();
      onUserUpdated(null);
      onSuccessToast?.("تم تسجيل الخروج — بياناتك المحلية ما زالت محفوظة على هذا الجهاز.");
      onClose();
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const syncStatusLabel =
    syncStatus === "syncing"
      ? "جارٍ المزامنة السحابية..."
      : syncStatus === "synced"
        ? `متزامن سحابياً · ${formatSyncTime(syncSummary?.syncedAt)}`
        : syncStatus === "offline"
          ? "وضع أوفلاين · محفوظ محلياً"
          : syncStatus === "error"
            ? "تعذر التزامن مؤقتاً · محفوظ محلياً"
            : "جاهز للمزامنة السحابية";

  return (
    <div
      id="authModal"
      className="usp-auth-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="الحساب والمزامنة السحابية"
      onClick={onClose}
    >
      <div className="usp-auth-card" onClick={(e) => e.stopPropagation()}>
        {/* الترويسة */}
        <div className="usp-auth-head">
          <div className="usp-auth-head-brand">
            <div className="usp-auth-emblem">
              {user ? <Icons.CloudCheck size={20} /> : <Icons.Cloud size={20} />}
            </div>
            <div>
              <div className="usp-auth-title-row">
                <h2>{user ? "حسابك والمزامنة السحابية" : "حفظ التقدم والمزامنة"}</h2>
                {!user && <span className="usp-auth-opt-pill">اختياري 100%</span>}
              </div>
              <p className="usp-auth-sub">
                {user
                  ? "تقدمك، علاماتك، ودرجاتك محفوظة ومتزامنة تلقائياً عبر أجهزتك"
                  : "سجّل دخولك لمزامنة دراستك ودرجاتك بين الجوال واللابتوب، أو واصل كضيف بحرية"}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onClose}
            aria-label="إغلاق نافذة الحساب"
          >
            <Icons.Cross size={18} />
          </button>
        </div>

        {/* التنبيهات */}
        {errorMsg && (
          <div className="usp-auth-alert is-err" role="alert">
            <Icons.Alert size={16} />
            <span>{errorMsg}</span>
          </div>
        )}
        {infoMsg && (
          <div className="usp-auth-alert is-ok" role="status">
            <Icons.Check size={16} />
            <span>{infoMsg}</span>
          </div>
        )}

        {user ? (
          /* ===================== لوحة الحساب المسجّل ===================== */
          <div className="usp-auth-account">
            <div className="usp-auth-profile-box">
              <div className="usp-auth-avatar">{getUserInitials(user)}</div>
              <div className="usp-auth-profile-meta">
                {editingName ? (
                  <div className="usp-auth-name-edit">
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      placeholder="اسمك المعروض"
                      maxLength={48}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busy}
                      onClick={handleSaveName}
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setEditingName(false);
                        setNameDraft(getUserDisplayName(user));
                      }}
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <div className="usp-auth-name-row">
                    <strong>{getUserDisplayName(user)}</strong>
                    <button
                      type="button"
                      className="usp-auth-inline-btn"
                      onClick={() => setEditingName(true)}
                      title="تعديل الاسم"
                    >
                      <Icons.Pen size={12} />
                      <span>تعديل</span>
                    </button>
                  </div>
                )}
                <div className="usp-auth-email" dir="ltr">
                  {user.email}
                </div>
                <div className={`usp-auth-sync-pill is-${syncStatus}`}>
                  <span className="usp-sync-dot" />
                  <span>{syncStatusLabel}</span>
                </div>
              </div>
            </div>

            {/* إحصائيات البيانات المتزامنة */}
            <div className="usp-auth-kpis">
              <div className="usp-auth-kpi">
                <span className="val">{syncSummary?.answeredCount ?? 0}</span>
                <span className="lbl">سؤال محلول</span>
              </div>
              <div className="usp-auth-kpi">
                <span className="val">{syncSummary?.seenSlidesCount ?? 0}</span>
                <span className="lbl">شريحة مقروءة</span>
              </div>
              <div className="usp-auth-kpi">
                <span className="val">{syncSummary?.bookmarksCount ?? 0}</span>
                <span className="lbl">علامة مرجعية</span>
              </div>
              <div className="usp-auth-kpi">
                <span className="val">{syncSummary?.gradedCoursesCount ?? 0}</span>
                <span className="lbl">مادة مرصودة</span>
              </div>
            </div>

            {/* أزرار المزامنة والأمان */}
            <div className="usp-auth-actions-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || syncStatus === "syncing" || !isOnline}
                onClick={async () => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  try {
                    await onManualSync();
                    setInfoMsg("تمت المزامنة السحابية ودمج التقدم بنجاح.");
                  } catch (err) {
                    setErrorMsg(translateAuthError(err));
                  }
                }}
              >
                <Icons.Reset
                  size={15}
                  className={syncStatus === "syncing" ? "usp-spin" : undefined}
                />
                <span>{syncStatus === "syncing" ? "جارٍ المزامنة..." : "مزامنة الآن"}</span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => {
                  setChangingPass((v) => !v);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
              >
                <Icons.Lock size={15} />
                <span>تغيير كلمة المرور</span>
              </button>
            </div>

            {changingPass && (
              <form className="usp-auth-subform" onSubmit={handleChangePassword}>
                <div className="usp-auth-field">
                  <label htmlFor="authNewPass">كلمة المرور الجديدة</label>
                  <div className="usp-auth-input-wrap">
                    <Icons.Lock size={15} />
                    <input
                      id="authNewPass"
                      type={showPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="6 أحرف على الأقل"
                      minLength={6}
                      required
                    />
                  </div>
                </div>
                <div className="usp-auth-field">
                  <label htmlFor="authNewPass2">تأكيد كلمة المرور الجديدة</label>
                  <div className="usp-auth-input-wrap">
                    <Icons.Lock size={15} />
                    <input
                      id="authNewPass2"
                      type={showPassword ? "text" : "password"}
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      placeholder="أعد كتابة كلمة المرور"
                      minLength={6}
                      required
                    />
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setChangingPass(false)}
                  >
                    إلغاء
                  </button>
                  <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
                    {busy ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}
                  </button>
                </div>
              </form>
            )}

            <div className="usp-auth-signout-bar">
              <span className="usp-auth-signout-note">
                عند تسجيل الخروج تبقى بياناتك المحلية محفوظة على هذا الجهاز دون حذف.
              </span>
              <button
                type="button"
                className="btn btn-sm usp-auth-logout-btn"
                disabled={busy}
                onClick={handleSignOut}
              >
                <Icons.LogOut size={14} />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        ) : (
          /* ===================== شاشة تسجيل الدخول / إنشاء حساب ===================== */
          <div className="usp-auth-guest">
            {/* شريط المزايا المختصر */}
            <div className="usp-auth-perks">
              <span>
                <Icons.Check size={13} />
                مزامنة الإجابات والشرائح المقروءة
              </span>
              <span>
                <Icons.Check size={13} />
                حفظ حاسبة الدرجات والمعدل
              </span>
              <span>
                <Icons.Check size={13} />
                دمج ذكي بدون فقدان التقدم المحلي
              </span>
            </div>

            {/* التبويبات */}
            <div className="usp-auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "signin"}
                className={`usp-auth-tab ${tab === "signin" ? "active" : ""}`}
                onClick={() => {
                  setTab("signin");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "signup"}
                className={`usp-auth-tab ${tab === "signup" ? "active" : ""}`}
                onClick={() => {
                  setTab("signup");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
              >
                إنشاء حساب جديد
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "reset"}
                className={`usp-auth-tab ${tab === "reset" ? "active" : ""}`}
                onClick={() => {
                  setTab("reset");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
              >
                استعادة كلمة المرور
              </button>
            </div>

            <form className="usp-auth-form" onSubmit={handleAuthSubmit}>
              {tab === "signup" && (
                <div className="usp-auth-field">
                  <label htmlFor="authDisplayName">الاسم (اختياري)</label>
                  <div className="usp-auth-input-wrap">
                    <Icons.User size={15} />
                    <input
                      id="authDisplayName"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="مثال: أحمد محمد"
                      maxLength={48}
                      autoComplete="name"
                    />
                  </div>
                </div>
              )}

              <div className="usp-auth-field">
                <label htmlFor="authEmail">البريد الإلكتروني</label>
                <div className="usp-auth-input-wrap">
                  <Icons.Mail size={15} />
                  <input
                    id="authEmail"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              {tab !== "reset" && (
                <div className="usp-auth-field">
                  <label htmlFor="authPassword">كلمة المرور</label>
                  <div className="usp-auth-input-wrap">
                    <Icons.Lock size={15} />
                    <input
                      id="authPassword"
                      type={showPassword ? "text" : "password"}
                      dir={password ? "ltr" : "rtl"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="6 أحرف على الأقل"
                      minLength={6}
                      autoComplete={tab === "signin" ? "current-password" : "new-password"}
                      required
                    />
                    <button
                      type="button"
                      className="usp-auth-eye-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    >
                      {showPassword ? <Icons.EyeOff size={15} /> : <Icons.Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}

              {tab === "signup" && (
                <div className="usp-auth-field">
                  <label htmlFor="authConfirmPassword">تأكيد كلمة المرور</label>
                  <div className="usp-auth-input-wrap">
                    <Icons.Lock size={15} />
                    <input
                      id="authConfirmPassword"
                      type={showPassword ? "text" : "password"}
                      dir={confirmPassword ? "ltr" : "rtl"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="أعد كتابة كلمة المرور"
                      minLength={6}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary usp-auth-submit"
                disabled={busy || !cloudReady}
              >
                {busy
                  ? "جارٍ المعالجة..."
                  : tab === "signin"
                    ? "تسجيل الدخول والمزامنة"
                    : tab === "signup"
                      ? "إنشاء الحساب ومزامنة تقدمي"
                      : "إرسال رابط استعادة كلمة المرور"}
              </button>
            </form>

            <div className="usp-auth-guest-foot">
              <button type="button" className="usp-auth-guest-btn" onClick={onClose}>
                المتابعة كضيف بدون حساب (الحفظ المحلي يعمل تلقائياً)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
