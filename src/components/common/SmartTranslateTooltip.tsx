// ==============================================================================
// المنصة التعليمية الموحدة — محرك الترجمة الذكية الفورية (.wtip)
// Portal-Rendered · Pinch-Zoom Dynamic Scaling (1/vv.scale) · Measured Height
// Desktop Hover Debounce + Mobile Ghost Click Suppression (280ms) · Zero Emojis
// ==============================================================================

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../icons/SvgIcons";
import { cleanArabicOnly } from "../../lib/textUtils";
import {
  broadcastPopoverOpen,
  computeZoomAwarePopoverBox,
  createPopoverInstanceId,
  getVisualViewportMetrics,
  subscribeOtherPopoverOpen,
  useVisualViewportRevision
} from "../../lib/viewportPopover";

export { cleanArabicOnly };

interface SmartTranslateTooltipProps {
  visible: boolean;
  textAr: string;
  position: { x: number; y: number } | null;
  onClose: () => void;
  onMouseEnterTooltip?: () => void;
  onMouseLeaveTooltip?: () => void;
  title?: string;
}

export const SmartTranslateTooltip: React.FC<SmartTranslateTooltipProps> = ({
  visible,
  textAr,
  position,
  onClose,
  onMouseEnterTooltip,
  onMouseLeaveTooltip,
  title
}) => {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const openTimeRef = useRef<number>(0);
  const instanceIdRef = useRef<number>(0);
  if (instanceIdRef.current === 0) {
    instanceIdRef.current = createPopoverInstanceId();
  }
  const hoverOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [measuredH, setMeasuredH] = useState<number>(0);

  const vvRev = useVisualViewportRevision(visible);

  useEffect(() => {
    if (!visible) setMeasuredH(0);
  }, [visible, textAr]);

  useLayoutEffect(() => {
    if (!visible || !tooltipRef.current) return;
    const h = tooltipRef.current.offsetHeight;
    if (h > 0 && Math.abs(h - measuredH) > 2) {
      setMeasuredH(h);
    }
  }, [visible, textAr, title, vvRev, measuredH]);

  const handleMouseEnter = () => {
    if (hoverOutTimerRef.current) {
      clearTimeout(hoverOutTimerRef.current);
      hoverOutTimerRef.current = null;
    }
    if (onMouseEnterTooltip) onMouseEnterTooltip();
  };

  const handleMouseLeave = () => {
    if (onMouseLeaveTooltip) {
      onMouseLeaveTooltip();
      return;
    }
    hoverOutTimerRef.current = setTimeout(() => {
      onClose();
    }, 140);
  };

  useEffect(() => {
    if (!visible) return;
    openTimeRef.current = Date.now();
    broadcastPopoverOpen(instanceIdRef.current);
    const unsubOther = subscribeOtherPopoverOpen(instanceIdRef.current, onClose);

    const timer = setTimeout(() => {
      onClose();
    }, 16000);

    let openScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    let lastScale = getVisualViewportMetrics().scale;
    const handleScroll = () => {
      const curScale = getVisualViewportMetrics().scale;
      if (Math.abs(curScale - lastScale) > 0.04) {
        lastScale = curScale;
        openScrollY = window.scrollY;
        return;
      }
      if (Math.abs(window.scrollY - openScrollY) > Math.max(24, 52 / curScale)) {
        onClose();
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (Date.now() - openTimeRef.current < 280) return;
      if (tooltipRef.current && !tooltipRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener("pointerdown", handleOutsideClick);

    return () => {
      unsubOther();
      clearTimeout(timer);
      if (hoverOutTimerRef.current) clearTimeout(hoverOutTimerRef.current);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("pointerdown", handleOutsideClick);
    };
  }, [visible, onClose]);

  if (!visible || !position || !textAr || typeof document === "undefined") return null;

  const anchorVisualPad = 14 / getVisualViewportMetrics().scale;
  const box = computeZoomAwarePopoverBox({
    anchorRect: {
      left: position.x,
      right: position.x,
      top: position.y - anchorVisualPad,
      bottom: position.y
    },
    maxVisualWidth: 360,
    measuredVisualHeight: measuredH || undefined,
    estimatedVisualHeight: 140,
    visualMargin: 12,
    visualGap: 6,
    maxViewportHeightRatio: 0.42
  });

  const isTouchDevice =
    typeof window !== "undefined" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches;

  const content = (
    <>
      {isTouchDevice && (
        <div
          className="wtip-backdrop"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99980,
            background: "transparent"
          }}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
        />
      )}
      <div
        ref={tooltipRef}
        className="wtip wtip-zoom-safe"
        style={{
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.visualWidth}px`,
          maxHeight: `${box.visualMaxHeight}px`,
          overflowY: "auto",
          transform: box.scale !== 1 ? `scale(${box.scale})` : undefined,
          transformOrigin: "top left",
          zIndex: 99990
        }}
        role="tooltip"
        dir="rtl"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {title && (
          <div className="wtip-header">
            <span>{title}</span>
          </div>
        )}
        <div className="wtip-body">
          <span className="wtip-text">{cleanArabicOnly(textAr)}</span>
          {isTouchDevice && (
            <button
              type="button"
              className="wtip-close"
              onClick={onClose}
              aria-label="إغلاق"
            >
              <Icons.Cross size={13} />
            </button>
          )}
        </div>
      </div>
    </>
  );

  return createPortal(content, document.body);
};
