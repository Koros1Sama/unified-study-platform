// ==============================================================================
// المنصة التعليمية الموحدة — محرك تموضع وتحجيم النوافذ المنبثقة المتكيف مع التكبير
// Dynamic visualViewport Pinch-Zoom Compensation · Viewport Clamping · Live Sync
// Ensures popovers stay crisp, readable, and never clipped at 1x..5x mobile zoom
// ==============================================================================

import { useEffect, useState } from "react";

export interface PopoverAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface VisualViewportMetrics {
  scale: number;
  offsetLeft: number;
  offsetTop: number;
  width: number;
  height: number;
  screenVisualW: number;
  screenVisualH: number;
}

export interface ZoomAwarePopoverRequest {
  anchorRect: PopoverAnchorRect;
  maxVisualWidth: number;
  measuredVisualHeight?: number;
  estimatedVisualHeight: number;
  visualMargin?: number;
  visualGap?: number;
  maxViewportHeightRatio?: number;
}

export interface ZoomAwarePopoverBox {
  left: number;
  top: number;
  visualWidth: number;
  visualMaxHeight: number;
  scale: number;
  vvScale: number;
  placeAbove: boolean;
}

export function getVisualViewportMetrics(): VisualViewportMetrics {
  if (typeof window === "undefined") {
    return {
      scale: 1,
      offsetLeft: 0,
      offsetTop: 0,
      width: 1024,
      height: 768,
      screenVisualW: 1024,
      screenVisualH: 768
    };
  }

  const vv = window.visualViewport;
  const rawScale = vv && typeof vv.scale === "number" && vv.scale > 0.2 ? vv.scale : 1;
  const width = vv && vv.width > 40 ? vv.width : window.innerWidth || 1024;
  const height = vv && vv.height > 40 ? vv.height : window.innerHeight || 768;
  const offsetLeft = vv ? vv.offsetLeft : 0;
  const offsetTop = vv ? vv.offsetTop : 0;

  return {
    scale: rawScale,
    offsetLeft,
    offsetTop,
    width,
    height,
    screenVisualW: width * rawScale,
    screenVisualH: height * rawScale
  };
}

/**
 * يستمع لتغييرات التكبير بالإصبعين (visualViewport resize/scroll) وتغيير حجم النافذة
 * لإعادة تحجيم وتموضع النافذة المنبثقة ديناميكياً في الزمن الحقيقي.
 */
export function useVisualViewportRevision(active: boolean): number {
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    let rafId = 0;
    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setRev((n) => n + 1);
      });
    };

    const vv = window.visualViewport;
    window.addEventListener("resize", schedule, { passive: true });
    vv?.addEventListener("resize", schedule, { passive: true });
    vv?.addEventListener("scroll", schedule, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", schedule);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
    };
  }, [active]);

  return rev;
}

const POPOVER_OPEN_EVENT = "usp:popover-open";
let nextPopoverUid = 1;

export function createPopoverInstanceId(): number {
  return nextPopoverUid++;
}

export function broadcastPopoverOpen(instanceId: number): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<number>(POPOVER_OPEN_EVENT, { detail: instanceId }));
}

export function subscribeOtherPopoverOpen(
  instanceId: number,
  onOtherOpen: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<number>;
    if (custom.detail !== instanceId) {
      onOtherOpen();
    }
  };
  window.addEventListener(POPOVER_OPEN_EVENT, handler);
  return () => window.removeEventListener(POPOVER_OPEN_EVENT, handler);
}

/**
 * يحسب الموقع والأبعاد المثالية للنافذة المنبثقة داخل منطقة العرض المرئية الفعلية
 * مع تعويض عكسي دقيق لتكبير المتصفح (scale = 1 / visualViewport.scale)
 * بحيث تبقى النافذة مقروءة ومتوازنة ومحصورة داخل الشاشة حتى عند التكبير 3x–5x.
 */
export function computeZoomAwarePopoverBox(req: ZoomAwarePopoverRequest): ZoomAwarePopoverBox {
  const {
    anchorRect,
    maxVisualWidth,
    measuredVisualHeight,
    estimatedVisualHeight,
    visualMargin = 10,
    visualGap = 6,
    maxViewportHeightRatio = 0.44
  } = req;

  const vm = getVisualViewportMetrics();
  const vvScale = vm.scale;
  const invScale = 1 / vvScale;

  // الحجم البصري الثابت والمريح على الشاشة الفعلية بغض النظر عن نسبة التكبير
  const availableVisualW = Math.max(180, vm.screenVisualW - visualMargin * 2);
  const visualWidth = Math.min(maxVisualWidth, availableVisualW);
  const visualMaxHeight = Math.min(
    380,
    Math.max(130, Math.floor(vm.screenVisualH * maxViewportHeightRatio))
  );

  const effectiveVisualH = Math.min(
    visualMaxHeight,
    measuredVisualHeight && measuredVisualHeight > 24 ? measuredVisualHeight : estimatedVisualHeight
  );

  // تحويل الأبعاد إلى إحداثيات Layout Viewport (نفس نظام position: fixed و getBoundingClientRect)
  const layoutW = visualWidth * invScale;
  const layoutH = effectiveVisualH * invScale;
  const layoutMargin = visualMargin * invScale;
  const layoutGap = visualGap * invScale;

  const vvLeft = vm.offsetLeft;
  const vvRight = vm.offsetLeft + vm.width;
  const vvTop = vm.offsetTop;
  const vvBottom = vm.offsetTop + vm.height;

  const anchorCenterX = (anchorRect.left + anchorRect.right) * 0.5;
  const minLeft = vvLeft + layoutMargin;
  const maxLeft = Math.max(minLeft, vvRight - layoutW - layoutMargin);
  const left = Math.min(Math.max(minLeft, anchorCenterX - layoutW * 0.5), maxLeft);

  const spaceBelow = vvBottom - anchorRect.bottom;
  const spaceAbove = anchorRect.top - vvTop;
  const placeAbove = spaceBelow < layoutH + layoutGap + layoutMargin && spaceAbove > spaceBelow;

  const minTop = vvTop + layoutMargin;
  const maxTop = Math.max(minTop, vvBottom - layoutH - layoutMargin);
  const rawTop = placeAbove ? anchorRect.top - layoutH - layoutGap : anchorRect.bottom + layoutGap;
  const top = Math.min(Math.max(minTop, rawTop), maxTop);

  return {
    left,
    top,
    visualWidth,
    visualMaxHeight,
    scale: invScale,
    vvScale,
    placeAbove
  };
}
