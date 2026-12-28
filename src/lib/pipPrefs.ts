// ==============================================================================
// المنصة التعليمية الموحدة — إعدادات وحالة Pip الذكية (Quality + Battery + Events)
// Persists user quality preference, battery auto-downgrade policy, live active tier,
// and a lightweight event bus so Pip reacts organically across study activities.
// ==============================================================================

import { useEffect, useState } from "react";
import type { PipCapabilityReason, PipRuntimeTier } from "../vendor/flx-pip";

export type PipQualityMode = "auto" | "3d" | "2.5d" | "static";

export interface PipPrefs {
  quality: PipQualityMode;
  batterySaver: boolean;
  sound: boolean;
  matchTheme: boolean;
  alwaysFollow: boolean;
}

export interface PipCuratedThemeSkin {
  skin: "carbon-indigo" | "ceramic-indigo" | "adaptive-carbon" | "adaptive-ceramic";
  primary: string;
  secondary: string;
}

// Hand-curated & visually audited across all 11 platform themes (zero muddy/clashing palettes)
const CURATED_THEME_PALETTES: Record<string, { primary: string; secondary: string }> = {
  ocean: { primary: "#2563EB", secondary: "#38BDF8" },
  neon: { primary: "#4F46E5", secondary: "#22D3EE" },
  emerald: { primary: "#0F766E", secondary: "#34D399" },
  amber: { primary: "#4F46E5", secondary: "#F5C464" },
  "amber-classic": { primary: "#4338CA", secondary: "#EAB308" },
  amethyst: { primary: "#6D28D9", secondary: "#C4B5FD" },
  crimson: { primary: "#881337", secondary: "#FDA4AF" },
  rose: { primary: "#701A4B", secondary: "#F9A8D4" },
  sage: { primary: "#2F5E4E", secondary: "#A7F3D0" },
  mist: { primary: "#475569", secondary: "#7DD3FC" },
};

export function resolvePipSkinForTheme(
  themeId: string,
  isLight: boolean,
  matchTheme: boolean
): PipCuratedThemeSkin {
  const defaultSkin = isLight ? "ceramic-indigo" : "carbon-indigo";
  if (!matchTheme || !themeId || themeId === "obsidian") {
    return { skin: defaultSkin, primary: "#6366F1", secondary: "#2DD4BF" };
  }
  const palette = CURATED_THEME_PALETTES[themeId];
  if (!palette) {
    return { skin: defaultSkin, primary: "#6366F1", secondary: "#2DD4BF" };
  }
  return {
    skin: isLight ? "adaptive-ceramic" : "adaptive-carbon",
    primary: palette.primary,
    secondary: palette.secondary,
  };
}

export interface PipLiveStatus {
  tier: PipRuntimeTier;
  reason: PipCapabilityReason;
  batterySupported: boolean;
  batteryLevel: number | null;
  batteryCharging: boolean;
}

export type PipStudyEventKind =
  | "slide-reviewed"
  | "slide-unreviewed"
  | "video-open"
  | "answer-correct"
  | "answer-streak"
  | "answer-wrong"
  | "grade-updated"
  | "download-complete"
  | "glance";

export interface PipStudyEventDetail {
  kind: PipStudyEventKind;
  dx?: number;
  dy?: number;
}

const PIP_PREFS_STORAGE_KEY = "usp_pip_prefs_v1";
const PIP_PREFS_EVENT = "usp-pip-prefs-changed";
const PIP_STATUS_EVENT = "usp-pip-status-changed";
const PIP_STUDY_EVENT = "usp-pip-study-event";
const PIP_RETEST_EVENT = "usp-pip-retest";
const PIP_BG_PAUSE_EVENT = "usp-pip-bg-pause";
const PIP_PERF_CACHE_KEY = "flx_pip_perf_tier_v1";

let pipBackgroundPaused = false;

export function setPipBackgroundPaused(paused: boolean): void {
  if (pipBackgroundPaused === paused) return;
  pipBackgroundPaused = paused;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<boolean>(PIP_BG_PAUSE_EVENT, { detail: paused }));
  }
}

export function usePipBackgroundPaused(): boolean {
  const [paused, setPaused] = useState<boolean>(() => pipBackgroundPaused);
  useEffect(() => {
    const onChange = (ev: Event) => {
      const custom = ev as CustomEvent<boolean>;
      setPaused(typeof custom.detail === "boolean" ? custom.detail : pipBackgroundPaused);
    };
    window.addEventListener(PIP_BG_PAUSE_EVENT, onChange);
    return () => window.removeEventListener(PIP_BG_PAUSE_EVENT, onChange);
  }, []);
  return paused;
}

export const DEFAULT_PIP_PREFS: PipPrefs = {
  quality: "auto",
  batterySaver: true,
  sound: false,
  matchTheme: true,
  alwaysFollow: false,
};

let currentLiveStatus: PipLiveStatus = {
  tier: "2.5d",
  reason: "auto-3d",
  batterySupported: false,
  batteryLevel: null,
  batteryCharging: true,
};

let batteryMonitorInitialized = false;

export function loadPipPrefs(): PipPrefs {
  if (typeof localStorage === "undefined") return { ...DEFAULT_PIP_PREFS };
  try {
    const raw = localStorage.getItem(PIP_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PIP_PREFS };
    const parsed = JSON.parse(raw) as Partial<PipPrefs>;
    const quality: PipQualityMode =
      parsed.quality === "3d" ||
      parsed.quality === "2.5d" ||
      parsed.quality === "static" ||
      parsed.quality === "auto"
        ? parsed.quality
        : "auto";
    return {
      quality,
      batterySaver: typeof parsed.batterySaver === "boolean" ? parsed.batterySaver : true,
      sound: typeof parsed.sound === "boolean" ? parsed.sound : false,
      matchTheme: typeof parsed.matchTheme === "boolean" ? parsed.matchTheme : true,
      alwaysFollow: typeof parsed.alwaysFollow === "boolean" ? parsed.alwaysFollow : false,
    };
  } catch {
    return { ...DEFAULT_PIP_PREFS };
  }
}

export function savePipPrefs(patch: Partial<PipPrefs>): PipPrefs {
  const next: PipPrefs = { ...loadPipPrefs(), ...patch };
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(PIP_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues in private browsing
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<PipPrefs>(PIP_PREFS_EVENT, { detail: next }));
  }
  return next;
}

export function resetPipWatchdogCache(): void {
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(PIP_PERF_CACHE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  if (typeof window !== "undefined") {
    const prefs = loadPipPrefs();
    window.dispatchEvent(new CustomEvent<PipPrefs>(PIP_PREFS_EVENT, { detail: { ...prefs } }));
    window.dispatchEvent(new CustomEvent(PIP_RETEST_EVENT));
  }
}

export function subscribePipRetest(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PIP_RETEST_EVENT, listener);
  return () => window.removeEventListener(PIP_RETEST_EVENT, listener);
}

export function hasPipWatchdogDowngrade(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(PIP_PERF_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { tier?: string };
    return parsed?.tier === "2.5d";
  } catch {
    return false;
  }
}

export function reportPipLiveStatus(patch: Partial<PipLiveStatus>): void {
  const next: PipLiveStatus = { ...currentLiveStatus, ...patch };
  const changed =
    next.tier !== currentLiveStatus.tier ||
    next.reason !== currentLiveStatus.reason ||
    next.batterySupported !== currentLiveStatus.batterySupported ||
    next.batteryLevel !== currentLiveStatus.batteryLevel ||
    next.batteryCharging !== currentLiveStatus.batteryCharging;
  if (!changed) return;
  currentLiveStatus = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<PipLiveStatus>(PIP_STATUS_EVENT, { detail: next }));
  }
}

export function getPipLiveStatus(): PipLiveStatus {
  return currentLiveStatus;
}

export function startGlobalPipBatteryMonitor(): void {
  if (batteryMonitorInitialized || typeof navigator === "undefined") return;
  batteryMonitorInitialized = true;
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{
      level: number;
      charging: boolean;
      addEventListener: (ev: string, cb: () => void) => void;
    }>;
  };
  if (typeof nav.getBattery !== "function") return;
  nav
    .getBattery()
    .then((bat) => {
      const sync = () => {
        reportPipLiveStatus({
          batterySupported: true,
          batteryLevel: typeof bat.level === "number" ? bat.level : 1,
          batteryCharging: Boolean(bat.charging),
        });
      };
      sync();
      bat.addEventListener("levelchange", sync);
      bat.addEventListener("chargingchange", sync);
    })
    .catch(() => {
      reportPipLiveStatus({ batterySupported: false });
    });
}

export function shouldAvoidLoadingPipEngine(prefs: PipPrefs, status: PipLiveStatus): boolean {
  if (prefs.quality === "static") return true;
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  ) {
    return true;
  }
  if (
    prefs.batterySaver &&
    status.batterySupported &&
    !status.batteryCharging &&
    status.batteryLevel !== null &&
    status.batteryLevel <= 0.12
  ) {
    return true;
  }
  return false;
}

export function emitPipStudyEvent(detail: PipStudyEventDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PipStudyEventDetail>(PIP_STUDY_EVENT, { detail }));
}

export function subscribePipStudyEvents(
  listener: (detail: PipStudyEventDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<PipStudyEventDetail>;
    if (custom.detail) listener(custom.detail);
  };
  window.addEventListener(PIP_STUDY_EVENT, handler);
  return () => window.removeEventListener(PIP_STUDY_EVENT, handler);
}

export function usePipPrefs(): [PipPrefs, (patch: Partial<PipPrefs>) => void] {
  const [prefs, setPrefs] = useState<PipPrefs>(() => loadPipPrefs());

  useEffect(() => {
    const onCustom = (ev: Event) => {
      const custom = ev as CustomEvent<PipPrefs>;
      setPrefs(custom.detail ? { ...custom.detail } : loadPipPrefs());
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === PIP_PREFS_STORAGE_KEY) setPrefs(loadPipPrefs());
    };
    window.addEventListener(PIP_PREFS_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PIP_PREFS_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = (patch: Partial<PipPrefs>) => {
    setPrefs(savePipPrefs(patch));
  };

  return [prefs, update];
}

export function usePipLiveStatus(): PipLiveStatus {
  const [status, setStatus] = useState<PipLiveStatus>(() => getPipLiveStatus());

  useEffect(() => {
    startGlobalPipBatteryMonitor();
    const onChange = (ev: Event) => {
      const custom = ev as CustomEvent<PipLiveStatus>;
      setStatus(custom.detail ? { ...custom.detail } : getPipLiveStatus());
    };
    window.addEventListener(PIP_STATUS_EVENT, onChange);
    return () => window.removeEventListener(PIP_STATUS_EVENT, onChange);
  }, []);

  return status;
}

export function describePipLiveStatusAr(prefs: PipPrefs, status: PipLiveStatus): string {
  if (prefs.quality === "static") return "ثابت خفيف (SVG · 0% معالج)";
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  ) {
    return "ثابت خفيف (تقليل الحركة بالنظام)";
  }
  if (
    prefs.batterySaver &&
    status.batterySupported &&
    !status.batteryCharging &&
    status.batteryLevel !== null &&
    status.batteryLevel <= 0.12
  ) {
    return `ثابت خفيف (البطارية ${Math.round(status.batteryLevel * 100)}%)`;
  }
  const tierLabel =
    status.tier === "3d"
      ? "3D فائق (WebGL2)"
      : status.tier === "2.5d"
        ? "2.5D متوازن"
        : "ثابت خفيف (SVG)";

  switch (status.reason) {
    case "battery-low":
      return `${tierLabel} · توفير البطارية (${Math.round((status.batteryLevel ?? 0.2) * 100)}%)`;
    case "battery-critical":
      return "ثابت خفيف · بطارية منخفضة جداً";
    case "software-gpu":
      return `${tierLabel} · ريندرر برمجي`;
    case "low-hardware":
      return `${tierLabel} · تلقائي للعتاد`;
    case "watchdog":
      return `${tierLabel} · خفض تلقائي للأداء`;
    case "save-data":
      return `${tierLabel} · توفير البيانات`;
    case "webgl-unavailable":
      return `${tierLabel} · بدون WebGL2`;
    case "manual":
      return `${tierLabel} · اختيار يدوي`;
    default:
      return `${tierLabel} · تلقائي ذكي`;
  }
}
