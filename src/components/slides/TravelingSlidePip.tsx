// ==============================================================================
// المنصة التعليمية الموحدة — Pip الحيّ المتنقّل بين السلايدات (TravelingSlidePip)
// ONE single living <AdaptivePip> instance that physically flies with spring arc
// physics, banking tilt, and landing bounce between consecutive slide video docks
// as the student scrolls or hovers — zero duplicate WebGL contexts, 0% idle CPU!
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdaptivePip } from "../common/AdaptivePip";
import {
  shouldAvoidLoadingPipEngine,
  subscribePipStudyEvents,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type { FlxPipElementHandle } from "../../vendor/flx-pip";

interface TravelingSlidePipProps {
  /** Ref to the SlidesViewer container so dock queries stay tightly scoped */
  containerRef: React.RefObject<HTMLElement | null>;
  /** True when a modal/lightbox/video player covers the slides view */
  paused: boolean;
  /** Optional slide ref explicitly requested by hover/focus */
  requestedDockRef: string | null;
  /** Notifies SlidesViewer which slide currently hosts Pip */
  onActiveDockChange: (slideRef: string | null) => void;
  /** Opens the video explainer for the currently docked slide when Pip is clicked */
  onActivateDockedSlide: (slideRef: string) => void;
  /** Changes whenever the rendered slide list updates (lecture switch / search / load more) */
  layoutVersion: string;
}

interface DockMeasurement {
  ref: string;
  cx: number;
  cy: number;
  size: number;
}

const HYSTERESIS_PX = 52;
const FLIGHT_STIFFNESS = 195;
const FLIGHT_DAMPING = 22;

function measureVisibleDocks(container: HTMLElement): DockMeasurement[] {
  const nodes = container.querySelectorAll<HTMLElement>("[data-pip-dock-slot]");
  const vh = window.innerHeight || 800;
  const out: DockMeasurement[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const r = el.getBoundingClientRect();
    // Skip hidden responsive variant (rail on mobile or inline on desktop)
    if (r.width < 24 || r.height < 24) continue;
    if (r.bottom < 56 || r.top > vh - 32) continue;
    const ref = el.getAttribute("data-pip-dock-slot");
    if (!ref) continue;
    out.push({
      ref,
      cx: r.left + r.width * 0.5,
      cy: r.top + r.height * 0.5,
      size: Math.round(Math.max(48, Math.min(84, r.width))),
    });
  }
  return out;
}

function pickBestDock(
  docks: DockMeasurement[],
  currentRef: string | null,
  requestedRef: string | null
): DockMeasurement | null {
  if (docks.length === 0) return null;
  if (requestedRef) {
    const req = docks.find((d) => d.ref === requestedRef);
    if (req) return req;
  }

  const sweetY = (window.innerHeight || 800) * 0.40;
  let best = docks[0];
  let bestDist = Math.abs(best.cy - sweetY);
  let currentEntry: DockMeasurement | null = null;
  let currentDist = Infinity;

  for (let i = 0; i < docks.length; i++) {
    const d = docks[i];
    const dist = Math.abs(d.cy - sweetY);
    if (d.ref === currentRef) {
      currentEntry = d;
      currentDist = dist;
    }
    if (dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  }

  if (currentEntry && currentEntry.ref !== best.ref && currentDist - bestDist < HYSTERESIS_PX) {
    return currentEntry;
  }
  return best;
}

export const TravelingSlidePip: React.FC<TravelingSlidePipProps> = ({
  containerRef,
  paused,
  requestedDockRef,
  onActiveDockChange,
  onActivateDockedSlide,
  layoutVersion,
}) => {
  const [prefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const isDisabled = paused || shouldAvoidLoadingPipEngine(prefs, liveStatus);

  const [activeDockRef, setActiveDockRef] = useState<string | null>(null);
  const [pipSize, setPipSize] = useState<number>(78);
  const [isVisibleOnScreen, setIsVisibleOnScreen] = useState<boolean>(false);
  const [isFlying, setIsFlying] = useState<boolean>(false);

  const carrierRef = useRef<HTMLDivElement | null>(null);
  const pipHandleRef = useRef<FlxPipElementHandle | null>(null);
  const activeDockRefVal = useRef<string | null>(null);
  const requestedDockRefVal = useRef<string | null>(requestedDockRef);
  const syncTargetRef = useRef<((scrollDeltaY?: number) => void) | null>(null);
  requestedDockRefVal.current = requestedDockRef;

  // Physics state stored purely in refs for zero React re-renders during 60fps flight
  const physRef = useRef({
    hasPos: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    flightStartDist: 0,
    flightArcDir: 1,
    inFlight: false,
    rafId: 0,
    lastT: 0,
    lastScrollY: typeof window !== "undefined" ? window.scrollY : 0,
    suppressClickUntil: 0,
  });

  const handlePipRef = useCallback((el: FlxPipElementHandle | null) => {
    pipHandleRef.current = el;
  }, []);

  // Report active dock upward cleanly
  useEffect(() => {
    activeDockRefVal.current = activeDockRef;
    onActiveDockChange(isDisabled ? null : activeDockRef);
  }, [activeDockRef, isDisabled, onActiveDockChange]);

  // Listen to platform-wide study reactions (marking a slide reviewed, etc.)
  useEffect(() => {
    if (isDisabled) return;
    return subscribePipStudyEvents((ev) => {
      const pip = pipHandleRef.current;
      if (!pip) return;
      if (ev.kind === "slide-reviewed" || ev.kind === "answer-correct") {
        pip.triggerCelebrate();
      } else if (ev.kind === "slide-unreviewed") {
        pip.setState("curious");
      } else if (ev.kind === "video-open") {
        pip.setState("greet");
      } else if (ev.kind === "glance" && typeof ev.dx === "number" && typeof ev.dy === "number") {
        pip.triggerGlance(ev.dx, ev.dy, 1100);
      }
    });
  }, [isDisabled]);

  // Main dock tracking & damped spring flight loop
  useEffect(() => {
    const phys = physRef.current;
    if (isDisabled) {
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
      phys.hasPos = false;
      phys.inFlight = false;
      setIsVisibleOnScreen(false);
      setActiveDockRef(null);
      setIsFlying(false);
      return;
    }

    const applyTransform = (x: number, y: number, arcOffsetX = 0) => {
      const node = carrierRef.current;
      if (!node) return;
      node.style.transform = `translate3d(${(x + arcOffsetX).toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%)`;
    };

    const stepFlight = (now: number) => {
      phys.rafId = 0;
      const dt = Math.min(0.05, Math.max(0.004, (now - phys.lastT) * 0.001));
      phys.lastT = now;

      // Re-sample the active target dock in case page is still smoothly scrolling
      const container = containerRef.current;
      if (container && activeDockRefVal.current) {
        const slot = container.querySelector<HTMLElement>(
          `[data-pip-dock-slot="${CSS.escape(activeDockRefVal.current)}"]`
        );
        if (slot) {
          const r = slot.getBoundingClientRect();
          if (r.width >= 24 && r.height >= 24) {
            phys.tx = r.left + r.width * 0.5;
            phys.ty = r.top + r.height * 0.5;
          }
        }
      }

      const dx = phys.tx - phys.x;
      const dy = phys.ty - phys.y;
      const ax = dx * FLIGHT_STIFFNESS - phys.vx * FLIGHT_DAMPING;
      const ay = dy * FLIGHT_STIFFNESS - phys.vy * FLIGHT_DAMPING;
      phys.vx += ax * dt;
      phys.vy += ay * dt;
      phys.x += phys.vx * dt;
      phys.y += phys.vy * dt;

      const remDist = Math.hypot(phys.tx - phys.x, phys.ty - phys.y);
      const speed = Math.hypot(phys.vx, phys.vy);

      // Gentle graceful outward swoop arc during multi-slide flight
      let arcOffsetX = 0;
      if (phys.inFlight && phys.flightStartDist > 42) {
        const progress = Math.max(0, Math.min(1, 1 - remDist / phys.flightStartDist));
        const arcPeak = Math.min(26, phys.flightStartDist * 0.085);
        arcOffsetX = Math.sin(progress * Math.PI) * phys.flightArcDir * arcPeak;
      }

      applyTransform(phys.x, phys.y, arcOffsetX);
      pipHandleRef.current?.nudgeFlight(phys.vx + arcOffsetX * 3.5, phys.vy);

      if (remDist < 1.2 && speed < 8) {
        phys.x = phys.tx;
        phys.y = phys.ty;
        phys.vx = 0;
        phys.vy = 0;
        applyTransform(phys.x, phys.y, 0);
        if (phys.inFlight) {
          phys.inFlight = false;
          setIsFlying(false);
          // Playful tactile landing settle after flying to a new slide!
          if (phys.flightStartDist > 64 && pipHandleRef.current) {
            pipHandleRef.current.setState("tap");
          }
          phys.flightStartDist = 0;
        }
        return;
      }

      phys.rafId = requestAnimationFrame(stepFlight);
    };

    const startSpring = () => {
      if (phys.rafId) return;
      phys.lastT = performance.now();
      phys.rafId = requestAnimationFrame(stepFlight);
    };

    const syncTarget = (scrollDeltaY = 0) => {
      const container = containerRef.current;
      if (!container) return;
      const docks = measureVisibleDocks(container);
      const best = pickBestDock(docks, activeDockRefVal.current, requestedDockRefVal.current);

      if (!best) {
        if (activeDockRefVal.current !== null) {
          activeDockRefVal.current = null;
          setActiveDockRef(null);
          setIsVisibleOnScreen(false);
          setIsFlying(false);
        }
        phys.hasPos = false;
        phys.inFlight = false;
        if (phys.rafId) {
          cancelAnimationFrame(phys.rafId);
          phys.rafId = 0;
        }
        return;
      }

      const switchedDock = activeDockRefVal.current !== best.ref;
      if (switchedDock) {
        activeDockRefVal.current = best.ref;
        setActiveDockRef(best.ref);
      }
      setPipSize((prev) => (Math.abs(prev - best.size) >= 4 ? best.size : prev));
      setIsVisibleOnScreen(true);

      if (!phys.hasPos) {
        phys.hasPos = true;
        phys.x = best.cx;
        phys.y = best.cy;
        phys.tx = best.cx;
        phys.ty = best.cy;
        phys.vx = 0;
        phys.vy = 0;
        applyTransform(best.cx, best.cy, 0);
        return;
      }

      phys.tx = best.cx;
      phys.ty = best.cy;

      if (switchedDock) {
        const dist = Math.hypot(best.cx - phys.x, best.cy - phys.y);
        if (dist > 20) {
          phys.inFlight = true;
          phys.flightStartDist = dist;
          phys.flightArcDir = best.cy >= phys.y ? -1 : 1;
          setIsFlying(true);
          startSpring();
          return;
        }
      }

      // Same dock while scrolling: lock crisply to dock so Pip never lags behind card
      if (!phys.inFlight) {
        phys.x = best.cx;
        phys.y = best.cy;
        applyTransform(best.cx, best.cy, 0);
        if (Math.abs(scrollDeltaY) > 14) {
          pipHandleRef.current?.reactScroll(scrollDeltaY);
        }
      } else {
        startSpring();
      }
    };

    let scrollTick = false;
    const onScroll = () => {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        scrollTick = false;
        const curY = window.scrollY;
        const deltaY = curY - phys.lastScrollY;
        phys.lastScrollY = curY;
        syncTarget(deltaY);
      });
    };

    const onResize = () => syncTarget(0);
    syncTargetRef.current = syncTarget;

    // Initial sync after layout settles
    const initRaf = requestAnimationFrame(() => syncTarget(0));
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      syncTargetRef.current = null;
      cancelAnimationFrame(initRaf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
    };
  }, [isDisabled, containerRef, layoutVersion]);

  // Smoothly trigger flight when user hovers or focuses another dock without resetting listeners
  useEffect(() => {
    if (!isDisabled) syncTargetRef.current?.(0);
  }, [requestedDockRef, isDisabled]);

  if (isDisabled) return null;

  const suppressPlayBriefly = () => {
    physRef.current.suppressClickUntil = performance.now() + 450;
  };

  return (
    <div
      ref={carrierRef}
      className={`pip-travel-carrier ${isVisibleOnScreen ? "is-visible" : ""} ${isFlying ? "is-flying" : ""}`}
      aria-hidden={!isVisibleOnScreen}
    >
      <div
        className="pip-travel-interactive"
        onClick={(e) => {
          e.stopPropagation();
          if (performance.now() < physRef.current.suppressClickUntil) return;
          const target = activeDockRefVal.current;
          if (target) {
            pipHandleRef.current?.setState("greet");
            onActivateDockedSlide(target);
          }
        }}
        title="شاهد شرح Pip المتحرك لهذه الشريحة (أو داعب Pip!)"
      >
        <AdaptivePip
          size={pipSize}
          state="idle"
          interactive={true}
          paused={!isVisibleOnScreen || paused}
          touchMode="scroll-safe"
          ariaLabel="شخصية Pip التفاعلية — اضغط لتشغيل شرح الفيديو"
          onPipRef={handlePipRef}
          onPet={suppressPlayBriefly}
          onDoubleTap={suppressPlayBriefly}
        />
      </div>
    </div>
  );
};
