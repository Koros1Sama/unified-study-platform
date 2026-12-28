// ==============================================================================
// المنصة التعليمية الموحدة — ساحة Pip الحرة في ترويسة الأقسام (PipHeadlineStage)
// Uses shared PipPlaygroundController (free-hover throw, wall-bounce, smart
// obstacle avoidance, cap-hop physics & pendulum tassel).
// Zero layout space consumed · Zero mobile scroll trap · 0% CPU when off-screen!
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdaptivePip } from "./AdaptivePip";
import {
  shouldAvoidLoadingPipEngine,
  subscribePipStudyEvents,
  usePipBackgroundPaused,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type {
  FlxPipElementHandle,
  PipBoundsRect,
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
  /** Optional ref to parent banner element (defaults to arena's own parentElement) */
  arenaRef?: React.RefObject<HTMLElement | null>;
  /** Extra class on arena overlay */
  className?: string;
}

function collectTextObstacles(host: HTMLElement): PipBoundsRect[] {
  const hr = host.getBoundingClientRect();
  const targets = host.querySelectorAll<HTMLElement>(
    "h1, h2, p, .kicker, .def-kicker, .pv-head-copy, .pv-summary-bar, .usp-hub-topline, [data-pip-obstacle]"
  );
  const out: PipBoundsRect[] = [];
  for (let i = 0; i < targets.length; i++) {
    const r = targets[i].getBoundingClientRect();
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

function drawArenaVfx(ctx: CanvasRenderingContext2D, pg: PipPlaygroundController, w: number, h: number): void {
  ctx.clearRect(0, 0, w, h);

  if (pg.trail.length >= 2) {
    ctx.save();
    for (let i = 1; i < pg.trail.length; i++) {
      const a = pg.trail[i - 1];
      const b = pg.trail[i];
      const fade = Math.max(0, 1 - b.age / 0.28) * (1 - i / pg.trail.length);
      if (fade <= 0.02) continue;
      ctx.strokeStyle = `rgba(56, 189, 248, ${(fade * 0.42).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, (1 - i / pg.trail.length) * 10);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (let i = 0; i < pg.rings.length; i++) {
    const ring = pg.rings[i];
    const u = Math.min(1, ring.age / Math.max(0.05, ring.life));
    const rad = ring.r0 + (ring.r1 - ring.r0) * (1 - Math.pow(1 - u, 2));
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, rad, 0, Math.PI * 2);
    ctx.strokeStyle = ring.col;
    ctx.globalAlpha = Math.max(0, (1 - u) * 0.72);
    ctx.lineWidth = Math.max(1.2, 3.2 * (1 - u));
    ctx.stroke();
  }

  for (let i = 0; i < pg.sparks.length; i++) {
    const sp = pg.sparks[i];
    const u = Math.min(1, sp.age / Math.max(0.05, sp.life));
    ctx.fillStyle = sp.col;
    ctx.globalAlpha = Math.max(0, 1 - u);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, Math.max(1.2, sp.sz * (1 - u * 0.5)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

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

  const stageRef = useRef<HTMLDivElement | null>(null);
  const vfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const pipHandleRef = useRef<FlxPipElementHandle | null>(null);
  const pgRef = useRef<PipPlaygroundController | null>(null);

  const [inView, setInView] = useState(true);
  const winFocusedRef = useRef<boolean>(
    typeof document !== "undefined" && typeof document.hasFocus === "function"
      ? document.hasFocus()
      : true
  );
  const [isDragging, setIsDragging] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  const wakePhysicsRef = useRef<(() => void) | null>(null);

  const physRef = useRef({
    rafId: 0,
    lastT: 0,
    prevBounceCombo: 0,
    prevVx: 0,
    prevVy: 0,
    width: 320,
    height: 140,
    touchPid: -1,
    touchStartX: 0,
    touchStartY: 0,
    touchMode: "idle" as "idle" | "pending" | "drag" | "scroll",
    touchHoldTimer: 0,
    lastTapAt: 0,
  });

  const isActive = !paused && (ignoreBackgroundPause || !bgPaused) && !isStatic && inView;

  useEffect(() => {
    const onBlur = () => {
      winFocusedRef.current = false;
      setIsDragging(false);
      if (pgRef.current && pgRef.current.dragging && pipHandleRef.current?.rig) {
        pgRef.current.onGrabRelease(pipHandleRef.current.rig);
      }
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
        physRef.current.rafId = 0;
      }
    };
    const onFocus = () => {
      winFocusedRef.current = true;
      if (pgRef.current?.hasActiveMotion()) {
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

  const wakePhysics = useCallback(() => {
    const p = physRef.current;
    if (p.rafId || !pgRef.current || !isActive || !winFocusedRef.current) return;

    const tick = (now: number) => {
      p.rafId = 0;
      if (!winFocusedRef.current) return;
      const pg = pgRef.current;
      const pip = pipHandleRef.current;
      const wrap = actorWrapRef.current;
      if (!pg || !wrap) return;

      const dt = Math.min(0.033, Math.max(0.004, (now - p.lastT) * 0.001));
      p.lastT = now;

      const rig = pip?.rig;
      if (rig) {
        pg.step(dt, rig);
        pip?.wake();
      }

      // Feed horizontal & vertical acceleration into Pip's graduation tassel pendulum!
      const ax = (pg.vx - p.prevVx) / dt;
      const ay = (pg.vy - p.prevVy) / dt;
      p.prevVx = pg.vx;
      p.prevVy = pg.vy;
      if (pip && (Math.abs(ax) > 120 || Math.abs(ay) > 120)) {
        pip.feedAccel(ax * 0.45, Math.abs(ay) * 0.45);
      }

      // Pop Pip's graduation cap playfully on every wall bounce!
      if (pg.bounceCombo > p.prevBounceCombo) {
        p.prevBounceCombo = pg.bounceCombo;
        pip?.triggerCapHop(1.15);
      } else if (pg.bounceCombo === 0) {
        p.prevBounceCombo = 0;
      }

      wrap.style.transform = `translate3d(${pg.posX.toFixed(2)}px, ${pg.posY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${pg.spinDeg.toFixed(2)}deg)`;

      const canvas = vfxCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) drawArenaVfx(ctx, pg, p.width, p.height);
      }

      if (pg.hasActiveMotion()) {
        p.rafId = requestAnimationFrame(tick);
      }
    };

    p.lastT = performance.now();
    p.rafId = requestAnimationFrame(tick);
  }, [isActive]);

  wakePhysicsRef.current = wakePhysics;

  // Pause automatically when scrolled out of viewport (0% CPU!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        setInView(entries[0] ? entries[0].isIntersecting : true);
      },
      { threshold: 0.02 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Dynamically initialize PipPlaygroundController & measure headline arena bounds
  useEffect(() => {
    if (!isActive) {
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
        physRef.current.rafId = 0;
      }
      return;
    }

    let alive = true;
    const syncLayout = () => {
      const stage = stageRef.current;
      const host = arenaRef?.current || stage?.parentElement;
      const pg = pgRef.current;
      if (!stage || !host || !pg) return;

      const r = stage.getBoundingClientRect();
      if (r.width < 80 || r.height < 56) return;
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      physRef.current.width = w;
      physRef.current.height = h;
      const tunedSize = w < 520 ? Math.min(size, 62) : size;
      setEffectiveSize((prev) => (prev === tunedSize ? prev : tunedSize));

      const canvas = vfxCanvasRef.current;
      if (canvas && (canvas.width !== w || canvas.height !== h)) {
        canvas.width = w;
        canvas.height = h;
      }

      const radius = Math.round(tunedSize * 0.44);
      const isRtl = getComputedStyle(host).direction === "rtl";
      // Home perch sits in the open trailing corner (left side in RTL, right side in LTR)
      const homeX = isRtl ? Math.max(radius + 10, 48) : Math.min(w - radius - 10, w - 48);
      const homeY = Math.max(radius + 10, Math.min(h - radius - 10, h * 0.5));

      pg.obstacles = collectTextObstacles(host);
      pg.setLayout({ left: 6, top: 6, right: w - 6, bottom: h - 6 }, homeX, homeY, radius);

      const wrap = actorWrapRef.current;
      if (wrap) {
        wrap.style.transform = `translate3d(${pg.posX.toFixed(2)}px, ${pg.posY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${pg.spinDeg.toFixed(2)}deg)`;
        setLayoutReady(true);
      }
    };

    import("../../vendor/flx-pip")
      .then((mod) => {
        if (!alive) return;
        if (!pgRef.current) {
          pgRef.current = new mod.PipPlaygroundController();
        }
        syncLayout();
      })
      .catch(() => {
        // Keep clean static fallback
      });

    let ro: ResizeObserver | null = null;
    if (stageRef.current && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => syncLayout());
      ro.observe(stageRef.current);
    }

    return () => {
      alive = false;
      ro?.disconnect();
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
        physRef.current.rafId = 0;
      }
    };
  }, [isActive, size, arenaRef]);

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
        if (pg && !pg.dragging) {
          pg.vx = (Math.random() > 0.5 ? 1 : -1) * 210;
          pg.vy = -340;
          pg.spinVel = 380;
          pg.motionState = "ballistic";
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
  }, [reactToStudyEvents, isActive, wakePhysics]);

  const toStageCoords = (clientX: number, clientY: number) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r) return { x: 60, y: 60 };
    return { x: clientX - r.left, y: clientY - r.top };
  };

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
    const pt = toStageCoords(clientX, clientY);
    pg.onGrabStart(pt.x, pt.y, rig);
    pip?.wake();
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

    // Mobile scroll-safe touch disambiguation: tap / double-tap / hold-or-horizontal-throw!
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
    const pt = toStageCoords(e.clientX, e.clientY);
    pg.onPointerMove(pt.x, pt.y, rig);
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
    setIsDragging(false);
    wakePhysics();
  };

  // Static SVG mode: clean minimal zero-CPU perched icon
  if (isStatic) {
    return (
      <div className={`pip-headline-arena is-static ${className}`} aria-hidden="true">
        <div className="pip-headline-static-perch">
          <AdaptivePip size={Math.min(size, 62)} state="idle" paused={true} interactive={false} />
        </div>
      </div>
    );
  }

  return (
    <div ref={stageRef} className={`pip-headline-arena ${className}`}>
      <canvas ref={vfxCanvasRef} className="pip-arena-vfx" aria-hidden="true" />
      <div
        ref={actorWrapRef}
        className={`pip-arena-actor ${isDragging ? "is-dragging" : ""}`}
        style={{ opacity: layoutReady ? 1 : 0, transition: "opacity 0.14s ease" }}
        onPointerDown={handleActorPointerDown}
        onPointerMove={handleActorPointerMove}
        onPointerUp={handleActorPointerEnd}
        onPointerCancel={handleActorPointerEnd}
        onDoubleClick={() => {
          pipHandleRef.current?.triggerCelebrate();
          pipHandleRef.current?.triggerCapHop(1.25);
        }}
        title="الأستاذ Pip — أمسكه وارمِه بحرية أو انقر نقراً مزدوجاً للاحتفال!"
      >
        <AdaptivePip
          size={effectiveSize}
          state={initialState}
          accessory="grad-cap"
          interactive={false}
          eyeTrack={!isDragging}
          paused={!isActive}
          ariaLabel="الأستاذ Pip التفاعلي — اسحبه وارمِه للعب"
          onPipRef={(el) => {
            pipHandleRef.current = el;
          }}
        />
      </div>
    </div>
  );
};
