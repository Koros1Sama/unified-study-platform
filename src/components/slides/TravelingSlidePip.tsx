// ==============================================================================
// المنصة التعليمية الموحدة — الأستاذ Pip المتنقّل والحر في السلايدات (TravelingSlidePip)
// ONE single living Professor Pip with graduation cap & pendulum tassel:
// 1. Top of page (.headline): Free-Hover Throw Playground (grab, fling, wall-bounce)
// 2. Reading a video slide: Sticky Rail Follow (glides smoothly alongside slide + notes)
// 3. Scrolling between video slides: Ghost Carry Corridor + Anticipatory Launch at
//    bottom 25% of screen so you ALWAYS watch Pip visibly swoop from slide A -> slide B!
// 4. Smart silent reminder wink once per lecture if an unwatched Pip video exists.
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdaptivePip } from "../common/AdaptivePip";
import {
  shouldAvoidLoadingPipEngine,
  subscribePipStudyEvents,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type {
  FlxPipElementHandle,
  PipBoundsRect,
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
  | { kind: "hidden" };

const HYSTERESIS_PX = 44;
const FLIGHT_STIFFNESS = 175;
const FLIGHT_DAMPING = 20;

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

    // On desktop rail, glide smoothly alongside the slide + its notes so Pip never leaves early!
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
  lastSize: number
): PipTargetMode {
  const vh = window.innerHeight || 800;
  const allDocks = sampleSlideDocks(container);

  // Explicit hover/focus request always wins when visible
  if (requestedRef) {
    const req = allDocks.find(
      (d) => d.ref === requestedRef && d.cardBottom > 56 && d.cardTop < vh - 20
    );
    if (req) return { kind: "dock", dock: req };
  }

  // Anticipatory active band: docks from top edge down to bottom 25% of viewport (0.93 * vh)
  const activeDocks = allDocks.filter((d) => {
    const topBound = d.variant === "rail" ? d.cardBottom > 110 : d.slotCy > 64;
    const botBound = d.slotCy < vh * 0.93;
    return topBound && botBound;
  });

  // Check if top headline is prominently visible (prefer Free-Hover Headline at top of page)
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
      // Favor a newly entering lower slide slightly once the upper slide card is almost gone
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

    // If headline is right at the top and the first video slide is still low on screen, start in headline!
    if (headlineVisible && headRect && window.scrollY < 70 && chosen.slotCy > vh * 0.72) {
      const isRtl = getComputedStyle(container).direction === "rtl";
      const hx = isRtl ? headRect.left + 58 : headRect.right - 58;
      const hy = headRect.top + headRect.height * 0.5;
      return { kind: "headline", cx: hx, cy: hy, size: 78, rect: headRect };
    }

    return { kind: "dock", dock: chosen };
  }

  // Top of page with no video slide in reading zone -> Free-Hover Playground inside .headline!
  if (headlineVisible && headRect) {
    const isRtl = getComputedStyle(container).direction === "rtl";
    const hx = isRtl ? headRect.left + 58 : headRect.right - 58;
    const hy = headRect.top + headRect.height * 0.5;
    return { kind: "headline", cx: hx, cy: hy, size: 78, rect: headRect };
  }

  // Ghost Carry Corridor: stay cruising gently beside the page if a video slide is nearby!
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

  return { kind: "hidden" };
}

function collectHeadlineObstacles(headEl: HTMLElement): PipBoundsRect[] {
  const hr = headEl.getBoundingClientRect();
  const els = headEl.querySelectorAll<HTMLElement>("h1, p, .kicker");
  const out: PipBoundsRect[] = [];
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect();
    if (r.width < 12 || r.height < 8) continue;
    out.push({
      left: r.left - hr.left - 6,
      top: r.top - hr.top - 4,
      right: r.right - hr.left + 6,
      bottom: r.bottom - hr.top + 4,
    });
  }
  return out;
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

  useEffect(() => {
    const onBlur = () => {
      winFocusedRef.current = false;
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
      syncTargetRef.current?.(0);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const [activeDockRef, setActiveDockRef] = useState<string | null>(null);
  const [modeKind, setModeKind] = useState<"headline" | "dock" | "corridor" | "hidden">("hidden");
  const [pipSize, setPipSize] = useState<number>(78);
  const [isVisibleOnScreen, setIsVisibleOnScreen] = useState<boolean>(false);
  const [isFlying, setIsFlying] = useState<boolean>(false);
  const [isThrowing, setIsThrowing] = useState<boolean>(false);

  const carrierRef = useRef<HTMLDivElement | null>(null);
  const pipHandleRef = useRef<FlxPipElementHandle | null>(null);
  const pgRef = useRef<PipPlaygroundController | null>(null);
  const activeDockRefVal = useRef<string | null>(null);
  const modeKindRef = useRef<"headline" | "dock" | "corridor" | "hidden">("hidden");
  const requestedDockRefVal = useRef<string | null>(requestedDockRef);
  const syncTargetRef = useRef<((scrollDeltaY?: number) => void) | null>(null);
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
    suppressClickUntil: 0,
    prevBounceCombo: 0,
    prevPgVx: 0,
    prevPgVy: 0,
    touchPid: -1,
    touchStartX: 0,
    touchStartY: 0,
    touchMode: "idle" as "idle" | "pending" | "drag" | "scroll",
    touchHoldTimer: 0,
  });

  const handlePipRef = useCallback((el: FlxPipElementHandle | null) => {
    pipHandleRef.current = el;
  }, []);

  useEffect(() => {
    activeDockRefVal.current = activeDockRef;
    onActiveDockChange(isDisabled ? null : activeDockRef);
  }, [activeDockRef, isDisabled, onActiveDockChange]);

  // Subtle silent reminder wink once per lecture if an unwatched Pip video is available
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

  // Listen to study reactions (marking slide reviewed, etc.)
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

  // Lazy-load PipPlaygroundController for Free-Hover Throw inside the Slides .headline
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

  // Main unified tracking + spring flight + headline Free-Hover physics loop
  useEffect(() => {
    const phys = physRef.current;
    if (isDisabled) {
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
      phys.hasPos = false;
      phys.inFlight = false;
      modeKindRef.current = "hidden";
      setModeKind("hidden");
      setIsVisibleOnScreen(false);
      setActiveDockRef(null);
      setIsFlying(false);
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

      // Active Free-Hover Throw inside the Slides .headline!
      if (modeKindRef.current === "headline" && pg && !phys.inFlight && (pg.dragging || pg.hasActiveMotion())) {
        const headEl = container?.querySelector<HTMLElement>("[data-pip-slides-headline]");
        if (headEl && pip?.rig) {
          const hr = headEl.getBoundingClientRect();
          pg.step(dt, pip.rig);
          pip.wake();
          const ax = (pg.vx - phys.prevPgVx) / dt;
          const ay = (pg.vy - phys.prevPgVy) / dt;
          phys.prevPgVx = pg.vx;
          phys.prevPgVy = pg.vy;
          if (Math.abs(ax) > 120 || Math.abs(ay) > 120) {
            pip.feedAccel(ax * 0.45, Math.abs(ay) * 0.45);
          }
          if (pg.bounceCombo > phys.prevBounceCombo) {
            phys.prevBounceCombo = pg.bounceCombo;
            pip.triggerCapHop(1.15);
          } else if (pg.bounceCombo === 0) {
            phys.prevBounceCombo = 0;
          }
          phys.x = hr.left + pg.posX;
          phys.y = hr.top + pg.posY;
          phys.spinDeg = pg.spinDeg;
          applyTransform(phys.x, phys.y, 0, phys.spinDeg);
          if (pg.dragging || pg.hasActiveMotion()) {
            phys.rafId = requestAnimationFrame(stepLoop);
          }
          return;
        }
      }

      // Refresh live target while flying so moving targets land crisply
      if (container) {
        const liveTarget = resolveSlidePipTarget(
          container,
          activeDockRefVal.current,
          requestedDockRefVal.current,
          phys.lastAnchorX,
          phys.lastSize
        );
        if (liveTarget.kind === "dock") {
          phys.tx = liveTarget.dock.slotCx;
          phys.ty = liveTarget.dock.stickyY;
        } else if (liveTarget.kind === "headline" || liveTarget.kind === "corridor") {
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

    const syncTarget = (scrollDeltaY = 0) => {
      const container = containerRef.current;
      if (!container) return;

      const target = resolveSlidePipTarget(
        container,
        activeDockRefVal.current,
        requestedDockRefVal.current,
        phys.lastAnchorX,
        phys.lastSize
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

      // Keep Headline Free-Hover controller bounds synced whenever headline is active
      if (target.kind === "headline" && pgRef.current) {
        const headEl = container.querySelector<HTMLElement>("[data-pip-slides-headline]");
        if (headEl) {
          const hr = target.rect;
          const radius = Math.round(targetSize * 0.44);
          pgRef.current.obstacles = collectHeadlineObstacles(headEl);
          pgRef.current.setLayout(
            { left: 6, top: 6, right: hr.width - 6, bottom: hr.height - 6 },
            targetX - hr.left,
            targetY - hr.top,
            radius
          );
          if (pgRef.current.dragging || pgRef.current.hasActiveMotion()) {
            phys.x = hr.left + pgRef.current.posX;
            phys.y = hr.top + pgRef.current.posY;
            applyTransform(phys.x, phys.y, 0, pgRef.current.spinDeg);
            startLoop();
            return;
          }
        }
      } else if (prevKind === "headline" && pgRef.current) {
        pgRef.current.resetHome();
      }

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
        // Gentle spring follow when sliding smoothly along the same rail/corridor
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
      cancelAnimationFrame(initRaf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (phys.rafId) {
        cancelAnimationFrame(phys.rafId);
        phys.rafId = 0;
      }
    };
  }, [isDisabled, containerRef, layoutVersion]);

  useEffect(() => {
    if (!isDisabled) syncTargetRef.current?.(0);
  }, [requestedDockRef, isDisabled]);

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

  const startHeadlineGrab = (clientX: number, clientY: number, pointerId: number, el: HTMLElement) => {
    const headEl = containerRef.current?.querySelector<HTMLElement>("[data-pip-slides-headline]");
    const pg = pgRef.current;
    const pip = pipHandleRef.current;
    const rig = pip?.rig;
    if (!headEl || !pg || !rig) return;
    const hr = headEl.getBoundingClientRect();
    pg.onGrabStart(clientX - hr.left, clientY - hr.top, rig);
    pip?.wake();
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Ignore capture failures
    }
    setIsThrowing(true);
    suppressPlayBriefly();
    syncTargetRef.current?.(0);
  };

  const handleHeadlinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (modeKindRef.current !== "headline" || !pgRef.current || !pipHandleRef.current?.rig) return;
    e.stopPropagation();
    if (e.pointerType !== "touch") {
      if (e.button !== 0) return;
      e.preventDefault();
      startHeadlineGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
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
      startHeadlineGrab(p.touchStartX, p.touchStartY, p.touchPid, el);
    }, 240);
  };

  const handleHeadlinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pg = pgRef.current;
    const rig = pipHandleRef.current?.rig;
    if (!pg || !rig) return;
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
        startHeadlineGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
      }
      return;
    }
    if (!pg.dragging) return;
    const headEl = containerRef.current?.querySelector<HTMLElement>("[data-pip-slides-headline]");
    if (!headEl) return;
    const hr = headEl.getBoundingClientRect();
    pg.onPointerMove(e.clientX - hr.left, e.clientY - hr.top, rig);
    syncTargetRef.current?.(0);
  };

  const handleHeadlinePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTouchHold();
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
    setIsThrowing(false);
    suppressPlayBriefly();
    syncTargetRef.current?.(0);
  };

  return (
    <div
      ref={carrierRef}
      className={`pip-travel-carrier ${isVisibleOnScreen ? "is-visible" : ""} ${isFlying ? "is-flying" : ""} ${modeKind === "headline" ? "is-headline-free" : ""} ${isThrowing ? "is-throwing" : ""}`}
      aria-hidden={!isVisibleOnScreen}
    >
      <div
        className="pip-travel-interactive"
        onPointerDown={modeKind === "headline" ? handleHeadlinePointerDown : undefined}
        onPointerMove={modeKind === "headline" ? handleHeadlinePointerMove : undefined}
        onPointerUp={modeKind === "headline" ? handleHeadlinePointerEnd : undefined}
        onPointerCancel={modeKind === "headline" ? handleHeadlinePointerEnd : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (performance.now() < physRef.current.suppressClickUntil) return;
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
          modeKind === "headline"
            ? "الأستاذ Pip — أمسكه وارمِه بحرية داخل الترويسة!"
            : "شاهد شرح الأستاذ Pip المتحرك لهذه الشريحة"
        }
      >
        <AdaptivePip
          size={pipSize}
          state="idle"
          accessory="grad-cap"
          interactive={modeKind !== "headline"}
          eyeTrack={!isThrowing}
          paused={!isVisibleOnScreen || paused}
          touchMode="scroll-safe"
          ariaLabel="الأستاذ Pip التفاعلي"
          onPipRef={handlePipRef}
          onPet={suppressPlayBriefly}
          onDoubleTap={suppressPlayBriefly}
        />
      </div>
    </div>
  );
};
