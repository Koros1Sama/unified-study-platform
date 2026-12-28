// ==============================================================================
// المنصة التعليمية الموحدة — حدود ساحة اللعب الكاملة ومؤثرات الرمي (pipPlaygroundVfx)
// Shared by PipHeadlineStage and TravelingSlidePip so Professor Pip can break
// free across the entire 100vw x 100vh viewport with pinball trails, rings,
// sparks, thruster glow, and emoji-free Arabic combo popups.
// ==============================================================================

import type { PipBoundsRect, PipPlaygroundController } from "../vendor/flx-pip";

const EMOJI_STRIP_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

export function getViewportArenaBounds(padding = 10): PipBoundsRect {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  return {
    left: padding,
    top: padding,
    right: Math.max(padding + 160, vw - padding),
    bottom: Math.max(padding + 160, vh - padding),
  };
}

export function computeHeadlineHomePerch(
  rect: DOMRect,
  isRtl: boolean,
  radius: number
): { x: number; y: number } {
  const insetX = Math.max(radius + 10, 48);
  const x = isRtl
    ? Math.min(rect.right - radius - 8, rect.left + insetX)
    : Math.max(rect.left + radius + 8, rect.right - insetX);
  const minY = rect.top + radius + 6;
  const maxY = Math.max(minY, rect.bottom - radius - 6);
  const y = Math.max(minY, Math.min(maxY, rect.top + rect.height * 0.5));
  return { x, y };
}

export function computeCompanionCornerPerch(radius: number): { x: number; y: number } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const isRtl =
    typeof document !== "undefined"
      ? getComputedStyle(document.documentElement).direction === "rtl"
      : true;
  if (vw >= 1120) {
    // Wide desktop: open outer side margin clear of cards and sidebar
    const x = isRtl ? vw - radius - 18 : radius + 18;
    const y = Math.max(96, vh - radius - 72);
    return { x, y };
  }
  // Compact / mobile: bottom trailing corner opposite to toasts and clear of nav bar
  const x = isRtl ? radius + 16 : vw - radius - 16;
  const y = Math.max(96, vh - radius - 80);
  return { x, y };
}

function cleanPopupLabel(raw: string): string {
  return raw.replace(EMOJI_STRIP_RE, "").replace(/\s{2,}/g, " ").trim();
}

export function syncHiDpiCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const pxW = Math.max(1, Math.round(cssW * dpr));
  const pxH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function drawPlaygroundVfx(
  ctx: CanvasRenderingContext2D,
  pg: PipPlaygroundController,
  cssW: number,
  cssH: number
): void {
  ctx.clearRect(0, 0, cssW, cssH);

  // 1. Velocity motion ribbon (outer cyan halo + bright inner core)
  if (pg.trail.length >= 2) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 1; i < pg.trail.length; i++) {
      const a = pg.trail[i - 1];
      const b = pg.trail[i];
      const u = 1 - i / pg.trail.length;
      const fade = Math.max(0, 1 - b.age / 0.32) * u;
      if (fade <= 0.02) continue;

      ctx.strokeStyle = `rgba(56, 189, 248, ${(fade * 0.34).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, u * 16);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(165, 243, 252, ${(fade * 0.52).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, u * 5.5);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Soft hover thruster ring while settling or flying back home
  if (pg.thrusterGlow > 0.04) {
    ctx.save();
    const gx = pg.posX;
    const gy = pg.posY + pg.pipRadius * 0.56;
    const gAlpha = Math.min(0.65, pg.thrusterGlow * 0.58);
    const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, pg.pipRadius * 0.85);
    grad.addColorStop(0, `rgba(45, 212, 191, ${gAlpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(56, 189, 248, ${(gAlpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(gx, gy, pg.pipRadius * 0.85, pg.pipRadius * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Wall-bounce shockwave rings
  for (let i = 0; i < pg.rings.length; i++) {
    const ring = pg.rings[i];
    const u = Math.min(1, ring.age / Math.max(0.05, ring.life));
    const rad = ring.r0 + (ring.r1 - ring.r0) * (1 - Math.pow(1 - u, 2));
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, rad, 0, Math.PI * 2);
    ctx.strokeStyle = ring.col;
    ctx.globalAlpha = Math.max(0, (1 - u) * 0.78);
    ctx.lineWidth = Math.max(1.4, 3.6 * (1 - u));
    ctx.stroke();
  }

  // 4. Neon impact sparks
  for (let i = 0; i < pg.sparks.length; i++) {
    const sp = pg.sparks[i];
    const u = Math.min(1, sp.age / Math.max(0.05, sp.life));
    ctx.fillStyle = sp.col;
    ctx.globalAlpha = Math.max(0, 1 - u);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, Math.max(1.3, sp.sz * (1 - u * 0.45)), 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Crisp Arabic combo & mid-air catch popups (zero emoji)
  const popups = pg.popups || [];
  if (popups.length > 0) {
    ctx.save();
    ctx.font = '800 13px "Cairo", "Tajawal", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < popups.length; i++) {
      const p = popups[i];
      const label = cleanPopupLabel(p.text);
      if (!label) continue;
      ctx.direction = /[\u0600-\u06FF]/.test(label) ? "rtl" : "ltr";
      const u = Math.min(1, p.age / Math.max(0.1, p.life));
      const alpha = u < 0.16 ? u / 0.16 : Math.max(0, 1 - (u - 0.16) / 0.84);
      const scale = u < 0.14 ? 0.8 + (u / 0.14) * 0.25 : 1.05 - u * 0.08;
      const tw = ctx.measureText(label).width;
      const bw = tw + 20;
      const bh = 26;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.scale(scale, scale);

      ctx.fillStyle = "rgba(11, 15, 25, 0.88)";
      ctx.strokeStyle = p.col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.col;
      ctx.fillText(label, 0, 0.5);
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.globalAlpha = 1;
}
