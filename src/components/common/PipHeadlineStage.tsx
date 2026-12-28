// ==============================================================================
// المنصة التعليمية الموحدة — ساحة Pip الحرة بملء الشاشة (PipHeadlineStage)
// Perches cleanly inside section headlines (zero layout space consumed), then
// breaks free into a full 100vw x 100vh viewport pinball playground the instant
// you grab Pip — with wall-bounce sparks, trails, combo popups, mid-air catch,
// and polite smooth flight back home when you resume studying!
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdaptivePip } from "./AdaptivePip";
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
  usePipBackgroundPaused,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type {
  FlxPipElementHandle,
  PipPlaygroundController,
} from "../../vendor/flx-pip";

interface PipHeadlineStageProps {
  /** Pause whenever a foreground modal covers this page or slide Pip takes over */
  paused?: boolean;
  /** True when this stage itself lives inside a foreground modal (e.g. Quick Switcher PortalModal) */
  ignoreBackgroundPause?: boolean;
  /** CSS pixel size of Professor Pip inside the banner */
  size?: number;
  /** Initial mood state */
  initialState?: string;
  /** React to quiz/grade/download study events */
  reactToStudyEvents?: boolean;
  /** Optional ref to parent banner element (defaults to anchor's own parentElement) */
  arenaRef?: React.RefObject<HTMLElement | null>;
  /** Extra class on overlay */
  className?: string;
}

type RoamMode = "perched" | "roaming" | "returning";

const RETURN_STIFFNESS = 158;
const RETURN_DAMPING = 20;
const SCROLL_RETURN_THRESHOLD = 110;
const CLICK_RETURN_GRACE_MS = 450;

export const PipHeadlineStage: React.FC<PipHeadlineStageProps> = ({
  paused = false,
  ignoreBackgroundPause = false,
  size = 76,
  initialState = "greet",
  reactToStudyEvents = true,
  arenaRef,
  className = "",
}) => {
  const [prefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const bgPaused = usePipBackgroundPaused();
  const isStatic = shouldAvoidLoadingPipEngine(prefs, liveStatus);
  const [effectiveSize, setEffectiveSize] = useState<number>(size);

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const vfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const pipHandleRef = useRef<FlxPipElementHandle | null>(null);
  const pgRef = useRef<PipPlaygroundController | null>(null);

  const [inView, setInView] = useState(true);
  const [roamMode, setRoamMode] = useState<RoamMode>("perched");
  const [isDragging, setIsDragging] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);

  const followActive = prefs.alwaysFollow && !ignoreBackgroundPause;
  const followActiveRef = useRef<boolean>(followActive);
  followActiveRef.current = followActive;

  const roamModeRef = useRef<RoamMode>("perched");
  const winFocusedRef = useRef<boolean>(
    typeof document !== "undefined" && typeof document.hasFocus === "function"
      ? document.hasFocus()
      : true
  );
  const wakePhysicsRef = useRef<(() => void) | null>(null);
  const syncAnchorRef = useRef<(() => void) | null>(null);

  const physRef = useRef({
    rafId: 0,
    lastT: 0,
    prevBounceCombo: 0,
    prevVx: 0,
    prevVy: 0,
    curX: 60,
    curY: 100,
    homeX: 60,
    homeY: 100,
    radius: 34,
    anchorVisible: true,
    inCompanion: false,
    settledScrollY: 0,
    lastReleaseAt: 0,
    touchPid: -1,
    touchStartX: 0,
    touchStartY: 0,
    touchMode: "idle" as "idle" | "pending" | "drag" | "scroll",
    touchHoldTimer: 0,
    lastTapAt: 0,
  });

  const baseAllowed = !paused && (ignoreBackgroundPause || !bgPaused) && !isStatic;
  const isRoaming = roamMode !== "perched";
  const isActive = baseAllowed && (inView || isRoaming);

  const applyActorTransform = useCallback((x: number, y: number, spinDeg = 0) => {
    physRef.current.curX = x;
    physRef.current.curY = y;
    const wrap = actorWrapRef.current;
    if (!wrap) return;
    wrap.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${spinDeg.toFixed(2)}deg)`;
  }, []);

  const clearVfxCanvas = useCallback(() => {
    const canvas = vfxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const measureAnchorHome = useCallback(() => {
    const anchor = anchorRef.current;
    const host = arenaRef?.current || anchor?.parentElement;
    if (!host) return null;
    const rect = host.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const headlineVisible =
      rect.width >= 80 && rect.height >= 48 && rect.bottom > 10 && rect.top < vh - 10;

    if (!headlineVisible && followActiveRef.current) {
      const compSize = Math.min(size, 68);
      const compRadius = Math.round(compSize * 0.44);
      const comp = computeCompanionCornerPerch(compRadius);
      return {
        x: comp.x,
        y: comp.y,
        radius: compRadius,
        tunedSize: compSize,
        visible: true,
        isCompanion: true,
      };
    }

    const tunedSize = rect.width < 520 ? Math.min(size, 62) : size;
    const radius = Math.round(tunedSize * 0.44);
    const isRtl = getComputedStyle(host).direction === "rtl";
    const perch = computeHeadlineHomePerch(rect, isRtl, radius);
    return {
      x: perch.x,
      y: perch.y,
      radius,
      tunedSize,
      visible: headlineVisible,
      isCompanion: false,
    };
  }, [arenaRef, size]);

  const setMode = useCallback((next: RoamMode) => {
    if (roamModeRef.current === next) return;
    roamModeRef.current = next;
    setRoamMode(next);
  }, []);

  const startReturnHome = useCallback(() => {
    const pg = pgRef.current;
    if (!pg || roamModeRef.current === "perched") return;
    if (pg.dragging && pipHandleRef.current?.rig) {
      pg.onGrabRelease(pipHandleRef.current.rig);
    }
    setIsDragging(false);
    pg.motionState = "settle";
    pg.thrusterGlow = 0.9;
    setMode("returning");
    wakePhysicsRef.current?.();
  }, [setMode]);

  // Freeze cleanly at 0% CPU when Chrome loses OS window focus
  useEffect(() => {
    const onBlur = () => {
      winFocusedRef.current = false;
      setIsDragging(false);
      if (pgRef.current?.dragging && pipHandleRef.current?.rig) {
        pgRef.current.onGrabRelease(pipHandleRef.current.rig);
      }
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
        physRef.current.rafId = 0;
      }
    };
    const onFocus = () => {
      winFocusedRef.current = true;
      if (
        roamModeRef.current === "returning" ||
        pgRef.current?.hasActiveMotion()
      ) {
        wakePhysicsRef.current?.();
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  // Reset roaming cleanly if modal/tab hides this stage
  useEffect(() => {
    if (baseAllowed) return;
    if (physRef.current.rafId) {
      cancelAnimationFrame(physRef.current.rafId);
      physRef.current.rafId = 0;
    }
    setIsDragging(false);
    if (pgRef.current) pgRef.current.resetHome();
    setMode("perched");
    clearVfxCanvas();
  }, [baseAllowed, setMode, clearVfxCanvas]);

  const wakePhysics = useCallback(() => {
    const p = physRef.current;
    if (p.rafId || !pgRef.current || !isActive || !winFocusedRef.current) return;

    const tick = (now: number) => {
      p.rafId = 0;
      if (!winFocusedRef.current) return;
      const pg = pgRef.current;
      const pip = pipHandleRef.current;
      if (!pg) return;

      const dt = Math.min(0.033, Math.max(0.004, (now - p.lastT) * 0.001));
      p.lastT = now;

      if (roamModeRef.current === "returning") {
        const home = measureAnchorHome();
        if (home) {
          p.homeX = home.x;
          p.homeY = home.y;
          p.anchorVisible = home.visible;
          p.inCompanion = home.isCompanion;
        }
        const tx = p.homeX;
        const ty = p.anchorVisible ? p.homeY : -p.radius - 24;
        const ax = (tx - pg.posX) * RETURN_STIFFNESS - pg.vx * RETURN_DAMPING;
        const ay = (ty - pg.posY) * RETURN_STIFFNESS - pg.vy * RETURN_DAMPING;
        pg.vx += ax * dt;
        pg.vy += ay * dt;
        pg.posX += pg.vx * dt;
        pg.posY += pg.vy * dt;
        pg.spinDeg *= Math.exp(-9 * dt);
        pg.thrusterGlow = 0.85;

        if (Math.hypot(pg.vx, pg.vy) > 160) {
          pg.trail.unshift({ x: pg.posX, y: pg.posY, age: 0 });
          if (pg.trail.length > 14) pg.trail.pop();
        }
        for (let i = pg.trail.length - 1; i >= 0; i--) {
          pg.trail[i].age += dt;
          if (pg.trail[i].age > 0.3) pg.trail.splice(i, 1);
        }

        if (pip) {
          pip.nudgeFlight(pg.vx, pg.vy);
          pip.feedAccel(ax * 0.35, Math.abs(ay) * 0.35);
          pip.wake();
        }
        applyActorTransform(pg.posX, pg.posY, pg.spinDeg);

        const canvas = vfxCanvasRef.current;
        if (canvas) {
          const ctx = syncHiDpiCanvas(canvas, window.innerWidth, window.innerHeight);
          if (ctx) drawPlaygroundVfx(ctx, pg, window.innerWidth, window.innerHeight);
        }

        const remDist = Math.hypot(tx - pg.posX, ty - pg.posY);
        const spd = Math.hypot(pg.vx, pg.vy);
        if (remDist < 2.2 && spd < 18) {
          pg.resetHome();
          pg.posX = p.homeX;
          pg.posY = p.homeY;
          applyActorTransform(p.homeX, p.homeY, 0);
          clearVfxCanvas();
          if (p.anchorVisible && pip) {
            pip.setState("tap");
            pip.triggerCapHop(0.75);
          }
          setInView(p.anchorVisible);
          setMode("perched");
          return;
        }
        p.rafId = requestAnimationFrame(tick);
        return;
      }

      // Active full-viewport pinball physics ("roaming")
      const rig = pip?.rig;
      if (rig) {
        pg.step(dt, rig);
        pip?.wake();
      }

      // Feed acceleration into graduation tassel pendulum
      const ax = (pg.vx - p.prevVx) / dt;
      const ay = (pg.vy - p.prevVy) / dt;
      p.prevVx = pg.vx;
      p.prevVy = pg.vy;
      if (pip && (Math.abs(ax) > 120 || Math.abs(ay) > 120)) {
        pip.feedAccel(ax * 0.45, Math.abs(ay) * 0.45);
      }

      // Pop graduation cap playfully on every screen wall bounce
      if (pg.bounceCombo > p.prevBounceCombo) {
        p.prevBounceCombo = pg.bounceCombo;
        pip?.triggerCapHop(1.18);
      } else if (pg.bounceCombo === 0) {
        p.prevBounceCombo = 0;
      }

      applyActorTransform(pg.posX, pg.posY, pg.spinDeg);

      const canvas = vfxCanvasRef.current;
      if (canvas) {
        const ctx = syncHiDpiCanvas(canvas, window.innerWidth, window.innerHeight);
        if (ctx) drawPlaygroundVfx(ctx, pg, window.innerWidth, window.innerHeight);
      }

      if (pg.hasActiveMotion()) {
        p.rafId = requestAnimationFrame(tick);
      } else {
        // Settled cleanly in viewport — record scroll baseline for polite auto-return
        p.settledScrollY = window.scrollY;
        clearVfxCanvas();
      }
    };

    p.lastT = performance.now();
    p.rafId = requestAnimationFrame(tick);
  }, [isActive, measureAnchorHome, applyActorTransform, clearVfxCanvas, setMode]);

  wakePhysicsRef.current = wakePhysics;

  // Polite auto-return home when user resumes studying (click outside, scroll, or Escape)
  useEffect(() => {
    if (!isRoaming) return;

    const onOutsidePointerDown = (e: PointerEvent) => {
      if (roamModeRef.current !== "roaming") return;
      const pg = pgRef.current;
      if (!pg || pg.dragging || pg.motionState !== "hover-idle") return;
      if (performance.now() - physRef.current.lastReleaseAt < CLICK_RETURN_GRACE_MS) return;
      const actor = actorWrapRef.current;
      if (actor && e.target instanceof Node && actor.contains(e.target)) return;
      startReturnHome();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") startReturnHome();
    };

    window.addEventListener("pointerdown", onOutsidePointerDown, { capture: true, passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onOutsidePointerDown, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isRoaming, startReturnHome]);

  // Keep perched coordinates synced to .headline on scroll/resize (capture catches modal scrolls too!)
  useEffect(() => {
    if (!baseAllowed) return;
    let alive = true;

    const syncAnchor = () => {
      const home = measureAnchorHome();
      if (!home) return;
      const p = physRef.current;
      const prevCompanion = p.inCompanion;
      const prevVisible = p.anchorVisible;
      p.homeX = home.x;
      p.homeY = home.y;
      p.radius = home.radius;
      p.anchorVisible = home.visible;
      p.inCompanion = home.isCompanion;
      setEffectiveSize((prev) => (prev === home.tunedSize ? prev : home.tunedSize));

      const pg = pgRef.current;
      if (roamModeRef.current === "perched") {
        setInView((prev) => (prev === home.visible ? prev : home.visible));
        if (pg) {
          pg.obstacles = [];
          pg.setLayout(getViewportArenaBounds(), home.x, home.y, home.radius);
          // Smoothly glide when transitioning between top headline <-> companion corner!
          if (prevVisible && home.visible && prevCompanion !== home.isCompanion) {
            pg.posX = p.curX;
            pg.posY = p.curY;
            pg.vx = 0;
            pg.vy = 0;
            startReturnHome();
            return;
          }
          pg.posX = home.x;
          pg.posY = home.y;
        }
        applyActorTransform(home.x, home.y, 0);
        setLayoutReady(true);
      } else if (roamModeRef.current === "roaming" && pg) {
        pg.setLayout(getViewportArenaBounds(), home.x, home.y, home.radius);
        if (
          !pg.dragging &&
          Math.abs(window.scrollY - p.settledScrollY) > SCROLL_RETURN_THRESHOLD
        ) {
          startReturnHome();
        }
      }
    };

    syncAnchorRef.current = syncAnchor;

    import("../../vendor/flx-pip")
      .then((mod) => {
        if (!alive) return;
        if (!pgRef.current) {
          pgRef.current = new mod.PipPlaygroundController();
        }
        syncAnchor();
      })
      .catch(() => {
        // Keep clean static fallback
      });

    let rafTick = 0;
    const onScrollOrResize = () => {
      if (rafTick) return;
      rafTick = requestAnimationFrame(() => {
        rafTick = 0;
        syncAnchor();
      });
    };

    let ro: ResizeObserver | null = null;
    const host = arenaRef?.current || anchorRef.current?.parentElement;
    if (host && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onScrollOrResize);
      ro.observe(host);
    }

    syncAnchor();
    window.addEventListener("scroll", onScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    return () => {
      alive = false;
      syncAnchorRef.current = null;
      if (rafTick) cancelAnimationFrame(rafTick);
      ro?.disconnect();
      window.removeEventListener("scroll", onScrollOrResize, { capture: true });
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [baseAllowed, arenaRef, measureAnchorHome, applyActorTransform, startReturnHome]);

  // Re-sync perch immediately whenever user toggles "alwaysFollow" in Settings
  useEffect(() => {
    if (!baseAllowed) return;
    syncAnchorRef.current?.();
  }, [followActive, baseAllowed]);

  // React organically to study events (quiz answers, streaks, downloads, grades)
  useEffect(() => {
    if (!reactToStudyEvents || !isActive) return;
    return subscribePipStudyEvents((ev) => {
      const pip = pipHandleRef.current;
      const pg = pgRef.current;
      if (!pip) return;
      if (ev.kind === "answer-streak") {
        pip.triggerCelebrate();
        pip.triggerCapHop(1.35);
        if (pg && !pg.dragging && roamModeRef.current === "perched") {
          const p = physRef.current;
          pg.obstacles = [];
          pg.setLayout(getViewportArenaBounds(), p.homeX, p.homeY, p.radius);
          pg.posX = p.homeX;
          pg.posY = p.homeY;
          pg.vx = (Math.random() > 0.5 ? 1 : -1) * 320;
          pg.vy = -440;
          pg.spinVel = 420;
          pg.motionState = "ballistic";
          p.settledScrollY = window.scrollY;
          setMode("roaming");
          wakePhysics();
        }
      } else if (
        ev.kind === "answer-correct" ||
        ev.kind === "download-complete" ||
        ev.kind === "grade-updated" ||
        ev.kind === "slide-reviewed"
      ) {
        pip.triggerCelebrate();
        pip.triggerCapHop(0.95);
      } else if (ev.kind === "answer-wrong") {
        pip.setState("think");
      } else if (ev.kind === "glance" && typeof ev.dx === "number" && typeof ev.dy === "number") {
        pip.triggerGlance(ev.dx, ev.dy, 1200);
      }
    });
  }, [reactToStudyEvents, isActive, setMode, wakePhysics]);

  const clearTouchHold = () => {
    if (physRef.current.touchHoldTimer) {
      window.clearTimeout(physRef.current.touchHoldTimer);
      physRef.current.touchHoldTimer = 0;
    }
  };

  const beginFreeGrab = (clientX: number, clientY: number, pointerId: number, el: HTMLElement) => {
    const pg = pgRef.current;
    const pip = pipHandleRef.current;
    const rig = pip?.rig;
    if (!pg || !rig) return;

    const p = physRef.current;
    const wasPerched = roamModeRef.current === "perched";
    const bounds = getViewportArenaBounds();
    pg.obstacles = [];
    pg.setLayout(bounds, p.homeX, p.homeY, p.radius);
    if (wasPerched) {
      pg.posX = p.homeX;
      pg.posY = p.homeY;
    }

    p.settledScrollY = window.scrollY;
    setMode("roaming");
    pg.onGrabStart(clientX, clientY, rig);
    pip.wake();
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    setIsDragging(true);
    wakePhysics();
  };

  const handleActorPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isActive || !pgRef.current || !pipHandleRef.current?.rig) return;
    e.stopPropagation();

    if (e.pointerType !== "touch") {
      if (e.button !== 0) return;
      e.preventDefault();
      beginFreeGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
      return;
    }

    // Mobile scroll-safe touch disambiguation: tap / double-tap / hold-or-horizontal-throw
    const p = physRef.current;
    clearTouchHold();
    p.touchPid = e.pointerId;
    p.touchStartX = e.clientX;
    p.touchStartY = e.clientY;
    p.touchMode = "pending";
    const targetEl = e.currentTarget;

    p.touchHoldTimer = window.setTimeout(() => {
      p.touchHoldTimer = 0;
      if (p.touchMode !== "pending") return;
      p.touchMode = "drag";
      beginFreeGrab(p.touchStartX, p.touchStartY, p.touchPid, targetEl);
      try {
        navigator.vibrate?.(12);
      } catch {
        // Ignore unsupported haptics
      }
    }, 240);
  };

  const handleActorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
        beginFreeGrab(e.clientX, e.clientY, e.pointerId, e.currentTarget);
      }
      return;
    }

    if (!pg.dragging) return;
    pg.onPointerMove(e.clientX, e.clientY, rig);
    applyActorTransform(pg.posX, pg.posY, pg.spinDeg);
    wakePhysics();
  };

  const handleActorPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTouchHold();
    const pg = pgRef.current;
    const pip = pipHandleRef.current;
    const p = physRef.current;

    if (e.pointerType === "touch" && p.touchMode === "pending") {
      p.touchMode = "idle";
      const now = performance.now();
      const isDouble = now - p.lastTapAt < 320;
      p.lastTapAt = isDouble ? 0 : now;
      if (isDouble) {
        pip?.triggerCelebrate();
        pip?.triggerCapHop(1.2);
      } else {
        pip?.setState("tap");
        pip?.triggerCapHop(0.8);
      }
      return;
    }

    p.touchMode = "idle";
    if (!pg || !pg.dragging) return;
    if (pip?.rig) pg.onGrabRelease(pip.rig);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore already-released capture
    }
    p.lastReleaseAt = performance.now();
    p.settledScrollY = window.scrollY;
    setIsDragging(false);

    // If user barely tapped Pip right on his home perch, return to perched immediately
    const nearHome = Math.hypot(pg.posX - p.homeX, pg.posY - p.homeY) < 16;
    if (pg.motionState === "hover-idle" && nearHome) {
      pg.resetHome();
      pg.posX = p.homeX;
      pg.posY = p.homeY;
      applyActorTransform(p.homeX, p.homeY, 0);
      clearVfxCanvas();
      setMode("perched");
      return;
    }

    wakePhysics();
  };

  // Static SVG mode: clean minimal zero-CPU perched icon directly inside the headline
  if (isStatic) {
    return (
      <div className={`pip-headline-arena is-static ${className}`} aria-hidden="true">
        <div className="pip-headline-static-perch">
          <AdaptivePip size={Math.min(size, 62)} state="idle" paused={true} interactive={false} />
        </div>
      </div>
    );
  }

  const showLiveActor = baseAllowed && layoutReady && (inView || isRoaming);
  const layerNode =
    typeof document !== "undefined"
      ? createPortal(
          <div
            className={`pip-free-viewport-layer ${isRoaming ? "is-roaming" : ""} ${ignoreBackgroundPause ? "is-modal-layer" : ""} ${showLiveActor ? "is-visible" : ""} ${className}`}
            aria-hidden={!showLiveActor}
          >
            {isRoaming && (
              <canvas ref={vfxCanvasRef} className="pip-free-vfx" aria-hidden="true" />
            )}
            <div
              ref={actorWrapRef}
              className={`pip-arena-actor ${isDragging ? "is-dragging" : ""} ${isRoaming ? "is-roaming" : ""}`}
              onPointerDown={handleActorPointerDown}
              onPointerMove={handleActorPointerMove}
              onPointerUp={handleActorPointerEnd}
              onPointerCancel={handleActorPointerEnd}
              onDoubleClick={() => {
                pipHandleRef.current?.triggerCelebrate();
                pipHandleRef.current?.triggerCapHop(1.25);
              }}
              title="الأستاذ Pip — أمسكه وارمِه بحرية في كامل الشاشة!"
            >
              <AdaptivePip
                size={effectiveSize}
                state={initialState}
                accessory="grad-cap"
                interactive={false}
                eyeTrack={!isDragging}
                paused={!isActive}
                ariaLabel="الأستاذ Pip التفاعلي — اسحبه وارمِه في كامل الشاشة"
                onPipRef={(el) => {
                  pipHandleRef.current = el;
                  if (el) syncAnchorRef.current?.();
                }}
              />
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div ref={anchorRef} className="pip-headline-anchor" aria-hidden="true" />
      {layerNode}
    </>
  );
};
