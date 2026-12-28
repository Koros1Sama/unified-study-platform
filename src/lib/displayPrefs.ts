// ==============================================================================
// المنصة التعليمية الموحدة — إدارة تفضيلات حجم الخط وأبعاد وكثافة الصفحة
// Pure clamp/load/save/DOM-apply helpers · Zero Emojis · Western Digits
// ==============================================================================

export type PageDensity = "compact" | "normal" | "spacious";

export interface DisplaySizingPrefs {
  fontScale: number;       // 75..150 (%)
  pageWidth: number;       // 720..1600 (px) when pageFullWidth is false
  pageFullWidth: boolean;  // true => 100% full width
  slideScale: number;      // 60..100 (%) width of slide cards inside content pane
  density: PageDensity;    // compact | normal | spacious
}

export const DEFAULT_DISPLAY_SIZING: DisplaySizingPrefs = {
  fontScale: 100,
  pageWidth: 1120,
  pageFullWidth: false,
  slideScale: 100,
  density: "normal"
};

export const FONT_SCALE_MIN = 75;
export const FONT_SCALE_MAX = 150;
export const PAGE_WIDTH_MIN = 720;
export const PAGE_WIDTH_MAX = 1600;
export const SLIDE_SCALE_MIN = 60;
export const SLIDE_SCALE_MAX = 100;

export function clampFontScale(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_DISPLAY_SIZING.fontScale;
  return Math.max(FONT_SCALE_MIN, Math.min(FONT_SCALE_MAX, Math.round(val / 5) * 5));
}

export function clampPageWidth(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_DISPLAY_SIZING.pageWidth;
  return Math.max(PAGE_WIDTH_MIN, Math.min(PAGE_WIDTH_MAX, Math.round(val / 20) * 20));
}

export function clampSlideScale(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_DISPLAY_SIZING.slideScale;
  return Math.max(SLIDE_SCALE_MIN, Math.min(SLIDE_SCALE_MAX, Math.round(val / 5) * 5));
}

export function parsePageDensity(val?: string | null): PageDensity {
  if (val === "compact" || val === "spacious") return val;
  return "normal";
}

export function isDefaultDisplaySizing(prefs: DisplaySizingPrefs): boolean {
  return (
    prefs.fontScale === DEFAULT_DISPLAY_SIZING.fontScale &&
    prefs.pageWidth === DEFAULT_DISPLAY_SIZING.pageWidth &&
    prefs.pageFullWidth === DEFAULT_DISPLAY_SIZING.pageFullWidth &&
    prefs.slideScale === DEFAULT_DISPLAY_SIZING.slideScale &&
    prefs.density === DEFAULT_DISPLAY_SIZING.density
  );
}

export function loadDisplaySizing(): DisplaySizingPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_DISPLAY_SIZING };
  try {
    const fontScale = clampFontScale(parseInt(localStorage.getItem("unified_font_scale") || "100", 10));
    const pageWidth = clampPageWidth(parseInt(localStorage.getItem("unified_page_width") || "1120", 10));
    const pageFullWidth = localStorage.getItem("unified_page_full_width") === "true";
    const slideScale = clampSlideScale(parseInt(localStorage.getItem("unified_slide_scale") || "100", 10));
    const density = parsePageDensity(localStorage.getItem("unified_page_density"));
    return { fontScale, pageWidth, pageFullWidth, slideScale, density };
  } catch {
    return { ...DEFAULT_DISPLAY_SIZING };
  }
}

export function saveDisplaySizing(prefs: DisplaySizingPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("unified_font_scale", String(prefs.fontScale));
    localStorage.setItem("unified_page_width", String(prefs.pageWidth));
    localStorage.setItem("unified_page_full_width", String(prefs.pageFullWidth));
    localStorage.setItem("unified_slide_scale", String(prefs.slideScale));
    localStorage.setItem("unified_page_density", prefs.density);
  } catch {
    // ignore storage quota errors
  }
}

export function mergeRestoredDisplaySizing(
  restored: Record<string, string>,
  current: DisplaySizingPrefs
): DisplaySizingPrefs {
  const next = { ...current };
  if (restored.unified_font_scale !== undefined) {
    next.fontScale = clampFontScale(parseInt(restored.unified_font_scale, 10));
  }
  if (restored.unified_page_width !== undefined) {
    next.pageWidth = clampPageWidth(parseInt(restored.unified_page_width, 10));
  }
  if (restored.unified_page_full_width !== undefined) {
    next.pageFullWidth = restored.unified_page_full_width === "true";
  }
  if (restored.unified_slide_scale !== undefined) {
    next.slideScale = clampSlideScale(parseInt(restored.unified_slide_scale, 10));
  }
  if (restored.unified_page_density !== undefined) {
    next.density = parsePageDensity(restored.unified_page_density);
  }
  return next;
}

export function applyDisplaySizingToDom(prefs: DisplaySizingPrefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = `${prefs.fontScale}%`;

  const layoutMaxWidth = prefs.pageFullWidth ? "100%" : `${prefs.pageWidth}px`;
  const bookMaxWidth = prefs.pageFullWidth
    ? "1240px"
    : `${Math.max(580, Math.round(prefs.pageWidth * 0.74))}px`;

  // Mobile-responsive width & horizontal padding so the Page Width slider has clear visual effect on phones too
  const defaultRatio =
    (DEFAULT_DISPLAY_SIZING.pageWidth - PAGE_WIDTH_MIN) / (PAGE_WIDTH_MAX - PAGE_WIDTH_MIN);
  const ratio = prefs.pageFullWidth
    ? 1
    : Math.max(0, Math.min(1, (prefs.pageWidth - PAGE_WIDTH_MIN) / (PAGE_WIDTH_MAX - PAGE_WIDTH_MIN)));

  const mobileWidthPct =
    ratio < defaultRatio
      ? Math.round(82 + (ratio / defaultRatio) * 18)
      : 100;
  const mobilePadPx =
    ratio > defaultRatio
      ? Math.round(12 - ((ratio - defaultRatio) / (1 - defaultRatio)) * 10)
      : 12;

  root.style.setProperty("--usp-page-max-width", layoutMaxWidth);
  root.style.setProperty("--usp-book-max-width", bookMaxWidth);
  root.style.setProperty("--usp-slide-width", `${prefs.slideScale}%`);
  root.style.setProperty("--usp-mobile-page-width", `${mobileWidthPct}%`);
  root.style.setProperty("--usp-mobile-pad-x", `${mobilePadPx}px`);

  const hasCustomWidth =
    prefs.pageFullWidth || prefs.pageWidth !== DEFAULT_DISPLAY_SIZING.pageWidth;
  if (hasCustomWidth) {
    root.setAttribute("data-page-width-custom", "true");
  } else {
    root.removeAttribute("data-page-width-custom");
  }

  if (prefs.density === "normal") {
    root.removeAttribute("data-density");
  } else {
    root.setAttribute("data-density", prefs.density);
  }

  if (prefs.slideScale < 100) {
    root.setAttribute("data-slide-scaled", "true");
  } else {
    root.removeAttribute("data-slide-scaled");
  }
}
