// ==============================================================================
// المنصة التعليمية الموحدة — الأستاذ Pip المتنقّل والحر في السلايدات (TravelingSlidePip)
// ONE single living Professor Pip with graduation cap & pendulum tassel:
// 1. Top of page (.headline) OR any docked slide: drag to break free into a FULL
//    100vw x 100vh pinball playground (wall bounces, trails, sparks, combo popups!)
// 2. Quick click on a docked slide still opens its Pip explainer video instantly.
// 3. Scrolling / clicking back to study smoothly flies Pip back to his active
//    slide rail or headline perch (with Sticky Rail Follow + Ghost Carry Corridor).
// 4. Smart silent reminder wink once per lecture if an unwatched Pip video exists.
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdaptivePip } from "../common/AdaptivePip";
import {
  computeCompanionCornerPerch,
  computeHeadlineHomePerch,
  drawPlaygroundVfx,
  getViewportArenaBounds,
  syncHiDpiCanvas,
} from "../../lib/pipPlaygroundVfx";
import {
  shouldAvoidLoadingPipEngine,
  subscribePipStudyEvents,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type {
  FlxPipElementHandle,
  PipPlaygroundController,
} from "../../vendor/flx-pip";

interface TravelingSlidePipProps {
  containerRef: React.RefObject<HTMLElement | null>;
  paused: boolean;
  requestedDockRef: string | null;
  onActiveDockChange: (slideRef: string | null) => void;
  onActivateDockedSlide: (slideRef: string) => void;
  hasUnwatchedVideoInLecture?: boolean;
  lectureKey?: string;
  layoutVersion: string;
}

interface SlideDockSample {
  ref: string;
  variant: "rail" | "inline";
  slotCx: number;
  slotCy: number;
  stickyY: number;
  cardTop: number;
  cardBottom: number;
  size: number;
}

type PipTargetMode =
  | { kind: "headline"; cx: number; cy: number; size: number; rect: DOMRect }
  | { kind: "dock"; dock: SlideDockSample }
  | { kind: "corridor"; cx: number; cy: number; size: number; lookDir: number }
  | { kind: "companion"; cx: number; cy: number; size: number }
  | { kind: "hidden" };

const HYSTERESIS_PX = 44;
const FLIGHT_STIFFNESS = 175;
const FLIGHT_DAMPING = 20;
const DOCK_DRAG_THRESHOLD_PX = 8;
const SCROLL_RETURN_THRESHOLD = 95;
const CLICK_RETURN_GRACE_MS = 450;

function sampleSlideDocks(container: HTMLElement): SlideDockSample[] {
  const nodes = container.querySelectorAll<HTMLElement>("[data-pip-dock-slot]");
  const vh = window.innerHeight || 800;
  const out: SlideDockSample[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) continue;
    const ref = el.getAttribute("data-pip-dock-slot");
    if (!ref) continue;
    const variant = el.getAttribute("data-pip-dock-variant") === "inline" ? "inline" : "rail";
    const card = el.closest<HTMLElement>("article.sc");
    const cr = card ? card.getBoundingClientRect() : r;
    const slotCy = r.top + r.height * 0.5;

    let stickyY = slotCy;
    if (variant === "rail") {
      const minY = Math.max(92, Math.min(slotCy, cr.top + 84));
      const maxY = Math.max(minY, cr.bottom - 74);
      const desired = Math.min(vh * 0.44, Math.max(slotCy, vh * 0.38));
      stickyY = Math.max(minY, Math.min(maxY, desired));
    }

    out.push({
      ref,
      variant,
      slotCx: r.left + r.width * 0.5,
      slotCy,
      stickyY,
      cardTop: cr.top,
      cardBottom: cr.bottom,
      size: Math.round(Math.max(50, Math.min(84, r.width))),
    });
  }
  return out;
}

function resolveSlidePipTarget(
  container: HTMLElement,
  currentRef: string | null,
  requestedRef: string | null,
  lastAnchorX: number,
  lastSize: number,
  alwaysFollow: boolean
): PipTargetMode {
  const vh = window.innerHeight || 800;
  const allDocks = sampleSlideDocks(container);

  if (requestedRef) {
    const req = allDocks.find(
      (d) => d.ref === requestedRef && d.cardBottom > 56 && d.cardTop < vh - 20
    );
    if (req) return { kind: "dock", dock: req };
  }

  const activeDocks = allDocks.filter((d) => {
    const topBound = d.variant === "rail" ? d.cardBottom > 110 : d.slotCy > 64;
    const botBound = d.slotCy < vh * 0.93;
    return topBound && botBound;
  });

  const headlineEl = container.querySelector<HTMLElement>("[data-pip-slides-headline]");
  const headRect = headlineEl ? headlineEl.getBoundingClientRect() : null;
  const headlineVisible = Boolean(
    headRect && headRect.width >= 200 && headRect.height >= 72 && headRect.bottom > 118 && headRect.top > -40
  );

  if (activeDocks.length > 0) {
    const sweetY = vh * 0.46;
    let best = activeDocks[0];
    let bestDist = Math.abs(best.stickyY - sweetY);
    let currentEntry: SlideDockSample | null = null;
    let currentDist = Infinity;

    for (let i = 0; i < activeDocks.length; i++) {
      const d = activeDocks[i];
      const dist = Math.abs(d.stickyY - sweetY);
      if (d.ref === currentRef) {
        currentEntry = d;
        currentDist = dist;
      }
      if (dist < bestDist) {
        best = d;
        bestDist = dist;
      }
    }

    const chosen =
      currentEntry && currentEntry.ref !== best.ref && currentDist - bestDist < HYSTERESIS_PX
        ? currentEntry
        : best;

    if (headlineVisible && headRect && window.scrollY < 70 && chosen.slotCy > vh * 0.72) {
      const isRtl = getComputedStyle(container).direction === "rtl";
      const perch = computeHeadlineHomePerch(headRect, isRtl, 34);
      return { kind: "headline", cx: perch.x, cy: perch.y, size: 78, rect: headRect };
    }

    return { kind: "dock", dock: chosen };
  }

  if (headlineVisible && headRect) {
    const isRtl = getComputedStyle(container).direction === "rtl";
    const perch = computeHeadlineHomePerch(headRect, isRtl, 34);
    return { kind: "headline", cx: perch.x, cy: perch.y, size: 78, rect: headRect };
  }

  let nearestAbove: SlideDockSample | null = null;
  let nearestBelow: SlideDockSample | null = null;
  for (let i = 0; i < allDocks.length; i++) {
    const d = allDocks[i];
    if (d.slotCy <= 64 && d.cardBottom > -vh * 0.55) {
      if (!nearestAbove || d.slotCy > nearestAbove.slotCy) nearestAbove = d;
    } else if (d.slotCy >= vh * 0.93 && d.slotCy < vh * 1.85) {
      if (!nearestBelow || d.slotCy < nearestBelow.slotCy) nearestBelow = d;
    }
  }

  if (nearestBelow || nearestAbove) {
    const refSample = nearestBelow || nearestAbove!;
    const cx = lastAnchorX > 24 ? lastAnchorX : refSample.slotCx;
    const cy = Math.max(96, Math.min(vh - 110, vh * (nearestBelow ? 0.36 : 0.28)));
    return {
      kind: "corridor",
      cx,
      cy,
      size: lastSize || refSample.size,
      lookDir: nearestBelow ? 1 : -1,
    };
  }

  if (alwaysFollow) {
    const comp = computeCompanionCornerPerch(30);
    return { kind: "companion", cx: comp.x, cy: comp.y, size: 68 };
  }

  return { kind: "hidden" };
}

export const TravelingSlidePip: React.FC<TravelingSlidePipProps> = ({
  containerRef,
  paused,
  requestedDockRef,
  onActiveDockChange,
  onActivateDockedSlide,
  hasUnwatchedVideoInLecture = false,
  lectureKey = "",
  layoutVersion,
}) => {
  const [prefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const winFocusedRef = useRef<boolean>(
    typeof document !== "undefined" && typeof document.hasFocus === "function"
      ? document.hasFocus()
      : true
  );
  const isDisabled = paused || shouldAvoidLoadingPipEngine(prefs, liveStatus);

  const [activeDockRef, setActiveDockRef] = useState<string | null>(null);
  const [modeKind, setModeKind] = useState<"headline" | "dock" | "corridor" | "companion" | "hidden">("hidden");
  const [pipSize, setPipSize] = useState<number>(78);
  const [isVisibleOnScreen, setIsVisibleOnScreen] = useState<boolean>(false);
  const [isFlying, setIsFlying] = useState<boolean>(false);
  const [isRoaming, setIsRoaming] = useState<boolean>(false);
  const [isThrowing, setIsThrowing] = useState<boolean>(false);

  const carrierRef = useRef<HTMLDivElement | null>(null);
  const vfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipHandleRef = useRef<FlxPipElementHandle | null>(null);
  const pgRef = useRef<PipPlaygroundController | null>(null);
  const activeDockRefVal = useRef<string | null>(null);
  const modeKindRef = useRef<"headline" | "dock" | "corridor" | "companion" | "hidden">("hidden");
  const alwaysFollowRef = useRef<boolean>(prefs.alwaysFollow);
  alwaysFollowRef.current = prefs.alwaysFollow;
  const isRoamingRef = useRef<boolean>(false);
  const requestedDockRefVal = useRef<string | null>(requestedDockRef);
  const syncTargetRef = useRef<((scrollDeltaY?: number) => void) | null>(null);
  const startLoopRef = useRef<(() => void) | null>(null);
  const winkedLectureRef = useRef<string>("");
  requestedDockRefVal.current = requestedDockRef;

  const physRef = useRef({
    hasPos: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    spinDeg: 0,
    lastAnchorX: 0,
    lastSize: 78,
    flightStartDist: 0,
    flightArcDir: 1,
    inFlight: false,
    rafId: 0,
    lastT: 0,
    lastScrollY: typeof window !== "undefined" ? window.scrollY : 0,
    settledScrollY: 0,
    lastReleaseAt: 0,
    suppressClickUntil: 0,
    prevBounceCombo: 0,
    prevPgVx: 0,
    prevPgVy: 0,
    mousePending: null as { startX: number; startY: number; pointerId: number; el: HTMLElement } | null,
    touchPid: -1,
    touchStartX: 0,
    touchStartY: 0,
    touchMode: "idle" as "idle" | "pending" | "drag" | "scroll",
    touchHoldTimer: 0,
  });

  const clearVfxCanvas = useCallback(() => {
    const canvas = vfxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const exitRoaming = useCallback(() => {
    if (!isRoamingRef.current) return;
    isRoamingRef.current = false;
    setIsRoaming(false);
    setIsThrowing(false);
    const pg = pgRef.current;
    if (pg) {
      if (pg.dragging && pipHandleRef.current?.rig) {
        pg.onGrabRelease(pipHandleRef.current.rig);
      }
      pg.resetHome();
    }
    clearVfxCanvas();
    physRef.current.inFlight = true;
    physRef.current.flightStartDist = 140;
    setIsFlying(true);
    syncTargetRef.current?.(0);
    startLoopRef.current?.();
  }, [clearVfxCanvas]);

  useEffect(() => {
    const onBlur = () => {
      winFocusedRef.current = false;
      physRef.current.mousePending = null;
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
        physRef.current.rafId = 0;
      }
      if (pgRef.current?.dragging && pipHandleRef.current?.rig) {
        pgRef.current.onGrabRelease(pipHandleRef.current.rig);
      }
      setIsThrowing(false);
    };
    const onFocus = () => {
      winFocusedRef.current = true;
      if (isRoamingRef.current && pgRef.current?.hasActiveMotion()) {
        startLoopRef.current?.();
      } else {
        syncTargetRef.current?.(0);
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  // Polite return back to slide dock / headline when resuming study
  useEffect(() => {
    if (!isRoaming) return;

    const onOutsidePointerDown = (e: PointerEvent) => {
      if (!isRoamingRef.current) return;
      const pg = pgRef.current;
      if (!pg || pg.dragging || pg.motionState !== "hover-idle") return;
      if (performance.now() - physRef.current.lastReleaseAt < CLICK_RETURN_GRACE_MS) return;
      const carrier = carrierRef.current;
      if (carrier && e.target instanceof Node && carrier.contains(e.target)) return;
      exitRoaming();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitRoaming();
    };

    window.addEventListener("pointerdown", onOutsidePointerDown, { capture: true, passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onOutsidePointerDown, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isRoaming, exitRoaming]);

  const handlePipRef = useCallback((el: FlxPipElementHandle | null) => {
    pipHandleRef.current = el;
  }, []);

  useEffect(() => {
    activeDockRefVal.current = activeDockRef;
    onActiveDockChange(isDisabled ? null : activeDockRef);
  }, [activeDockRef, isDisabled, onActiveDockChange]);

  useEffect(() => {
    if (isDisabled || !hasUnwatchedVideoInLecture || !lectureKey) return;
    if (winkedLectureRef.current === lectureKey) return;
    const timer = window.setTimeout(() => {
      if (pipHandleRef.current && isVisibleOnScreen) {
        winkedLectureRef.current = lectureKey;
        pipHandleRef.current.setState("greet");
        pipHandleRef.current.triggerCapHop(0.55);
      }
    }, 850);
    return () => window.clearTimeout(timer);
  }, [isDisabled, hasUnwatchedVideoInLecture, lectureKey, isVisibleOnScreen]);

  useEffect(() => {
    if (isDisabled) return;
    return subscribePipStudyEvents((ev) => {
      const pip = pipHandleRef.current;
      if (!pip) return;
      if (ev.kind === "slide-reviewed" || ev.kind === "answer-correct" || ev.kind === "answer-streak") {
        pip.triggerCelebrate();
        pip.triggerCapHop(1.0);
      } else if (ev.kind === "slide-unreviewed") {
        pip.setState("curious");
      } else if (ev.kind === "video-open") {
        pip.setState("greet");
      } else if (ev.kind === "glance" && typeof ev.dx === "number" && typeof ev.dy === "number") {
        pip.triggerGlance(ev.dx, ev.dy, 1100);
      }
    });
  }, [isDisabled]);

  useEffect(() => {
    if (isDisabled || pgRef.current) return;
    let alive = true;
    import("../../vendor/flx-pip")
      .then((mod) => {
        if (alive && !pgRef.current) {
          pgRef.current = new mod.PipPlaygroundController();
          syncTargetRef.current?.(0);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isDisabled]);

  // Main unified tracking + spring flight + full-viewport pinball physics loop
  useEffect(() => {
    const phys = physRef.current;
    if (isDisabled) {
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
      phys.hasPos = false;
      phys.inFlight = false;
      phys.mousePending = null;
      isRoamingRef.current = false;
      modeKindRef.current = "hidden";
      setIsRoaming(false);
      setIsThrowing(false);
      setModeKind("hidden");
      setIsVisibleOnScreen(false);
      setActiveDockRef(null);
      setIsFlying(false);
      clearVfxCanvas();
      return;
    }

    const applyTransform = (x: number, y: number, arcOffsetX = 0, spinDeg = 0) => {
      const node = carrierRef.current;
      if (!node) return;
      node.style.transform = `translate3d(${(x + arcOffsetX).toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${spinDeg.toFixed(2)}deg)`;
    };

    const stepLoop = (now: number) => {
      phys.rafId = 0;
      if (!winFocusedRef.current) return;
      const dt = Math.min(0.045, Math.max(0.004, (now - phys.lastT) * 0.001));
      phys.lastT = now;

      const container = containerRef.current;
      const pg = pgRef.current;
      const pip = pipHandleRef.current;

      // Active Full-Viewport Pinball Playground!
      if (isRoamingRef.current && pg) {
        if (pip?.rig) {
          pg.step(dt, pip.rig);
          pip.wake();
        }
        const ax = (pg.vx - phys.prevPgVx) / dt;
        const ay = (pg.vy - phys.prevPgVy) / dt;
        phys.prevPgVx = pg.vx;
        phys.prevPgVy = pg.vy;
        if (pip && (Math.abs(ax) > 120 || Math.abs(ay) > 120)) {
          pip.feedAccel(ax * 0.45, Math.abs(ay) * 0.45);
        }
        if (pg.bounceCombo > phys.prevBounceCombo) {
          phys.prevBounceCombo = pg.bounceCombo;
          pip?.triggerCapHop(1.18);
        } else if (pg.bounceCombo === 0) {
          phys.prevBounceCombo = 0;
        }
        phys.x = pg.posX;
        phys.y = pg.posY;
        phys.spinDeg = pg.spinDeg;
        applyTransform(phys.x, phys.y, 0, phys.spinDeg);

        const canvas = vfxCanvasRef.current;
        if (canvas) {
          const ctx = syncHiDpiCanvas(canvas, window.innerWidth, window.innerHeight);
          if (ctx) drawPlaygroundVfx(ctx, pg, window.innerWidth, window.innerHeight);
        }

        if (pg.dragging || pg.hasActiveMotion()) {
          phys.rafId = requestAnimationFrame(stepLoop);
        } else {
          phys.settledScrollY = window.scrollY;
          clearVfxCanvas();
        }
        return;
      }

      if (container) {
        const liveTarget = resolveSlidePipTarget(
          container,
          activeDockRefVal.current,
          requestedDockRefVal.current,
          phys.lastAnchorX,
          phys.lastSize,
          alwaysFollowRef.current
        );
        if (liveTarget.kind === "dock") {
          phys.tx = liveTarget.dock.slotCx;
          phys.ty = liveTarget.dock.stickyY;
        } else if (
          liveTarget.kind === "headline" ||
          liveTarget.kind === "corridor" ||
          liveTarget.kind === "companion"
        ) {
          phys.tx = liveTarget.cx;
          phys.ty = liveTarget.cy;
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
      phys.spinDeg *= Math.exp(-10 * dt);

      const remDist = Math.hypot(phys.tx - phys.x, phys.ty - phys.y);
      const speed = Math.hypot(phys.vx, phys.vy);

      let arcOffsetX = 0;
      if (phys.inFlight && phys.flightStartDist > 36) {
        const progress = Math.max(0, Math.min(1, 1 - remDist / phys.flightStartDist));
        const arcPeak = Math.min(36, phys.flightStartDist * 0.12);
        arcOffsetX = Math.sin(progress * Math.PI) * phys.flightArcDir * arcPeak;
      }

      applyTransform(phys.x, phys.y, arcOffsetX, phys.spinDeg);
      pip?.nudgeFlight(phys.vx + arcOffsetX * 3.8, phys.vy);

      if (remDist < 1.4 && speed < 10) {
        phys.x = phys.tx;
        phys.y = phys.ty;
        phys.vx = 0;
        phys.vy = 0;
        phys.spinDeg = 0;
        applyTransform(phys.x, phys.y, 0, 0);
        if (phys.inFlight) {
          phys.inFlight = false;
          setIsFlying(false);
          if (phys.flightStartDist > 52 && pip) {
            pip.setState("tap");
            pip.triggerCapHop(0.75);
          }
          phys.flightStartDist = 0;
        }
        return;
      }

      phys.rafId = requestAnimationFrame(stepLoop);
    };

    const startLoop = () => {
      if (phys.rafId || !winFocusedRef.current) return;
      phys.lastT = performance.now();
      phys.rafId = requestAnimationFrame(stepLoop);
    };
    startLoopRef.current = startLoop;

    const syncTarget = (scrollDeltaY = 0) => {
      const container = containerRef.current;
      if (!container) return;

      if (isRoamingRef.current && pgRef.current) {
        const radius = Math.round((phys.lastSize || 78) * 0.44);
        pgRef.current.setLayout(getViewportArenaBounds(), phys.tx || phys.x, phys.ty || phys.y, radius);
        if (
          !pgRef.current.dragging &&
          Math.abs(window.scrollY - phys.settledScrollY) > SCROLL_RETURN_THRESHOLD
        ) {
          exitRoaming();
        }
        return;
      }

      const target = resolveSlidePipTarget(
        container,
        activeDockRefVal.current,
        requestedDockRefVal.current,
        phys.lastAnchorX,
        phys.lastSize,
        alwaysFollowRef.current
      );

      if (target.kind === "hidden") {
        if (modeKindRef.current !== "hidden") {
          modeKindRef.current = "hidden";
          activeDockRefVal.current = null;
          setModeKind("hidden");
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

      const prevKind = modeKindRef.current;
      const prevDock = activeDockRefVal.current;
      const nextDock = target.kind === "dock" ? target.dock.ref : null;
      const targetX = target.kind === "dock" ? target.dock.slotCx : target.cx;
      const targetY = target.kind === "dock" ? target.dock.stickyY : target.cy;
      const targetSize = target.kind === "dock" ? target.dock.size : target.size;

      if (target.kind === "dock") {
        phys.lastAnchorX = target.dock.slotCx;
        phys.lastSize = target.dock.size;
      }

      const switchedTarget = prevKind !== target.kind || prevDock !== nextDock;
      modeKindRef.current = target.kind;
      activeDockRefVal.current = nextDock;
      if (prevKind !== target.kind) setModeKind(target.kind);
      if (prevDock !== nextDock) setActiveDockRef(nextDock);
      setPipSize((prev) => (Math.abs(prev - targetSize) >= 4 ? targetSize : prev));
      setIsVisibleOnScreen(true);

      if (!phys.hasPos) {
        phys.hasPos = true;
        phys.x = targetX;
        phys.y = targetY;
        phys.tx = targetX;
        phys.ty = targetY;
        phys.vx = 0;
        phys.vy = 0;
        applyTransform(targetX, targetY, 0, 0);
        return;
      }

      phys.tx = targetX;
      phys.ty = targetY;

      if (switchedTarget) {
        const dist = Math.hypot(targetX - phys.x, targetY - phys.y);
        if (dist > 18) {
          phys.inFlight = true;
          phys.flightStartDist = dist;
          phys.flightArcDir = targetY >= phys.y ? -1 : 1;
          setIsFlying(true);
          if (target.kind === "corridor") {
            pipHandleRef.current?.triggerGlance(0, target.lookDir * 160, 1200);
          }
          startLoop();
          return;
        }
      }

      if (!phys.inFlight) {
        const drift = Math.hypot(targetX - phys.x, targetY - phys.y);
        if (drift > 4) {
          startLoop();
        } else {
          phys.x = targetX;
          phys.y = targetY;
          applyTransform(targetX, targetY, 0, 0);
        }
        if (Math.abs(scrollDeltaY) > 12) {
          pipHandleRef.current?.reactScroll(scrollDeltaY);
          pipHandleRef.current?.feedAccel(0, scrollDeltaY * 10);
        }
      } else {
        startLoop();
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

    const initRaf = requestAnimationFrame(() => syncTarget(0));
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      syncTargetRef.current = null;
      startLoopRef.current = null;
      cancelAnimationFrame(initRaf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
    };
  }, [isDisabled, containerRef, layoutVersion, clearVfxCanvas, exitRoaming]);

  useEffect(() => {
    if (!isDisabled) syncTargetRef.current?.(0);
  }, [requestedDockRef, isDisabled, prefs.alwaysFollow]);

  if (isDisabled) return null;

  const suppressPlayBriefly = () => {
    physRef.current.suppressClickUntil = performance.now() + 450;
  };

  const clearTouchHold = () => {
    if (physRef.current.touchHoldTimer) {
      window.clearTimeout(physRef.current.touchHoldTimer);
      physRef.current.touchHoldTimer = 0;
    }
  };

  const beginViewportGrab = (clientX: number, clientY: number, pointerId: number, el: HTMLElement) => {
    const pg = pgRef.current;
    const pip = pipHandleRef.current;
    const rig = pip?.rig;
    if (!pg || !rig) return;

    const phys = physRef.current;
    const radius = Math.round(pipSize * 0.44);
    const wasRoaming = isRoamingRef.current;
    pg.obstacles = [];
    pg.setLayout(getViewportArenaBounds(), phys.tx || phys.x, phys.ty || phys.y, radius);
    if (!wasRoaming) {
      pg.posX = phys.x;
      pg.posY = phys.y;
    }

    phys.inFlight = false;
    setIsFlying(false);
    phys.settledScrollY = window.scrollY;
    isRoamingRef.current = true;
    setIsRoaming(true);

    pg.onGrabStart(clientX, clientY, rig);
    pip.wake();
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    setIsThrowing(true);
    suppressPlayBriefly();
    startLoopRef.current?.();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pgRef.current || !pipHandleRef.current?.rig) return;
    e.stopPropagation();

    if (e.pointerType !== "touch") {
      if (e.button !== 0) return;
      e.preventDefault();
      if (
        modeKindRef.current === "headline" ||
        modeKindRef.current === "companion" ||
        isRoamingRef.current
      ) {
        beginViewportGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
      } else {
        // On a docked slide: quick click still opens the video; drag >= 8px breaks Pip free!
        physRef.current.mousePending = {
          startX: e.clientX,
          startY: e.clientY,
          pointerId: e.pointerId,
          el: e.currentTarget,
        };
      }
      return;
    }

    const p = physRef.current;
    clearTouchHold();
    p.touchPid = e.pointerId;
    p.touchStartX = e.clientX;
    p.touchStartY = e.clientY;
    p.touchMode = "pending";
    const el = e.currentTarget;
    p.touchHoldTimer = window.setTimeout(() => {
      p.touchHoldTimer = 0;
      if (p.touchMode !== "pending") return;
      p.touchMode = "drag";
      beginViewportGrab(p.touchStartX, p.touchStartY, p.touchPid, el);
      try {
        navigator.vibrate?.(12);
      } catch {
        // Ignore unsupported haptics
      }
    }, 240);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pg = pgRef.current;
    const rig = pipHandleRef.current?.rig;
    if (!pg || !rig) return;

    if (e.pointerType !== "touch" && physRef.current.mousePending && !pg.dragging) {
      const mp = physRef.current.mousePending;
      if (Math.hypot(e.clientX - mp.startX, e.clientY - mp.startY) >= DOCK_DRAG_THRESHOLD_PX) {
        physRef.current.mousePending = null;
        beginViewportGrab(e.clientX, e.clientY, mp.pointerId, mp.el);
      }
      return;
    }

    if (e.pointerType === "touch" && physRef.current.touchMode === "pending") {
      const dx = e.clientX - physRef.current.touchStartX;
      const dy = e.clientY - physRef.current.touchStartY;
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        clearTouchHold();
        physRef.current.touchMode = "scroll";
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
        clearTouchHold();
        physRef.current.touchMode = "drag";
        beginViewportGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
      }
      return;
    }

    if (!pg.dragging) return;
    pg.onPointerMove(e.clientX, e.clientY, rig);
    physRef.current.x = pg.posX;
    physRef.current.y = pg.posY;
    physRef.current.spinDeg = pg.spinDeg;
    const node = carrierRef.current;
    if (node) {
      node.style.transform = `translate3d(${pg.posX.toFixed(2)}px, ${pg.posY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${pg.spinDeg.toFixed(2)}deg)`;
    }
    startLoopRef.current?.();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTouchHold();
    physRef.current.mousePending = null;
    physRef.current.touchMode = "idle";
    const pg = pgRef.current;
    const rig = pipHandleRef.current?.rig;
    if (!pg || !pg.dragging) return;
    if (rig) pg.onGrabRelease(rig);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    physRef.current.lastReleaseAt = performance.now();
    physRef.current.settledScrollY = window.scrollY;
    setIsThrowing(false);
    suppressPlayBriefly();

    const nearAnchor = Math.hypot(pg.posX - physRef.current.tx, pg.posY - physRef.current.ty) < 18;
    if (pg.motionState === "hover-idle" && nearAnchor) {
      exitRoaming();
      return;
    }

    startLoopRef.current?.();
  };

  const vfxPortal =
    isRoaming && typeof document !== "undefined"
      ? createPortal(
          <canvas ref={vfxCanvasRef} className="pip-free-vfx pip-travel-vfx" aria-hidden="true" />,
          document.body
        )
      : null;

  return (
    <>
      {vfxPortal}
      <div
        ref={carrierRef}
        className={`pip-travel-carrier ${isVisibleOnScreen || isRoaming ? "is-visible" : ""} ${isFlying ? "is-flying" : ""} ${modeKind === "headline" || modeKind === "companion" || isRoaming ? "is-headline-free" : ""} ${isRoaming ? "is-roaming" : ""} ${isThrowing ? "is-throwing" : ""}`}
        aria-hidden={!isVisibleOnScreen && !isRoaming}
      >
        <div
          className="pip-travel-interactive"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onDoubleClick={() => {
            pipHandleRef.current?.triggerCelebrate();
            pipHandleRef.current?.triggerCapHop(1.25);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (performance.now() < physRef.current.suppressClickUntil) return;
            if (isRoamingRef.current) return;
            if (modeKindRef.current === "dock") {
              const target = activeDockRefVal.current;
              if (target) {
                pipHandleRef.current?.setState("greet");
                pipHandleRef.current?.triggerCapHop(0.8);
                onActivateDockedSlide(target);
              }
            } else {
              pipHandleRef.current?.setState("tap");
              pipHandleRef.current?.triggerCapHop(0.9);
            }
          }}
          title={
            modeKind === "headline" || isRoaming
              ? "الأستاذ Pip — أمسكه وارمِه بحرية في كامل الشاشة!"
              : "انقر لمشاهدة شرح Pip، أو اسحبه للعب والرمي في كامل الشاشة"
          }
        >
          <AdaptivePip
            size={pipSize}
            state="idle"
            accessory="grad-cap"
            interactive={false}
            eyeTrack={!isThrowing}
            paused={(!isVisibleOnScreen && !isRoaming) || paused}
            touchMode="scroll-safe"
            ariaLabel="الأستاذ Pip التفاعلي"
            onPipRef={handlePipRef}
            onPet={suppressPlayBriefly}
            onDoubleTap={suppressPlayBriefly}
          />
        </div>
      </div>
    </>
  );
};
