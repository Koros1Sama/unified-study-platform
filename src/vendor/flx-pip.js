// ============================================================================
// @flx/pip — Pip Core v3.0 Brand-Master Zero-Dependency Web Component (<flx-pip>)
// Official Company Logo & Living Cross-Product Mascot SDK (WebGL2 SDF + Canvas2D)
//
// v3.0 Chrome CPU/GPU & Feature Parity Highlights (synced with FlxSuite & CursorStudio):
//   * Pose-Quantized Frame Cache (hashPip3DPose) -> skips WebGL2 draws when unchanged!
//   * Sub-pixel Hover-Bob CSS Transform Hoist -> ~80-92% GPU frame skip while floating!
//   * Configurable FPS Cap (0 Static / 10 / 15 Eco / 30 / 60 Smooth Default)
//   * True 0.00% CPU Idle Gate (5s Calm -> 14s Sleep -> cancels rAF & timers completely!)
//   * Smart Dynamic Density Scale + 34-step body-only AO/shadow WebGL2 SDF shader
//   * Zero Canvas2D ctx.shadowBlur (no Chrome Skia CPU Gaussian blur spikes!)
//   * Zero getBoundingClientRect() layout thrash on 1000Hz pointermove
//   * Dual Interaction Modes: Free-Hover Throw & Smart Pocket + Anchored Tether Tug
//   * Living Brain v3: Autonomous Look-Around, Circular Spin-to-Dizzy, Wall Bonk, Giggle
//   * Cinematic Cutscene Director + Holographic Air-Sketches + 14-Role Cursor Props
//   * Official Brand Exporter: Transparent 3D WebGL2 PNG (64..1024px) & Zero-CPU SVG Logo
//
// Usage:
//   <script type="module" src="./flx-pip.js"></script>
//   <flx-pip skin="carbon-indigo" size="180" fps="60" interactive></flx-pip>
//   <flx-pip skin="ceramic-indigo" size="36" state="logo" fps="0"></flx-pip>
// ============================================================================

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const LN2 = Math.LN2;
const TAU = Math.PI * 2;
const CAM_D = 3.515625;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ============================================================================
// 1. EXACT CLOSED-FORM SPRING KERNEL & OKLCH ADAPTIVE SKIN ENGINE
// ============================================================================
class PipExactSpring {
  constructor(init, halfLife, zeta, eps = 0.001) {
    this.val = init;
    this.vel = 0;
    this.target = init;
    this.halfLife = halfLife;
    this.zeta = zeta;
    this.eps = eps;
  }
  snap(v) { this.val = this.target = v; this.vel = 0; }
  impulse(dv) { this.vel += dv; }
  isSettled() {
    return Math.abs(this.target - this.val) <= this.eps &&
           Math.abs(this.vel) <= this.eps * 4.0;
  }
  step(dtRaw) {
    if (this.isSettled()) {
      this.val = this.target;
      this.vel = 0;
      return false;
    }
    const dt = clamp(dtRaw, 0.0005, 0.050);
    const y = LN2 / Math.max(1e-4, this.halfLife);
    const wn = y / Math.max(0.05, this.zeta);
    const s = wn * wn;
    const delta = s - y * y;
    const j0 = this.val - this.target;
    const relTol = 1e-4 * Math.max(1.0, s);

    let nx, nv;
    if (Math.abs(delta) <= relTol) {
      const ey = Math.exp(-y * dt);
      const j1 = this.vel + j0 * y;
      nx = this.target + ey * (j0 + j1 * dt);
      nv = ey * (this.vel - j1 * y * dt);
    } else if (delta > 0) {
      const w = Math.sqrt(delta);
      const ey = Math.exp(-y * dt);
      const j1 = (this.vel + j0 * y) / w;
      const c = Math.cos(w * dt);
      const sn = Math.sin(w * dt);
      nx = this.target + ey * (j0 * c + j1 * sn);
      nv = ey * ((w * j1 - y * j0) * c - (w * j0 + y * j1) * sn);
    } else {
      const g = Math.sqrt(-delta);
      const y0 = y + g;
      const y1 = y - g;
      const j1 = (this.vel + y0 * j0) / Math.max(1e-5, y0 - y1);
      const j0p = j0 - j1;
      const e0 = Math.exp(-y0 * dt);
      const e1 = Math.exp(-y1 * dt);
      nx = this.target + j0p * e0 + j1 * e1;
      nv = -y0 * j0p * e0 - y1 * j1 * e1;
    }
    this.val = nx;
    this.vel = nv;
    if (this.isSettled()) {
      this.val = this.target;
      this.vel = 0;
      return false;
    }
    return true;
  }
}

function hexToSrgb01(hex) {
  const clean = String(hex || '#6366F1').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16) || 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linToSrgb(c) { const x = clamp(c, 0, 1); return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
function hexLin(hex) { return hexToSrgb01(hex).map(srgbToLin); }
function linToHex(rgb) {
  const f = x => Math.round(linToSrgb(x) * 255).toString(16).padStart(2, '0');
  return '#' + f(rgb[0]) + f(rgb[1]) + f(rgb[2]);
}
function linToOklch(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bv = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(a, bv), Math.atan2(bv, a)];
}
function oklchToLin(L, C, h) {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = L + 0.3963377774 * a + 0.2158037573 * b;
  const m = L - 0.1055613458 * a - 0.0638541728 * b;
  const s = L - 0.0894841775 * a - 1.2914855480 * b;
  const l3 = l * l * l, m3 = m * m * m, s3 = s * s * s;
  return [
    clamp(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3, 0, 1),
    clamp(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3, 0, 1),
    clamp(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3, 0, 1),
  ];
}

const SKIN_NAMES = ['Carbon Indigo', 'Ceramic Pearl', 'Ceramic Indigo', 'Adaptive Carbon', 'Adaptive Ceramic'];

function resolveSkin(skinId, isDark, appPrimHex = '#10B981', appSecHex = '#38BDF8') {
  if (skinId === 0) {
    return {
      id: 0, name: SKIN_NAMES[0],
      collar: isDark ? hexLin('#94A3B8') : hexLin('#475569'), collarMetal: 0.88,
      shell: hexLin('#6366F1'), shellMetal: 0.28,
      shellDeep: hexLin('#28236E'), shellRough: 0.25,
      visor: hexLin('#060A16'), clearcoat: 0.88,
      led: hexLin('#2DD4BF'), rimPower: 2.7,
      rimWarm: isDark ? hexLin('#F59E0B') : hexLin('#D97706'), rimIntensity: isDark ? 0.88 : 0.42,
      rimCool: isDark ? hexLin('#2DD4BF') : hexLin('#0F766E'), badgeDark: 0.0,
      cursor: isDark ? hexLin('#5EEAD4') : hexLin('#0F766E'),
      srgb: {
        collarHi: isDark ? '#CBD5E1' : '#64748B', collarLo: isDark ? '#334155' : '#1E293B',
        shellHi: '#818CF8', shellMid: '#6366F1', shellLo: '#28236E',
        visorHi: '#111D3B', visorLo: '#04060D',
        ledCore: '#CCFBF1', ledMid: '#2DD4BF', ledRim: '#0F766E',
        badgeHi: '#FDE68A', badgeLo: '#D97706',
        cursorHi: isDark ? '#ECFEFF' : '#2DD4BF', cursorLo: isDark ? '#2DD4BF' : '#0F766E',
      }
    };
  }
  if (skinId === 1) {
    return {
      id: 1, name: SKIN_NAMES[1],
      collar: isDark ? hexLin('#475569') : hexLin('#334155'), collarMetal: 0.82,
      shell: hexLin('#F5F1EA'), shellMetal: 0.04,
      shellDeep: hexLin('#CFC4B4'), shellRough: 0.16,
      visor: hexLin('#05070D'), clearcoat: 1.0,
      led: hexLin('#FBBF24'), rimPower: 2.5,
      rimWarm: isDark ? hexLin('#F59E0B') : hexLin('#EA580C'), rimIntensity: isDark ? 0.95 : 0.48,
      rimCool: isDark ? hexLin('#FDE68A') : hexLin('#D97706'), badgeDark: 1.0,
      cursor: isDark ? hexLin('#FBBF24') : hexLin('#B45309'),
      srgb: {
        collarHi: isDark ? '#94A3B8' : '#475569', collarLo: '#1E293B',
        shellHi: '#FFFFFF', shellMid: '#F5F1EA', shellLo: '#CFC4B4',
        visorHi: '#141824', visorLo: '#04050A',
        ledCore: '#FEF3C7', ledMid: '#FBBF24', ledRim: '#D97706',
        badgeHi: '#334155', badgeLo: '#0F172A',
        cursorHi: isDark ? '#FEF3C7' : '#F59E0B', cursorLo: isDark ? '#F59E0B' : '#B45309',
      }
    };
  }
  if (skinId === 2) {
    return {
      id: 2, name: SKIN_NAMES[2],
      collar: isDark ? hexLin('#334155') : hexLin('#1E293B'), collarMetal: 0.80,
      shell: hexLin('#5B5EF4'), shellMetal: 0.04,
      shellDeep: hexLin('#3730A3'), shellRough: 0.14,
      visor: hexLin('#04060E'), clearcoat: 1.0,
      led: hexLin('#2DD4BF'), rimPower: 2.4,
      rimWarm: isDark ? hexLin('#F59E0B') : hexLin('#D97706'), rimIntensity: isDark ? 0.94 : 0.48,
      rimCool: isDark ? hexLin('#2DD4BF') : hexLin('#0F766E'), badgeDark: 1.0,
      cursor: isDark ? hexLin('#5EEAD4') : hexLin('#0F766E'),
      srgb: {
        collarHi: isDark ? '#64748B' : '#334155', collarLo: '#0F172A',
        shellHi: '#818CF8', shellMid: '#5B5EF4', shellLo: '#312E81',
        visorHi: '#0E1730', visorLo: '#03050B',
        ledCore: '#CCFBF1', ledMid: '#2DD4BF', ledRim: '#0F766E',
        badgeHi: '#334155', badgeLo: '#0F172A',
        cursorHi: isDark ? '#ECFEFF' : '#2DD4BF', cursorLo: isDark ? '#2DD4BF' : '#0F766E',
      }
    };
  }
  const pLin = hexLin(appPrimHex), sLin = hexLin(appSecHex);
  const [, cP, hP] = linToOklch(...pLin);
  const [, cS, hS] = linToOklch(...sLin);
  if (skinId === 3) {
    const shCore = oklchToLin(0.58, Math.min(cP, 0.20), hP);
    const shDeep = oklchToLin(0.30, Math.min(cP, 0.20) * 0.70, hP);
    const shHi   = oklchToLin(0.72, Math.min(cP, 0.18), hP);
    const vis    = oklchToLin(0.14, Math.min(0.04, cP * 0.25), hP);
    const ledC   = oklchToLin(0.80, clamp(cS, 0.04, 0.16), hS);
    const curL   = isDark ? ledC : oklchToLin(0.52, Math.min(cS, 0.14), hS);
    return {
      id: 3, name: SKIN_NAMES[3],
      collar: isDark ? hexLin('#94A3B8') : hexLin('#334155'), collarMetal: 0.88,
      shell: shCore, shellMetal: 0.28,
      shellDeep: shDeep, shellRough: 0.25,
      visor: vis, clearcoat: 0.88,
      led: ledC, rimPower: 2.7,
      rimWarm: isDark ? hexLin('#F59E0B') : hexLin('#D97706'), rimIntensity: isDark ? 0.85 : 0.42,
      rimCool: ledC, badgeDark: 0.0,
      cursor: curL,
      srgb: {
        collarHi: isDark ? '#CBD5E1' : '#64748B', collarLo: '#1E293B',
        shellHi: linToHex(shHi), shellMid: linToHex(shCore), shellLo: linToHex(shDeep),
        visorHi: linToHex(oklchToLin(0.18, Math.min(0.05, cP * 0.25), hP)), visorLo: linToHex(vis),
        ledCore: '#F0FDFA', ledMid: linToHex(ledC), ledRim: linToHex(curL),
        badgeHi: '#FDE68A', badgeLo: '#D97706',
        cursorHi: '#ECFEFF', cursorLo: linToHex(curL),
      }
    };
  }
  const shCore = oklchToLin(0.92, Math.min(cP, 0.06), hP);
  const shDeep = oklchToLin(0.76, Math.min(cP, 0.09), hP);
  const shHi   = oklchToLin(0.98, Math.min(cP, 0.03), hP);
  const vis    = oklchToLin(0.12, Math.min(0.03, cP * 0.20), hP);
  const rimP   = oklchToLin(0.72, clamp(cP, 0.08, 0.18), hP);
  const ledC   = oklchToLin(0.82, clamp(cS, 0.06, 0.17), hS);
  const curL   = isDark ? ledC : oklchToLin(0.50, Math.min(cS, 0.15), hS);
  return {
    id: 4, name: SKIN_NAMES[4],
    collar: isDark ? hexLin('#475569') : hexLin('#334155'), collarMetal: 0.82,
    shell: shCore, shellMetal: 0.04,
    shellDeep: shDeep, shellRough: 0.15,
    visor: vis, clearcoat: 1.0,
    led: ledC, rimPower: 2.5,
    rimWarm: rimP, rimIntensity: isDark ? 0.96 : 0.48,
    rimCool: ledC, badgeDark: 1.0,
    cursor: curL,
    srgb: {
      collarHi: isDark ? '#94A3B8' : '#475569', collarLo: '#1E293B',
      shellHi: linToHex(shHi), shellMid: linToHex(shCore), shellLo: linToHex(shDeep),
      visorHi: '#121622', visorLo: '#04050A',
      ledCore: '#F8FAFC', ledMid: linToHex(ledC), ledRim: linToHex(curL),
      badgeHi: '#334155', badgeLo: '#0F172A',
      cursorHi: '#F8FAFC', cursorLo: linToHex(curL),
    }
  };
}

const EYE_PRESET_NAMES = [
  'NEUTRAL', 'BLINK', 'HAPPY_ARC', 'CHEVRON_JOY', 'WINK_R',
  'WIDE_WONDER', 'SQUINT_FOCUS', 'WARN_ALERT', 'THINK_WAVE', 'SLEEP_DIM', 'LOGO_BOLD',
  'CURIOUS_L', 'CURIOUS_R', 'DIZZY_GLITCH', 'RADAR_SCAN', 'YAWN_CHARGE'
];
const EYE_PRESETS = [
  [1.00,1.00, 1.00,1.00, 0.50,0.50, 0.00,0.00, 0.00,0.00, 0.00, 0.00,  0.00, 0.00,  0.00, 0.00, 1.00,1.00],
  [1.08,0.14, 1.08,0.14, 0.50,0.50, 0.45,0.45, 0.45,0.45,-0.08,-0.08,  0.00, 0.00,  0.00, 0.00, 0.65,0.65],
  [1.26,0.68, 1.26,0.68, 0.48,0.48, 0.00,0.00, 0.00,0.00, 1.00, 1.00,  0.00, 0.00,  0.00, 0.00, 1.35,1.35],
  [1.18,0.78, 1.18,0.78, 0.40,0.40, 0.00,0.00, 0.00,0.00, 0.00, 0.00,  0.92, 0.92,  0.00, 0.00, 1.45,1.45],
  [1.02,1.04, 1.24,0.58, 0.50,0.46, 0.00,0.00, 0.00,0.00, 0.10, 0.95,  0.00, 0.00,  0.00, 0.00, 1.10,1.30],
  [1.18,1.24, 1.18,1.24, 0.50,0.50, 0.00,0.00, 0.00,0.00, 0.08, 0.08,  0.00, 0.00, -0.05,-0.05, 1.48,1.48],
  [1.14,0.48, 1.14,0.48, 0.36,0.36, 0.24,0.22, 0.24,0.22, 0.00, 0.00,  0.00, 0.00,  0.12, 0.12, 1.15,1.15],
  [1.08,0.72, 1.08,0.72, 0.18,0.18, 0.30,0.08, 0.30,0.08,-0.15,-0.15,  0.25, 0.25,  0.38, 0.38, 1.60,1.60],
  [1.02,0.80, 1.02,0.80, 0.45,0.45, 0.08,0.08, 0.08,0.08, 0.15, 0.15,  0.00, 0.00, -0.08,-0.08, 1.15,1.15],
  [1.12,0.18, 1.12,0.18, 0.50,0.50, 0.38,0.36, 0.38,0.36,-0.18,-0.18,  0.00, 0.00, -0.06,-0.06, 0.42,0.42],
  [1.16,1.06, 1.16,1.06, 0.50,0.50, 0.00,0.00, 0.00,0.00, 0.06, 0.06,  0.00, 0.00,  0.00, 0.00, 1.20,1.20],
  [1.24,1.26, 1.06,0.54, 0.50,0.34, 0.00,0.00, 0.22,0.14, 0.10, 0.00,  0.00, 0.00, -0.04, 0.22, 1.38,1.02],
  [1.06,0.54, 1.24,1.26, 0.34,0.50, 0.22,0.14, 0.00,0.00, 0.00, 0.10,  0.00, 0.00,  0.22,-0.04, 1.02,1.38],
  [1.14,0.82, 1.14,0.82, 0.22,0.22, 0.00,0.00, 0.00,0.00, 0.00, 0.00,  0.00, 0.00,  0.00, 0.00, 1.42,1.42],
  [1.30,0.34, 1.30,0.34, 0.22,0.22, 0.18,0.18, 0.18,0.18, 0.00, 0.00,  0.00, 0.00,  0.00, 0.00, 1.32,1.32],
  [0.92,1.26, 0.92,1.26, 0.50,0.50, 0.08,0.06, 0.08,0.06,-0.12,-0.12,  0.00, 0.00, -0.08,-0.08, 0.76,0.76],
];

const STATE_NAMES = ['IDLE','CURIOUS','CELEBRATE','TEACH','THINK','ALERT','SLEEP','TAP','GREET','LOGO','SCAN','DIZZY'];

// ============================================================================
// 2. PROCEDURAL WEBAUDIO SFX ENGINE (0 KB assets, voice-capped, muted by default)
// ============================================================================
class PipAudioEngine {
  constructor() { this.enabled = false; this.ctx = null; this.master = null; this.activeVoices = 0; this.lastDragStep = 0; }
  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.ensure().then(() => { if (this.enabled) this.playTap(); });
    return this.enabled;
  }
  ensure() {
    if (!this.ctx && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') return this.ctx.resume().catch(() => {});
    return Promise.resolve();
  }
  tone(f0, f1, dur, gainPeak = 0.08, type = 'sine', delay = 0) {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return;
    if (this.activeVoices >= 6) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    this.activeVoices++;
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.014, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try { osc.disconnect(); g.disconnect(); } catch (_) {}
    };
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  playTap()        { this.tone(520, 860, 0.065, 0.075, 'triangle'); }
  playTeachClick() { this.tone(880, 1240, 0.055, 0.070, 'sine'); this.tone(1320, 1480, 0.075, 0.055, 'sine', 0.04); }
  playDodge()      { this.tone(720, 1380, 0.085, 0.050, 'sine'); }
  playBonk()       { this.tone(240, 95, 0.14, 0.095, 'triangle'); this.tone(480, 210, 0.09, 0.055, 'sine', 0.02); }
  playDragTick(tn) {
    const step = tn > 0.82 ? 3 : (tn > 0.56 ? 2 : (tn > 0.28 ? 1 : 0));
    if (step > this.lastDragStep) this.tone(240 + step * 115, 310 + step * 130, 0.050, 0.055, 'triangle');
    this.lastDragStep = step;
  }
  resetDragTick()  { this.lastDragStep = 0; }
  playRejectSnap() { this.tone(420, 190, 0.09, 0.085, 'triangle'); this.tone(620, 940, 0.08, 0.055, 'sine', 0.04); }
  playPostLand(st) {
    if (st === 0) { this.tone(440, 390, 0.09, 0.065, 'triangle', 0.04); this.tone(360, 290, 0.12, 0.065, 'triangle', 0.18); }
    else if (st === 1) { this.tone(310, 260, 0.18, 0.055, 'sine', 0.06); }
    else if (st === 2) { this.tone(540, 740, 0.07, 0.055, 'sine', 0.02); this.tone(660, 880, 0.08, 0.050, 'sine', 0.12); }
    else if (st === 3) { this.tone(180, 92, 0.14, 0.095, 'triangle', 0.00); this.tone(210, 110, 0.12, 0.075, 'triangle', 0.48); }
    else { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.04, 0.08, 0.060, 'sine', i * 0.07)); }
  }
  playDizzy()      { this.tone(680, 290, 0.22, 0.070, 'sawtooth', 0.0); this.tone(520, 220, 0.24, 0.055, 'triangle', 0.18); }
  playScan()       { this.tone(640, 1180, 0.18, 0.050, 'sine'); }
  playYawn()       { this.tone(420, 240, 0.38, 0.050, 'sine'); }
  playGiggle()     { [660, 820, 990].forEach((f, i) => this.tone(f, f * 1.15, 0.06, 0.060, 'sine', i * 0.075)); }
  playTalkBlip()   { this.tone(480 + Math.random() * 210, 620 + Math.random() * 140, 0.032, 0.028, 'sine'); }
  playCelebrate()  { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.02, 0.10, 0.065, 'triangle', i * 0.065)); }
}
const pipAudio = new PipAudioEngine();

// ============================================================================
// 3. 3D PROJECTION & LIVING COMPANION RIG CONTROLLER (v3.0 — PARITY WITH C++!)
// ============================================================================
function projectPoint3D(wx, wy, wz, cx, cy, unitPx) {
  const denom = Math.max(0.5, CAM_D - wz);
  const sc = CAM_D / denom;
  return { x: cx + unitPx * wx * sc, y: cy - unitPx * wy * sc, scale: sc };
}

const WANDER_LOOK_X = [ 0.075, -0.072,  0.058, -0.042,  0.082, -0.075,  0.010];
const WANDER_LOOK_Y = [ 0.028,  0.036, -0.044,  0.046, -0.012, -0.032,  0.014];
const WANDER_ROLL   = [ 8.5,   -7.5,    5.5,   -9.5,    9.0,   -6.5,    2.0  ];
const WANDER_PRESET = [ 0,      11,     0,      4,      12,     0,      15   ];

class PipRigController {
  constructor() {
    this.state = 0;
    this.stateTime = 0;
    this.totalTime = 0;
    this.idleSec = 0;
    this.powerStage = 0;
    this.maxFps = 60;
    this.allowAutoSleep = true;
    this.lookAroundEnabled = true;

    this.manualOrbit = false;
    this.manualYaw = 0;
    this.manualPitch = 6 * DEG;
    this.manualRoll = 5 * DEG;
    this.telemetryMode = 0;

    this.yaw   = new PipExactSpring(0, 0.072, 0.85, 0.001);
    this.pitch = new PipExactSpring(6 * DEG, 0.072, 0.85, 0.001);
    this.roll  = new PipExactSpring(5 * DEG, 0.072, 0.85, 0.001);
    this.eyeX  = new PipExactSpring(0, 0.028, 0.92, 0.0008);
    this.eyeY  = new PipExactSpring(0, 0.028, 0.92, 0.0008);
    this.sqX   = new PipExactSpring(1.0, 0.080, 0.54, 0.0008);
    this.sqY   = new PipExactSpring(1.0, 0.080, 0.54, 0.0008);
    this.hopY  = new PipExactSpring(0, 0.080, 0.54, 0.0008);
    this.shakeX = new PipExactSpring(0, 0.065, 0.28, 0.001);
    this.curX  = new PipExactSpring(0.64, 0.085, 0.72, 0.001);
    this.curY  = new PipExactSpring(0.45, 0.085, 0.72, 0.001);
    this.curZ  = new PipExactSpring(0.22, 0.085, 0.72, 0.001);
    this.curRot = new PipExactSpring(-0.22, 0.085, 0.72, 0.002);
    this.eyeCh = EYE_PRESETS[0].map(v => new PipExactSpring(v, 0.042, 0.86, 0.002));
    this.activePreset = 0;

    this.ptrDx = 0; this.ptrDy = 0; this.ptrActive = false;
    this.ptrRestSec = 0;
    this.lastPtrDx = 0; this.lastPtrDy = 0;
    this.prevPtrAng = 0; this.hasPrevPtrAng = false;

    this.nextBlinkAt = 3.1;
    this.blinkTimer = -1;
    this.doubleBlinkQueued = false;
    this.prevGazeYaw = 0;
    this.lastSaccadeBlink = -10;

    this.teach = {
      active: false, phase: 0, t: 0, sx: 0, sy: 0, tx: 0, ty: 0, bx: 0, by: 0,
      startRot: -0.22, rot: -0.10, scale: 1, overlayAlpha: 0, sdfVis: 1,
      rippleT: -1, rx: 0, ry: 0, targetEl: null, pressed: false
    };
    this.sparks = [];
    this.tapWink = true;

    this.drag = {
      active: false, rawX: 0, rawY: 0, tension: 0,
      offX: new PipExactSpring(0, 0.070, 0.46, 0.2),
      offY: new PipExactSpring(0, 0.070, 0.46, 0.2),
      rejectStage: 0, rejectT: 0, rejectDur: 1.55, rejectDirX: 1,
      rejectStyle: 0, rejectCount: 0,
      shockT: -1, shockX: 0, shockY: 0,
      dockFlashT: -1, dockFlashHot: false,
      onReaction: null
    };
    this.pokeStreak = 0;
    this.lastPokeAt = -10;
    this.giggleTimer = 0;

    this.bonk = { timer: 0, nx: 0, ny: 0 };
    this.wheelGlance = 0;
    this.holdFocus = false;
    this.wander = { timer: 2.2, step: 0, eyeX: 0.04, eyeY: 0.01, roll: 0, preset: 0, storyT: 0 };
    this.microStory = { active: 0, t: 0, dur: 0, nextAt: 7.5, idx: 0 };
    this.departureT = 0; this.lastExitDx = 0; this.lastExitDy = 0;
    this.shakeHist = []; this.shakeExtremeX = 0; this.shakeDir = 0; this.shakeHasExtreme = false;
    this.spinAccum = 0; this.spinDecayT = 0;
    this.circleSpinAccum = 0;
    this.cursorDodge = { t: 0, side: 1, cooldown: 0 };
    this.sleepYawnT = 0;
    this.talk = { active: false, amp: 0, phase: 0 };
    this.roleOverride = -1;
    this.extraRollRad = 0;
    this.reducedMotion = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onStopTalk = null;
    this._eyeOut = new Float32Array(18);
    this._frame = {};
  }

  pushSpark(sp) {
    if (this.sparks.length >= 48) this.sparks.shift();
    this.sparks.push(sp);
  }
  wrapYawMod2Pi() {
    const turns = Math.round(this.yaw.val / TAU);
    if (turns !== 0) {
      this.yaw.val -= turns * TAU;
      this.yaw.target -= turns * TAU;
    }
  }
  clearReject() {
    if (this.drag.rejectStage > 0) this.wrapYawMod2Pi();
    this.drag.rejectStage = 0;
    this.drag.rejectT = 0;
  }
  clearTeach() {
    if (this.teach.targetEl) this.teach.targetEl.classList.remove('is-pressed');
    this.teach.active = false;
    this.teach.targetEl = null;
    this.teach.pressed = false;
    this.teach.rippleT = -1;
    this.teach.overlayAlpha = 0.0;
  }

  isFullyIdle() {
    const staticIdleReady = (this.maxFps <= 0 && (this.state === 0 || this.state === 6 || this.state === 9));
    if (this.powerStage < 2 && !staticIdleReady) return false;
    if (this.roleOverride >= 0) return false;
    if (this.drag.active || this.drag.rejectStage > 0 || this.giggleTimer > 0 || this.talk.active) return false;
    if (this.bonk.timer > 0 || Math.abs(this.wheelGlance) > 0.02 || this.holdFocus) return false;
    if (this.sleepYawnT > 0 || this.microStory.active > 0 || this.departureT > 0 || this.cursorDodge.t > 0) return false;
    if (this.teach.active || this.teach.rippleT >= 0 || this.drag.shockT >= 0 || this.drag.dockFlashT >= 0) return false;
    if (this.sparks.length > 0) return false;
    const springs = [this.yaw, this.pitch, this.roll, this.eyeX, this.eyeY, this.sqX, this.sqY, this.hopY, this.shakeX, this.curX, this.curY, this.curZ, this.curRot, this.drag.offX, this.drag.offY];
    for (let i = 0; i < springs.length; i++) if (!springs[i].isSettled()) return false;
    for (let i = 0; i < 18; i++) if (!this.eyeCh[i].isSettled()) return false;
    return true;
  }

  onPointerLeave() {
    if (this.ptrActive && this.maxFps > 0) {
      this.lastExitDx = this.ptrDx;
      this.lastExitDy = this.ptrDy;
      this.departureT = this.reducedMotion ? 0 : 1.85;
    }
    this.ptrActive = false;
    this.hasPrevPtrAng = false;
    this.shakeHist = []; this.shakeDir = 0; this.shakeHasExtreme = false;
  }

  onWheel(deltaY) {
    if (this.maxFps <= 0 || this.state === 9) return;
    this.wake();
    const dir = deltaY > 0 ? -1 : 1;
    this.wheelGlance = clamp(this.wheelGlance + dir * 0.42, -0.55, 0.55);
  }

  feedSpinDelta(dYawAbs) {
    if (this.reducedMotion) return;
    this.spinAccum += dYawAbs;
    this.spinDecayT = 0.75;
    if (this.spinAccum > 6.4 && this.state !== 11) {
      this.spinAccum = 0;
      this.triggerDizzy('😵 دوّختني بالتدوير السريع! إعادة تشغيل سريعة...');
    }
  }

  triggerBonk(nx = -1, ny = 0, msg = '💥 آي! ارتطام بالحافة!') {
    this.wake();
    this.bonk.timer = 0.72;
    this.bonk.nx = nx;
    this.bonk.ny = ny;
    this.sqX.impulse(Math.abs(nx) > 0.5 ? -2.6 : 2.2);
    this.sqY.impulse(Math.abs(nx) > 0.5 ? 2.2 : -2.6);
    this.shakeX.impulse(nx * 2.1);
    this.hopY.impulse(0.85);
    pipAudio.playBonk();
    if (this.drag.onReaction) this.drag.onReaction(msg);
    if (!this.reducedMotion) {
      for (let i = 0; i < 10; i++) {
        const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.1;
        const sp = 90 + Math.random() * 140;
        this.pushSpark({ x: -nx * 54, y: -ny * 36, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, life: 0.45, col: i % 2 ? '#FB7185' : '#F59E0B', sz: 4.2 });
      }
    }
  }

  triggerGiggle(msg = '⚡ دغدغة سريعة! Pip يهتز ضاحكاً بشرارات طاقة') {
    this.wake();
    this.giggleTimer = 1.10;
    this.sqX.val = 1.14; this.sqY.val = 0.86;
    this.hopY.impulse(1.35);
    pipAudio.playGiggle();
    if (!this.reducedMotion) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + Math.random() * 0.35;
        const sp = 105 + Math.random() * 115;
        this.pushSpark({ x: 0, y: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, age: 0, life: 0.55 + Math.random() * 0.2, col: i % 2 ? '#2DD4BF' : '#F59E0B', sz: 4.5 });
      }
    }
    if (this.drag.onReaction) this.drag.onReaction(msg);
  }

  triggerDizzy(msg = '😵 دوّختني بهزّ أو تدوير الماوس! إعادة تشغيل رقمية...') {
    if (this.onStopTalk) this.onStopTalk();
    this.clearReject();
    this.clearTeach();
    this.manualOrbit = false;
    this.drag.active = false;
    this.giggleTimer = 0;
    this.sleepYawnT = 0;
    this.state = 11;
    this.stateTime = 0;
    this.idleSec = 0;
    this.powerStage = 0;
    this.teach.sdfVis = 1.0;
    this.sqX.val = 1.12; this.sqY.val = 0.88;
    pipAudio.playDizzy();
    if (this.drag.onReaction) this.drag.onReaction(msg);
    if (!this.reducedMotion) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        this.pushSpark({ x: 0, y: 0, vx: Math.cos(a) * 90, vy: Math.sin(a) * 70 - 30, age: 0, life: 0.60, col: i % 2 ? '#F59E0B' : '#2DD4BF', sz: 4 });
      }
    }
  }

  beginElasticPull() {
    if (this.onStopTalk) this.onStopTalk();
    this.wake();
    this.clearReject();
    this.clearTeach();
    if (this.state === 3 || this.state === 11) this.state = 0;
    this.drag.active = true;
    this.drag.rawX = 0; this.drag.rawY = 0; this.drag.tension = 0;
    this.giggleTimer = 0;
    this.sleepYawnT = 0;
    this.teach.sdfVis = 1.0;
  }

  updateElasticPull(rawDx, rawDy, stageCx, stageCy) {
    if (!this.drag.active) return false;
    this.drag.rawX = rawDx;
    this.drag.rawY = rawDy;
    const dist = Math.hypot(rawDx, rawDy);
    const ux = dist > 0.01 ? rawDx / dist : 0;
    const uy = dist > 0.01 ? rawDy / dist : 0;
    const maxX = 142, maxY = 82;
    const maxDir = 1 / Math.hypot(ux / maxX, uy / maxY || 0.0001);
    const yielded = maxDir * Math.tanh(dist / 132);
    this.drag.offX.target = ux * yielded;
    this.drag.offY.target = uy * yielded;
    this.drag.tension = clamp(dist / 195, 0, 1);
    pipAudio.playDragTick(this.drag.tension);
    if (dist >= 195) {
      this.triggerStubbornReject(ux, stageCx + this.drag.offX.val, stageCy + this.drag.offY.val);
      return true;
    }
    return false;
  }

  releaseElasticPull(stageCx, stageCy) {
    if (!this.drag.active) return;
    const dist = Math.hypot(this.drag.rawX, this.drag.rawY);
    const ux = dist > 0.01 ? this.drag.rawX / dist : 1;
    this.drag.active = false;
    this.drag.offX.target = 0;
    this.drag.offY.target = 0;
    this.drag.tension = 0;
    pipAudio.resetDragTick();
    if (dist >= 44) {
      this.triggerStubbornReject(ux, stageCx + this.drag.offX.val, stageCy + this.drag.offY.val);
    } else if (dist < 8) {
      if (this.totalTime - this.lastPokeAt < 1.35) this.pokeStreak++;
      else this.pokeStreak = 1;
      this.lastPokeAt = this.totalTime;
      if (this.pokeStreak >= 3) {
        this.pokeStreak = 0;
        this.triggerGiggle();
      } else {
        this.setState(7);
      }
    }
  }

  triggerStubbornReject(dirX, sx, sy, forceStyle = -1) {
    this.drag.active = false;
    this.drag.offX.target = 0;
    this.drag.offY.target = 0;
    this.drag.offX.impulse(-dirX * 430);
    this.drag.tension = 0;
    pipAudio.resetDragTick();
    pipAudio.playRejectSnap();
    this.drag.rejectStage = 1;
    this.drag.rejectT = 0;
    this.drag.rejectDirX = dirX >= 0 ? 1 : -1;
    this.drag.rejectStyle = forceStyle >= 0 ? forceStyle : (this.drag.rejectCount++ % 5);
    this.drag.rejectDur = (this.drag.rejectStyle === 1 || this.drag.rejectStyle === 3) ? 1.68 : 1.52;
    this.drag.shockT = 0;
    this.drag.shockX = sx;
    this.drag.shockY = sy;
    this.sqX.val = 1.15; this.sqY.val = 0.85;
    this.curX.impulse(-dirX * 0.85);
    if (!this.reducedMotion) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.random() * 0.4;
        const sp = 95 + Math.random() * 120;
        this.pushSpark({ x: sx, y: sy, world: true, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, age: 0, life: 0.48 + Math.random() * 0.22, col: i % 2 ? '#F59E0B' : '#2DD4BF', sz: 4.5 });
      }
    }
  }

  wake() {
    this.idleSec = 0;
    if (this.powerStage >= 2 && this.state === 6) this.setState(0);
    this.powerStage = (this.maxFps <= 0 && (this.state === 0 || this.state === 9)) ? 2 : 0;
  }

  setState(id, opts = {}) {
    if (this.onStopTalk && !opts.keepTalk) this.onStopTalk();
    this.clearReject();
    this.clearTeach();
    this.drag.active = false;
    this.drag.offX.target = 0; this.drag.offY.target = 0;
    this.drag.tension = 0;
    this.giggleTimer = 0;
    this.sleepYawnT = 0;
    this.state = clamp(id, 0, 11);
    this.stateTime = 0;
    this.idleSec = 0;
    this.powerStage = (id === 6 || id === 9 || (this.maxFps <= 0 && id === 0)) ? 2 : 0;
    this.teach.sdfVis = (id === 9) ? 0.0 : 1.0;

    if (id === 2) {
      this.sqX.val = 1.12; this.sqY.val = 0.88;
      this.hopY.impulse(1.85);
      pipAudio.playCelebrate();
      if (!this.reducedMotion) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + Math.random() * 0.3;
          const sp = 120 + Math.random() * 140;
          this.pushSpark({ x: 0, y: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, age: 0, life: 0.65 + Math.random() * 0.3, col: i % 2 ? '#2DD4BF' : '#F59E0B', sz: 4 + Math.random() * 3 });
        }
      }
    } else if (id === 5) {
      this.shakeX.impulse(this.reducedMotion ? 0.6 : 2.42);
    } else if (id === 6) {
      this.sleepYawnT = this.reducedMotion ? 0.0 : 1.15;
      pipAudio.playYawn();
    } else if (id === 7) {
      this.tapWink = Math.random() < 0.65;
      this.sqX.val = 1.13; this.sqY.val = 0.86;
      this.hopY.impulse(1.05);
      this.curX.impulse(0.62); this.curY.impulse(0.48);
      pipAudio.playTap();
    } else if (id === 8) {
      this.sqX.val = 0.82; this.sqY.val = 0.82;
      this.roll.impulse(2.4);
      pipAudio.playTap();
    } else if (id === 10) {
      pipAudio.playScan();
      if (this.drag.onReaction) this.drag.onReaction('📡 وضع المسح الذكي (RADAR_SCAN) — يفحص الواجهة بدقة!');
    } else if (id === 11) {
      this.triggerDizzy('😵 دوار رقمي! إعادة معايرة شاشة OLED...');
    } else if (id === 3 && opts.tx !== undefined) {
      this.startTeachPoint(opts.sx, opts.sy, opts.tx, opts.ty, opts.targetEl || null);
    }
  }

  startTeachPoint(sx, sy, tx, ty, targetEl = null) {
    this.clearReject();
    this.clearTeach();
    this.manualOrbit = false;
    this.drag.active = false;
    this.sleepYawnT = 0;
    this.state = 3;
    this.stateTime = 0;
    this.idleSec = 0;
    this.powerStage = 0;
    this.teach = {
      active: true, phase: 0, t: 0,
      sx, sy, tx, ty, bx: sx, by: sy,
      startRot: -this.curRot.val, rot: -this.curRot.val,
      scale: 1.0, overlayAlpha: 0.0, sdfVis: 1.0,
      rippleT: -1, rx: tx, ry: ty, targetEl, pressed: false
    };
  }

  onPointer(dx, dy, active) {
    if (this.maxFps <= 0 && !this.drag.active && this.state === 0) {
      this.ptrActive = false;
      return;
    }
    const dist = Math.hypot(dx, dy);
    if (active) {
      const moved = Math.hypot(dx - this.lastPtrDx, dy - this.lastPtrDy);
      if (moved > 1.8) {
        this.ptrRestSec = 0;
        this.lastPtrDx = dx;
        this.lastPtrDy = dy;
      }
      this.departureT = 0;
      if (!this.reducedMotion && dist < 260 && !this.drag.active && this.state <= 1 && !this.manualOrbit) {
        if (!this.shakeHasExtreme) {
          this.shakeExtremeX = dx; this.shakeHasExtreme = true;
        } else {
          const dExt = dx - this.shakeExtremeX;
          if (this.shakeDir === 0) {
            if (Math.abs(dExt) >= 34) { this.shakeDir = dExt > 0 ? 1 : -1; this.shakeExtremeX = dx; }
          } else if ((this.shakeDir > 0 && dx > this.shakeExtremeX) || (this.shakeDir < 0 && dx < this.shakeExtremeX)) {
            this.shakeExtremeX = dx;
          } else if (Math.abs(dExt) >= 34) {
            this.shakeDir = -this.shakeDir;
            this.shakeExtremeX = dx;
            const nowT = this.totalTime;
            this.shakeHist.push(nowT);
            this.shakeHist = this.shakeHist.filter(ts => nowT - ts < 1.15);
            if (this.shakeHist.length >= 5) {
              this.shakeHist = []; this.shakeDir = 0;
              this.triggerDizzy('😵 دوّختني بهزّ الماوس! إعادة تشغيل سريعة...');
            }
          }
        }
        if (dist > 26 && moved > 3.5) {
          const ang = Math.atan2(dy, dx);
          if (this.hasPrevPtrAng) {
            let dAng = ang - this.prevPtrAng;
            if (dAng > Math.PI) dAng -= TAU;
            else if (dAng < -Math.PI) dAng += TAU;
            if (Math.abs(dAng) < 1.6) {
              this.circleSpinAccum += dAng;
              if (Math.abs(this.circleSpinAccum) >= 8.6 && this.state !== 11) {
                this.circleSpinAccum = 0;
                this.triggerDizzy('🌀 دوّختني بالدوران الدائري حولي!');
              }
            }
          }
          this.prevPtrAng = ang;
          this.hasPrevPtrAng = true;
        }
      }
      this.idleSec = 0;
      if (this.powerStage !== 0 && this.state !== 6 && this.state !== 9) this.powerStage = 0;
    }
    this.ptrDx = dx; this.ptrDy = dy; this.ptrActive = active;
  }

  step(dtRaw, stageCx, stageCy, unitPx) {
    let rem = clamp(dtRaw, 0.0005, 0.250);
    let guard = 0;
    while (rem > 0.0001 && guard < 6) {
      const sub = Math.min(rem, 0.050);
      this._stepSingle(sub, stageCx, stageCy, unitPx);
      rem -= sub;
      guard++;
    }
    return this._frame;
  }

  _stepSingle(dt, stageCx, stageCy, unitPx) {
    this.totalTime += dt;
    this.stateTime += dt;
    if (this.ptrActive) this.ptrRestSec += dt;
    if ((!this.ptrActive || this.ptrRestSec > 3.0) && !this.manualOrbit && this.state <= 1 && this.roleOverride < 0) {
      this.idleSec += dt;
    }

    if (this.maxFps <= 0 && this.state === 0 && !this.drag.active && this.drag.rejectStage === 0 && !this.talk.active && this.roleOverride < 0) {
      this.powerStage = 2;
    } else if (this.allowAutoSleep && this.state === 0 && !this.manualOrbit && !this.drag.active && this.drag.rejectStage === 0 && !this.talk.active && this.roleOverride < 0) {
      if (this.idleSec > 14.0) this.setState(6);
      else if (this.idleSec > 5.0) this.powerStage = 1;
      else this.powerStage = 0;
    } else if (this.state === 6 || this.state === 9) {
      this.powerStage = 2;
    }

    const t = this.totalTime;
    const rm = this.reducedMotion ? 0.25 : 1.0;
    const calmMul = (this.powerStage === 1 ? 0.5 : (this.powerStage >= 2 ? 0.0 : 1.0)) * rm;
    const isLogo = (this.state === 9);
    const restPitch = isLogo ? 0 : (6 * DEG);
    const restRoll  = isLogo ? 0 : (5 * DEG);

    let hovX = 0, hovY = 0, idleRoll = 0;
    if (this.state !== 6 && this.state !== 9) {
      const hm = (this.state === 4 ? 0.6 : 1.0) * calmMul;
      hovY = ((6.5 * Math.sin(TAU * t / 3.2) + 1.1 * Math.sin(TAU * t / 5.1 + 0.7)) / 256) * hm;
      hovX = (2.8 * Math.sin(TAU * t / 6.4 + Math.PI / 5) / 256) * hm;
      idleRoll = (1.15 * DEG * Math.sin(TAU * t / 5.1 + 1.2)) * hm;
    }

    if (this.spinDecayT > 0) {
      this.spinDecayT -= dt;
      if (this.spinDecayT <= 0) this.spinAccum = 0;
    }
    this.circleSpinAccum *= Math.exp(-dt * 1.45);
    this.wheelGlance *= Math.exp(-dt * 6.5);
    if (this.bonk.timer > 0) this.bonk.timer = Math.max(0, this.bonk.timer - dt);
    if (this.departureT > 0) this.departureT = Math.max(0, this.departureT - dt);
    if (this.sleepYawnT > 0) this.sleepYawnT = Math.max(0, this.sleepYawnT - dt);
    if (this.cursorDodge.t > 0) this.cursorDodge.t = Math.max(0, this.cursorDodge.t - dt);
    if (this.cursorDodge.cooldown > 0) this.cursorDodge.cooldown = Math.max(0, this.cursorDodge.cooldown - dt);

    if (this.lookAroundEnabled && this.state === 0 && !this.manualOrbit && !this.drag.active && this.powerStage < 2 && (!this.ptrActive || this.ptrRestSec > 2.4)) {
      this.wander.timer -= dt;
      if (this.wander.timer <= 0) {
        this.wander.step = (this.wander.step + 1) % WANDER_LOOK_X.length;
        this.wander.eyeX = WANDER_LOOK_X[this.wander.step];
        this.wander.eyeY = WANDER_LOOK_Y[this.wander.step];
        this.wander.roll = WANDER_ROLL[this.wander.step] * DEG;
        this.wander.preset = WANDER_PRESET[this.wander.step];
        this.wander.storyT = this.wander.preset !== 0 ? 1.15 : 0;
        if (this.wander.step === 2 || this.wander.step === 5) this.doubleBlinkQueued = true;
        this.wander.timer = 2.1 + 1.8 * (0.5 + 0.5 * Math.sin(t * 1.37 + this.wander.step));
      }
      if (this.wander.storyT > 0) this.wander.storyT = Math.max(0, this.wander.storyT - dt);
    } else {
      this.wander.storyT = 0;
    }

    if (this.ptrActive && !this.drag.active && this.drag.rejectStage === 0 && !this.manualOrbit && this.state <= 1 && this.roleOverride < 0 && this.cursorDodge.cooldown <= 0) {
      const curScr = projectPoint3D(this.curX.val, this.curY.val, this.curZ.val, 0, 0, unitPx);
      if (Math.hypot(this.ptrDx - curScr.x, this.ptrDy - curScr.y) < 46) {
        this.cursorDodge.side = (this.curX.val >= 0) ? -1 : 1;
        this.cursorDodge.t = 1.25;
        this.cursorDodge.cooldown = 1.65;
        pipAudio.playDodge();
        this.pushSpark({ x: curScr.x, y: curScr.y, vx: this.cursorDodge.side * 75, vy: -50, age: 0, life: 0.42, col: '#2DD4BF', sz: 4 });
        if (this.drag.onReaction) this.drag.onReaction('✨ مؤشر السهم يراوغ الماوس بخفة!');
      }
    }

    if (this.state === 0 && !this.drag.active && this.drag.rejectStage === 0 && !this.manualOrbit && !this.talk.active && this.powerStage < 2 && this.roleOverride < 0) {
      if (this.microStory.active > 0) {
        this.microStory.t += dt;
        if (this.microStory.active === 2 && Math.abs(this.microStory.t - 0.55) < dt * 0.6) {
          this.pushSpark({ x: -78, y: 4, vx: -42, vy: -48, age: 0, life: 0.45, col: '#F59E0B', sz: 4 });
          pipAudio.playTap();
        }
        if (this.microStory.t >= this.microStory.dur) {
          this.microStory.active = 0;
          this.microStory.nextAt = t + 8.5 + Math.random() * 4.5;
        }
      } else if (t >= this.microStory.nextAt && (!this.ptrActive || Math.hypot(this.ptrDx, this.ptrDy) > 190)) {
        this.microStory.active = (this.microStory.idx++ % 3) + 1;
        this.microStory.t = 0;
        this.microStory.dur = this.microStory.active === 3 ? 2.4 : 2.1;
      }
    } else {
      this.microStory.active = 0;
    }

    this.drag.offX.step(dt);
    this.drag.offY.step(dt);
    if (this.giggleTimer > 0) this.giggleTimer = Math.max(0, this.giggleTimer - dt);
    if (this.drag.shockT >= 0) { this.drag.shockT += dt / 0.36; if (this.drag.shockT >= 1) this.drag.shockT = -1; }
    if (this.drag.dockFlashT >= 0) { this.drag.dockFlashT += dt / 0.52; if (this.drag.dockFlashT >= 1) this.drag.dockFlashT = -1; }
    if (this.drag.rejectStage === 1) {
      this.drag.rejectT += dt;
      if (this.drag.rejectT >= 0.23 || (this.drag.rejectT >= 0.11 && Math.hypot(this.drag.offX.val, this.drag.offY.val) < 14)) {
        this.drag.rejectStage = 2; this.drag.rejectT = 0; this.drag.dockFlashT = 0;
        this.drag.dockFlashHot = (this.drag.rejectStyle === 3);
        this.sqX.val = 1.15; this.sqY.val = 0.85;
        if (this.drag.rejectStyle === 4) this.hopY.impulse(1.35);
        pipAudio.playPostLand(this.drag.rejectStyle);
        const REJECT_LABELS = [
          '🙅 إيماءة رفض أفقية: «لا-لا! مكاني هنا!»',
          '😒 نظرة عتاب جانبية: «من جدّك تحاول تسحبني؟»',
          '✨ نفضة إعادة توازن: «رتّبت نفسي من جديد!»',
          '🔒 قفل مغناطيسي مزدوج: «لن أتحرك من القاعدة!»',
          '🌀 التفافة انتصار 360°: «ما تقدر تمسكني!»'
        ];
        if (this.drag.onReaction) this.drag.onReaction(REJECT_LABELS[this.drag.rejectStyle]);
      }
    } else if (this.drag.rejectStage === 2) {
      this.drag.rejectT += dt;
      if (this.drag.rejectStyle === 3 && Math.abs(this.drag.rejectT - 0.52) < dt * 0.6) {
        this.drag.dockFlashT = 0; this.drag.dockFlashHot = true;
      }
      if (this.drag.rejectT >= this.drag.rejectDur) {
        if (this.drag.rejectStyle === 4) this.wrapYawMod2Pi();
        this.drag.rejectStage = 0; this.drag.rejectT = 0;
      }
    }

    let tgtYaw = 0, tgtPitch = restPitch, tgtRoll = restRoll + idleRoll;
    let tgtEyeX = 0, tgtEyeY = 0;
    let customSq = false;
    let preset = 0, fxMode = 0.0, fxAmt = 0.0;

    if (this.roleOverride >= 0) {
      const r = this.roleOverride;
      const ang = t * 3.2;
      const bob = Math.sin(ang);
      preset = PIP_CURSOR_ROLES[r].eyePreset;
      tgtYaw = -8 * DEG + 5 * DEG * bob;
      tgtPitch = 4 * DEG + 3 * DEG * Math.cos(ang);
      tgtRoll = 4 * DEG * bob;
      if (r === 0) { tgtEyeX = 0.08 * bob; tgtYaw = 12 * DEG * bob; }
      else if (r === 1) { tgtYaw = -13 * DEG; tgtPitch = 9 * DEG; tgtRoll = -7 * DEG + 4 * DEG * bob; fxMode = 3; fxAmt = 0.65; }
      else if (r === 2) { tgtYaw = -10 * DEG; tgtEyeX = -0.08 + 0.06 * bob; }
      else if (r === 3) { tgtYaw = 12 * DEG * bob; tgtRoll = 12 * DEG * Math.cos(ang); fxMode = 1; fxAmt = 0.92; }
      else if (r === 4) { tgtYaw = 10 * DEG * bob; fxMode = 2; fxAmt = 0.88; }
      else if (r === 5) { tgtYaw = -8 * DEG; tgtEyeX = -0.09; tgtEyeY = 0.06; fxMode = 2; fxAmt = 0.65; }
      else if (r === 6) { tgtPitch = -16 * DEG; tgtEyeY = 0.10; }
      else if (r === 7) { tgtRoll = -12 * DEG; this.sqX.target = 1.05 + 0.04 * bob; this.sqY.target = 0.95 - 0.03 * bob; customSq = true; }
      else if (r === 8) { tgtRoll = 12 * DEG; this.sqX.target = 1.05 + 0.04 * bob; this.sqY.target = 0.95 - 0.03 * bob; customSq = true; }
      else if (r === 9) { tgtYaw = 7 * DEG * bob; this.sqX.target = 1.08 + 0.04 * bob; this.sqY.target = 0.92 - 0.03 * bob; customSq = true; }
      else if (r === 10) { tgtPitch = 7 * DEG * bob; this.sqX.target = 0.92 - 0.03 * bob; this.sqY.target = 1.08 + 0.04 * bob; customSq = true; }
      else if (r === 11) { tgtYaw = 10 * DEG * bob; tgtPitch = 8 * DEG * Math.cos(ang); }
      else if (r === 12) { tgtYaw = 10 * DEG; tgtRoll = -12 * DEG + 5 * DEG * Math.sin(ang * 2); hovX = 0.035 * Math.sin(ang * 2); }
      else if (r === 13) { tgtRoll = 14 * DEG + 3 * DEG * bob; tgtPitch = -4 * DEG; tgtEyeX = -0.07; tgtEyeY = 0.07; }
    } else if (this.bonk.timer > 0) {
      preset = 7;
      tgtYaw = -this.bonk.nx * 22 * DEG;
      tgtRoll = this.bonk.nx * 16 * DEG * Math.sin(t * 28);
      tgtEyeX = -this.bonk.nx * 0.11;
      tgtEyeY = this.bonk.ny * 0.08;
    } else if (this.drag.active) {
      const tn = this.drag.tension;
      const px = clamp(this.drag.rawX / 110, -1, 1);
      const py = clamp(this.drag.rawY / 110, -1, 1);
      tgtYaw = -px * 24 * DEG;
      tgtPitch = restPitch + py * 14 * DEG;
      tgtRoll = px * 16 * DEG;
      tgtEyeX = px * (20 / 256);
      tgtEyeY = -py * (12 / 256);
      this.sqX.target = 1.0 + Math.abs(px) * 0.11 * tn - Math.abs(py) * 0.05 * tn;
      this.sqY.target = 1.0 + Math.abs(py) * 0.10 * tn - Math.abs(px) * 0.06 * tn;
      customSq = true;
      if (tn > 0.52) {
        const vib = (tn - 0.52) * 0.018;
        hovX += Math.sin(t * 78) * vib;
        hovY += Math.cos(t * 92) * vib;
      }
      preset = (tn > 0.55) ? 7 : (tn > 0.22 ? 6 : 5);
    } else if (this.drag.rejectStage === 1) {
      const d = this.drag.rejectDirX;
      tgtYaw = -d * 18 * DEG; tgtRoll = d * 14 * DEG; tgtPitch = restPitch + 6 * DEG; tgtEyeX = -d * 0.08;
      preset = 7;
    } else if (this.drag.rejectStage === 2) {
      const rt = this.drag.rejectT, d = this.drag.rejectDirX, st = this.drag.rejectStyle;
      if (st === 0) {
        if (rt < 1.08) {
          const env = Math.sin(clamp(rt / 0.10, 0, 1) * Math.PI * 0.5) * Math.exp(-Math.max(0, rt - 0.25) * 2.1);
          const wave = Math.sin(rt * 19.5) * env;
          tgtYaw = -d * 32 * DEG * wave; tgtRoll = restRoll * 0.35 + d * 7.5 * DEG * wave;
          tgtPitch = restPitch - 2 * DEG; tgtEyeX = -d * 0.120 * Math.sin(rt * 19.5 + 0.55) * env;
          hovX = -d * 0.032 * wave;
        } else { tgtYaw = d * 6 * DEG; tgtRoll = restRoll + 4 * DEG; tgtPitch = restPitch + 5 * DEG; }
        preset = rt < 0.72 ? 7 : (rt < 1.10 ? 6 : 4);
      } else if (st === 1) {
        if (rt < 0.96) {
          const hold = Math.sin(clamp(rt / 0.18, 0, 1) * Math.PI * 0.5);
          tgtYaw = d * 27 * DEG * hold; tgtRoll = -d * 9 * DEG * hold; tgtPitch = restPitch - 4 * DEG; tgtEyeX = d * 0.128 * hold;
        } else if (rt >= 1.24) { tgtYaw = -d * 8 * DEG; tgtRoll = restRoll + 5 * DEG; tgtPitch = restPitch + 6 * DEG; }
        preset = rt < 0.96 ? 6 : (rt < 1.14 ? 1 : (rt < 1.34 ? 0 : 4));
      } else if (st === 2) {
        if (rt < 0.52) {
          const sh = Math.sin(rt * 42.0) * Math.sin(clamp(rt / 0.52, 0, 1) * Math.PI);
          tgtYaw = 20 * DEG * sh; tgtRoll = 13 * DEG * sh; tgtEyeX = 0.075 * sh; hovX = 0.024 * sh;
        } else {
          const br = Math.sin(clamp((rt - 0.52) / 0.65, 0, 1) * Math.PI);
          tgtPitch = restPitch + 8 * DEG * br; hovY += 0.045 * br;
          this.sqX.target = 1.0 - 0.04 * br; this.sqY.target = 1.0 + 0.07 * br; customSq = true;
        }
        preset = rt < 0.45 ? 6 : ((rt > 0.52 && rt < 0.66) || (rt > 0.76 && rt < 0.89) ? 1 : 2);
      } else if (st === 3) {
        const stomp = clamp(1.0 - Math.max(0, rt - 1.18) / 0.45, 0, 1);
        hovY = -0.055 * stomp;
        this.sqX.target = 1.0 + 0.11 * stomp; this.sqY.target = 1.0 - 0.08 * stomp; customSq = true;
        if (rt > 0.24 && rt < 1.12) {
          const u = (rt - 0.24) / 0.88;
          const sh = Math.sin(u * Math.PI * 4.0) * Math.sin(u * Math.PI);
          tgtYaw = -d * 28 * DEG * sh; tgtRoll = d * 6 * DEG * sh;
          tgtEyeX = -d * 0.115 * Math.sin(u * Math.PI * 4.0 + 0.4) * Math.sin(u * Math.PI);
        } else { tgtPitch = restPitch - 5 * DEG * stomp; tgtRoll = 0; }
        preset = rt < 1.22 ? 7 : 6;
      } else {
        if (rt < 0.84) {
          const u = clamp(rt / 0.84, 0, 1);
          const eu = u < 0.5 ? 16 * u * u * u * u * u : 1 - Math.pow(-2 * u + 2, 5) / 2;
          tgtYaw = -d * TAU * eu;
          tgtRoll = restRoll + d * 12 * DEG * Math.sin(u * Math.PI);
          tgtPitch = restPitch + 10 * DEG * Math.sin(u * Math.PI);
          tgtEyeX = -d * 0.085 * Math.sin(u * Math.PI);
        } else { tgtYaw = -d * TAU; tgtRoll = restRoll + 4 * DEG; tgtPitch = restPitch + 5 * DEG; }
        preset = rt < 1.05 ? 3 : 4;
      }
    } else if (this.giggleTimer > 0) {
      const gt = 1.10 - this.giggleTimer;
      const env = Math.sin(clamp(gt / 1.10, 0, 1) * Math.PI);
      const w = Math.sin(gt * 32.0) * env;
      tgtYaw = 22 * DEG * w; tgtRoll = restRoll + 11 * DEG * w; tgtPitch = restPitch + 8 * DEG * env;
      tgtEyeX = 0.085 * w; hovY += 0.04 * Math.abs(Math.sin(gt * 14.0)) * env;
      preset = this.giggleTimer > 0.30 ? 3 : 2;
    } else if (this.manualOrbit) {
      tgtYaw = this.manualYaw; tgtPitch = this.manualPitch; tgtRoll = this.manualRoll;
    } else if (this.state === 3 && this.teach.active) {
      const dx = this.teach.tx - stageCx, dy = this.teach.ty - stageCy;
      const ux = Math.tanh(dx / 320), uy = Math.tanh(dy / 320);
      tgtYaw = ux * 28 * DEG; tgtPitch = restPitch - uy * 18 * DEG;
      tgtEyeX = ux * (22 / 256) - (this.yaw.val / (28 * DEG)) * (10 / 256);
      tgtEyeY = -uy * (14 / 256);
      if (this.teach.phase === 2) tgtPitch -= 5 * DEG * Math.sin(clamp(this.teach.t / 0.17, 0, 1) * Math.PI);
      preset = (this.teach.phase >= 2) ? 2 : 0;
    } else if (this.state === 4) {
      tgtYaw = -10 * DEG + 4 * DEG * Math.sin(t * 1.1); tgtPitch = 10 * DEG; tgtRoll = 3 * DEG;
      tgtEyeX = -0.05; tgtEyeY = 0.04; preset = 8;
    } else if (this.state === 5) {
      tgtYaw = 0; tgtPitch = 4 * DEG; tgtRoll = 0; preset = 7;
    } else if (this.state === 6) {
      if (this.sleepYawnT > 0) {
        const u = 1.0 - this.sleepYawnT / 1.15;
        const swell = Math.sin(u * Math.PI);
        tgtPitch = restPitch + 8 * DEG * swell - 10 * DEG * u; tgtRoll = 2 * DEG;
        hovY = (-10 / 256) * u + 0.025 * swell;
        this.sqX.target = 1.0 - 0.04 * swell; this.sqY.target = 1.0 + 0.07 * swell; customSq = true;
        preset = 15;
      } else {
        tgtPitch = -4 * DEG; tgtRoll = 2 * DEG; hovY = -10 / 256; preset = 9;
      }
    } else if (this.state === 10) {
      const sw = Math.sin(t * 2.1);
      tgtYaw = sw * 26 * DEG; tgtPitch = restPitch - 2 * DEG; tgtRoll = -sw * 4 * DEG; tgtEyeX = sw * 0.075;
      preset = 14; fxMode = 2.0; fxAmt = 1.0;
    } else if (this.state === 11) {
      const dtz = this.stateTime;
      if (dtz < 1.65) {
        const wob = Math.sin(clamp(dtz / 0.15, 0, 1) * Math.PI * 0.5);
        tgtYaw = Math.sin(dtz * 9.5) * 24 * DEG * wob;
        tgtPitch = restPitch + Math.cos(dtz * 9.5) * 14 * DEG * wob;
        tgtRoll = Math.sin(dtz * 9.5 + 1.1) * 16 * DEG * wob;
        hovX += Math.cos(dtz * 9.5) * 0.032 * wob; hovY += Math.sin(dtz * 9.5) * 0.024 * wob;
        preset = 13; fxMode = 1.0; fxAmt = clamp((1.65 - dtz) / 0.18, 0, 1);
      } else {
        const u = (dtz - 1.65) / 0.65;
        const sh = Math.sin(u * Math.PI * 5.0) * (1.0 - u);
        tgtYaw = 20 * DEG * sh; tgtRoll = 10 * DEG * sh;
        const dtR = dtz - 1.65;
        preset = (dtR < 0.14 || (dtR > 0.26 && dtR < 0.40)) ? 1 : 6;
      }
    } else if (this.talk.active) {
      const amp = this.talk.amp;
      tgtYaw = 8 * DEG * Math.sin(t * 2.2) - 4 * DEG;
      tgtPitch = restPitch - 8 * DEG + Math.sin(t * 9.5) * 4.5 * DEG * amp;
      tgtRoll = restRoll + Math.sin(t * 3.1) * 4 * DEG;
      tgtEyeX = -0.02; tgtEyeY = -0.04;
      preset = (Math.sin(t * 2.5) > 0.65) ? 2 : 0;
      fxMode = 3.0; fxAmt = amp;
    } else if (this.state === 9) {
      tgtYaw = 0; tgtPitch = 0; tgtRoll = 0; preset = 10;
    } else if (this.state === 2) {
      preset = this.stateTime < 0.65 ? 3 : 2;
    } else if (this.state === 7) {
      preset = this.tapWink ? 4 : 5;
    } else if (this.state === 8) {
      tgtYaw = 10 * DEG * Math.sin(this.stateTime * 5.0) * Math.exp(-this.stateTime * 2.2);
      tgtRoll = restRoll + 9 * DEG * Math.sin(this.stateTime * 6.0) * Math.exp(-this.stateTime * 2.5);
      if (this.ptrActive && this.ptrRestSec <= 2.4) {
        const ux = Math.tanh(this.ptrDx / 340), uy = Math.tanh(this.ptrDy / 340);
        tgtYaw += ux * 16 * DEG;
        tgtPitch = restPitch - uy * 10 * DEG;
        tgtEyeX = ux * (20 / 256);
        tgtEyeY = -uy * (12 / 256);
      }
      preset = this.stateTime < 0.7 ? 2 : 4;
    } else if (this.microStory.active > 0) {
      const ms = this.microStory, u = clamp(ms.t / ms.dur, 0, 1), hold = Math.sin(u * Math.PI);
      if (ms.active === 1) {
        tgtYaw = 24 * DEG * hold; tgtPitch = restPitch + 8 * DEG * hold; tgtRoll = restRoll - 6 * DEG * hold;
        tgtEyeX = 0.085 * hold; tgtEyeY = 0.045 * hold; preset = ms.t > 1.35 ? 2 : 0;
      } else if (ms.active === 2) {
        tgtYaw = -25 * DEG * hold; tgtPitch = restPitch - 5 * DEG * hold; tgtRoll = restRoll + 7 * DEG * hold;
        tgtEyeX = -0.095 * hold; tgtEyeY = -0.015 * hold; preset = 11;
      } else {
        const sw = Math.sin(u * TAU);
        tgtYaw = 22 * DEG * sw; tgtRoll = restRoll - 7 * DEG * sw; tgtEyeX = 0.08 * sw;
        preset = ms.t < 1.1 ? 11 : 12;
      }
    } else if (this.ptrActive && this.ptrRestSec <= 2.4 && this.powerStage < 2) {
      const distP = Math.hypot(this.ptrDx, this.ptrDy);
      const ux = Math.tanh(this.ptrDx / 340), uy = Math.tanh(this.ptrDy / 340);
      const maxY = (this.state === 1 ? 32 : 24) * DEG;
      const maxP = (this.state === 1 ? 20 : 15) * DEG;
      tgtYaw = ux * maxY; tgtPitch = restPitch - uy * maxP;
      tgtEyeX = ux * (23 / 256) - (this.yaw.val / maxY) * (11 / 256);
      tgtEyeY = -uy * (13 / 256);
      if (distP < 120 && this.state <= 1) {
        const prox = clamp(1.0 - distP / 120, 0, 1);
        tgtRoll += (this.ptrDx >= 0 ? -1 : 1) * 10 * DEG * prox;
        this.sqX.target = 1.0 + 0.042 * prox; this.sqY.target = 1.0 + 0.042 * prox; customSq = true;
        preset = (this.ptrDx >= 0) ? 12 : 11;
      } else if (this.state === 1) preset = 12;
      if (Math.abs(tgtYaw - this.prevGazeYaw) > 16 * DEG && (t - this.lastSaccadeBlink) > 0.75) {
        this.lastSaccadeBlink = t;
        if (Math.random() < 0.65 && this.blinkTimer < 0) this.blinkTimer = 0;
      }
      this.prevGazeYaw = tgtYaw;
    } else if (this.departureT > 0 && this.powerStage < 2) {
      const fade = clamp(this.departureT / 0.65, 0, 1);
      const ux = Math.tanh(this.lastExitDx / 340), uy = Math.tanh(this.lastExitDy / 340);
      tgtYaw = ux * 22 * DEG * fade; tgtPitch = restPitch - uy * 12 * DEG * fade;
      tgtEyeX = ux * (18 / 256) * fade; tgtEyeY = -uy * (10 / 256) * fade;
    } else if (this.state === 0 && this.powerStage < 2 && this.lookAroundEnabled) {
      const lf = this.powerStage === 1 ? 0.55 : 1.0;
      tgtEyeX = this.wander.eyeX * lf;
      tgtEyeY = this.wander.eyeY * lf;
      tgtYaw = this.wander.eyeX * 260 * DEG * lf;
      tgtPitch = restPitch - this.wander.eyeY * 180 * DEG * lf;
      tgtRoll = restRoll + this.wander.roll * lf;
      if (this.wander.storyT > 0 && this.wander.preset !== 0) preset = this.wander.preset;
    }

    if (Math.abs(this.wheelGlance) > 0.01 && this.state <= 1 && this.roleOverride < 0) {
      tgtEyeY += this.wheelGlance * 0.14;
      tgtPitch -= this.wheelGlance * 14 * DEG;
    }
    if (this.holdFocus && this.state <= 1 && this.roleOverride < 0) {
      preset = 6; this.sqX.target = 1.06; this.sqY.target = 0.94; customSq = true;
    }
    tgtRoll += this.extraRollRad;
    if (!this.manualOrbit && this.state !== 6 && this.state !== 9) {
      tgtRoll -= (11 * DEG) * Math.tanh((0.18 * this.yaw.vel) / (11 * DEG));
    }

    this.yaw.target = tgtYaw; this.pitch.target = tgtPitch; this.roll.target = tgtRoll;
    this.eyeX.target = tgtEyeX; this.eyeY.target = tgtEyeY;
    if (!customSq) { this.sqX.target = 1.0; this.sqY.target = 1.0; }
    this.hopY.target = 0.0; this.shakeX.target = 0.0;

    if (this.state === 2 && this.stateTime > 1.35) this.setState(0);
    if (this.state === 7 && this.stateTime > 0.52) this.setState(0);
    if (this.state === 8 && this.stateTime > 1.25) this.setState(0);
    if (this.state === 5 && this.stateTime > 1.55) this.setState(0);
    if (this.state === 11 && this.stateTime > 2.30) this.setState(0);

    if (!this.drag.active && this.drag.rejectStage === 0 && this.giggleTimer <= 0 && this.bonk.timer <= 0 &&
        this.microStory.active === 0 && (this.state === 0 || this.state === 1) && this.powerStage < 2 && this.roleOverride < 0) {
      if (this.blinkTimer < 0 && t >= this.nextBlinkAt) {
        this.blinkTimer = 0;
        const ibi = clamp(2.8 - 1.65 * Math.log(Math.max(1e-4, 1 - Math.random())), 2.8, 6.5);
        const dbl = this.doubleBlinkQueued || Math.random() < 0.12;
        this.doubleBlinkQueued = false;
        this.nextBlinkAt = t + (dbl ? 0.24 : ibi);
      }
      if (this.blinkTimer >= 0) {
        this.blinkTimer += dt;
        if (this.blinkTimer < 0.155) preset = 1;
        else this.blinkTimer = -1;
      }
    } else {
      this.blinkTimer = -1;
    }

    this.activePreset = preset;
    const pVals = EYE_PRESETS[preset];
    for (let i = 0; i < 18; i++) {
      let tv = pVals[i];
      if (preset === 8 && (i === 1 || i === 3)) {
        tv = 0.74 + 0.28 * Math.sin(t * 7.5 + (i === 1 ? 0 : Math.PI * 0.55));
      } else if (preset === 15 && (i === 1 || i === 3) && this.sleepYawnT > 0) {
        const u = 1.0 - clamp(this.sleepYawnT / 1.15, 0, 1);
        tv = u < 0.45 ? lerp(0.95, 1.32, u / 0.45) : lerp(1.32, 0.20, (u - 0.45) / 0.55);
      } else if (this.talk.active && (i === 16 || i === 17)) {
        tv = pVals[i] * (0.90 + 0.25 * this.talk.amp);
      }
      this.eyeCh[i].target = tv;
      this.eyeCh[i].step(dt);
    }

    let cVis = (this.state === 9 || this.roleOverride >= 0) ? 0.0 : 1.0;
    if (this.drag.active) {
      const dir = this.drag.rawX >= 0 ? 1 : -1;
      this.curX.target = dir * 0.72 + Math.sin(t * 24) * 0.05 * this.drag.tension;
      this.curY.target = 0.56 + Math.cos(t * 20) * 0.05 * this.drag.tension;
      this.curZ.target = 0.40;
      this.curRot.target = -dir * 0.34 + Math.sin(t * 24) * 0.20;
    } else if (this.drag.rejectStage > 0) {
      const rt = this.drag.rejectT, st = this.drag.rejectStyle, d = this.drag.rejectDirX;
      if (this.drag.rejectStage === 1) {
        this.curX.target = -d * 0.76; this.curY.target = 0.48; this.curZ.target = 0.40; this.curRot.target = d * 0.35;
      } else if (st === 0) {
        const w = Math.sin(rt * 21.0) * Math.exp(-rt * 1.4);
        this.curX.target = 0.62 + 0.19 * w; this.curY.target = 0.54; this.curZ.target = 0.42; this.curRot.target = -0.22 + 0.52 * w;
      } else if (st === 1) {
        this.curX.target = d * 0.72; this.curY.target = 0.52; this.curZ.target = 0.36; this.curRot.target = -d * 0.42;
      } else if (st === 2) {
        const a = rt * 5.2;
        this.curX.target = Math.cos(a) * 0.78; this.curY.target = 0.16 + Math.sin(a) * 0.34; this.curZ.target = Math.sin(a) * 0.52; this.curRot.target = -0.25 + 0.3 * Math.cos(a);
      } else if (st === 3) {
        this.curX.target = -d * 0.68; this.curY.target = 0.52; this.curZ.target = 0.46; this.curRot.target = d * 0.28 + 0.15 * Math.sin(rt * 18);
      } else {
        const a = rt * 7.8;
        this.curX.target = Math.cos(a) * 0.80; this.curY.target = 0.24 + Math.sin(a * 1.5) * 0.32; this.curZ.target = Math.sin(a) * 0.54; this.curRot.target = -a * 0.35;
      }
    } else if (this.giggleTimer > 0) {
      const w = Math.sin(this.giggleTimer * 28);
      this.curX.target = 0.68 + 0.14 * w; this.curY.target = 0.48 + 0.10 * Math.abs(w); this.curZ.target = 0.40; this.curRot.target = -0.22 + 0.40 * w;
    } else if (this.state === 2) {
      const a = this.stateTime * 8.2;
      this.curX.target = Math.cos(a) * 0.78; this.curY.target = 0.20 + Math.sin(a * 1.5) * 0.34; this.curZ.target = Math.sin(a) * 0.50; this.curRot.target = -a * 0.4;
    } else if (this.state === 4) {
      const a = t * 3.6;
      this.curX.target = Math.cos(a) * 0.78; this.curY.target = Math.sin(a) * 0.32; this.curZ.target = Math.sin(a) * 0.52;
      this.curRot.target = -Math.atan2(Math.cos(a) * 0.32, -Math.sin(a) * 0.78) - Math.PI * 0.5;
    } else if (this.state === 5) {
      this.curX.target = -0.76; this.curY.target = 0.48; this.curZ.target = 0.30; this.curRot.target = 0.35;
    } else if (this.state === 6) {
      this.curX.target = 0.72; this.curY.target = -0.14; this.curZ.target = 0.08; this.curRot.target = -0.55; cVis = 0.65;
    } else if (this.state === 10) {
      const sw = Math.sin(t * 2.9);
      this.curX.target = sw * 0.74; this.curY.target = 0.52; this.curZ.target = 0.42; this.curRot.target = -sw * 0.45;
    } else if (this.state === 11) {
      const a = t * 9.0;
      this.curX.target = Math.cos(a) * 0.72; this.curY.target = 0.34 + Math.sin(a * 2.0) * 0.26; this.curZ.target = Math.sin(a) * 0.46; this.curRot.target = a;
    } else if (this.cursorDodge.t > 0) {
      const d = this.cursorDodge.side;
      this.curX.target = d * 0.76; this.curY.target = 0.52 + 0.12 * Math.sin(this.cursorDodge.t * 14); this.curZ.target = 0.40;
      this.curRot.target = -d * 0.32 + Math.sin(this.cursorDodge.t * 12) * 0.45;
    } else if (this.microStory.active === 1) {
      const hp = Math.abs(Math.sin(this.microStory.t * 9.5));
      this.curX.target = 0.76; this.curY.target = 0.42 + 0.18 * hp; this.curZ.target = 0.36; this.curRot.target = -0.25 + 0.45 * Math.sin(this.microStory.t * 9.5);
    } else if (this.state === 8) {
      const w = Math.sin(this.stateTime * 11.0);
      this.curX.target = 0.70 + 0.10 * w; this.curY.target = 0.42 + 0.10 * Math.abs(w); this.curZ.target = 0.32; this.curRot.target = -0.35 + 0.35 * w;
    } else {
      const patrol = (!this.reducedMotion && this.powerStage === 0 && (t % 16.0) > 12.2);
      if (patrol) {
        const u = ((t % 16.0) - 12.2) / 3.8;
        const a = -0.5 + u * TAU;
        this.curX.target = Math.cos(a) * 0.78; this.curY.target = 0.12 + Math.sin(a) * 0.34;
        this.curZ.target = Math.sin(a) * 0.54; this.curRot.target = -0.22 + 0.25 * Math.cos(a);
      } else {
        const a = 0.58 + 0.26 * Math.sin(t * 0.95) * calmMul;
        this.curX.target = Math.cos(a) * 0.76; this.curY.target = Math.sin(a) * 0.56 + 0.08;
        this.curZ.target = 0.24 + 0.14 * Math.sin(t * 1.15) * calmMul;
        this.curRot.target = -0.22 + 0.10 * Math.cos(t * 0.95) * calmMul;
      }
    }

    this.yaw.step(dt); this.pitch.step(dt); this.roll.step(dt);
    this.eyeX.step(dt); this.eyeY.step(dt);
    this.sqX.step(dt); this.sqY.step(dt); this.hopY.step(dt);
    this.shakeX.step(dt);
    this.curX.step(dt); this.curY.step(dt); this.curZ.step(dt); this.curRot.step(dt);

    if (this.teach.active) {
      const th = this.teach;
      th.t += dt;
      const pCur = projectPoint3D(this.curX.val, this.curY.val, this.curZ.val, stageCx, stageCy, unitPx);
      const tapRot = -0.06, tapScale = 1.06;
      const tipFor = (sc, r) => {
        const k = sc * 0.85, c = Math.cos(r), s = Math.sin(r);
        return { x: (-14 * c - (-26) * s) * k, y: (-14 * s + (-26) * c) * k };
      };
      const tapTip = tipFor(tapScale, tapRot);
      const goalCx = th.tx - tapTip.x, goalCy = th.ty - tapTip.y;
      if (th.phase === 0) {
        th.sx = pCur.x; th.sy = pCur.y; th.bx = pCur.x; th.by = pCur.y;
        th.startRot = -this.curRot.val; th.rot = th.startRot; th.scale = pCur.scale;
        th.overlayAlpha = clamp(th.t / 0.050, 0, 1); th.sdfVis = 1.0;
        if (th.t >= 0.050) { th.phase = 1; th.t = 0; th.sdfVis = 0.0; th.overlayAlpha = 1.0; }
      } else if (th.phase === 1) {
        th.sdfVis = 0.0; th.overlayAlpha = 1.0;
        const u = clamp(th.t / 0.38, 0, 1);
        const eu = 1 - Math.pow(1 - u, 3);
        const dx = goalCx - th.sx, dy = goalCy - th.sy;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len, ny = dx / len;
        const liftSign = (th.tx < stageCx) ? -1 : 1;
        const c1x = th.sx - (dx / len) * 20 + nx * len * 0.22 * liftSign;
        const c1y = th.sy - (dy / len) * 20 + ny * len * 0.22 * liftSign - 24;
        const c2x = goalCx + nx * len * 0.10 * liftSign;
        const c2y = goalCy + ny * len * 0.10 * liftSign - 18;
        const omt = 1 - eu;
        th.bx = omt*omt*omt*th.sx + 3*omt*omt*eu*c1x + 3*omt*eu*eu*c2x + eu*eu*eu*goalCx;
        th.by = omt*omt*omt*th.sy + 3*omt*omt*eu*c1y + 3*omt*eu*eu*c2y + eu*eu*eu*goalCy;
        th.rot = lerp(th.startRot, tapRot, eu);
        th.scale = lerp(pCur.scale, tapScale, eu);
        if (u >= 1) {
          th.phase = 2; th.t = 0; th.rippleT = 0; th.rx = th.tx; th.ry = th.ty;
          pipAudio.playTeachClick();
          if (th.targetEl) { th.targetEl.classList.add('is-pressed'); th.pressed = true; }
        }
      } else if (th.phase === 2) {
        th.sdfVis = 0.0; th.overlayAlpha = 1.0;
        const tapDip = Math.sin(clamp(th.t / 0.16, 0, 1) * Math.PI);
        th.scale = tapScale - tapDip * 0.13; th.rot = tapRot - tapDip * 0.08;
        const liveTip = tipFor(th.scale, th.rot);
        th.bx = th.tx - liveTip.x - tapDip * 1.5; th.by = th.ty - liveTip.y + tapDip * 2.5;
        if (th.pressed && th.t >= 0.32 && th.targetEl) { th.targetEl.classList.remove('is-pressed'); th.pressed = false; }
        if (th.t >= 0.95) { th.phase = 3; th.t = 0; }
      } else if (th.phase === 3) {
        const u = clamp(th.t / 0.34, 0, 1);
        const eu = u * u * (3 - 2 * u);
        th.bx = lerp(goalCx, pCur.x, eu); th.by = lerp(goalCy, pCur.y, eu);
        th.rot = lerp(tapRot, -this.curRot.val, eu); th.scale = lerp(tapScale, pCur.scale, eu);
        if (u > 0.85) { th.sdfVis = 1.0; th.overlayAlpha = clamp((1 - u) / 0.15, 0, 1); }
        if (u >= 1) { th.active = false; th.sdfVis = 1.0; th.overlayAlpha = 0.0; this.setState(0); }
      }
      if (th.rippleT >= 0) { th.rippleT += dt / 0.58; if (th.rippleT >= 1) th.rippleT = -1; }
      cVis = th.sdfVis;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 260 * dt;
      if (sp.age >= sp.life) this.sparks.splice(i, 1);
    }

    for (let i = 0; i < 18; i++) this._eyeOut[i] = this.eyeCh[i].val;
    const fr = this._frame;
    fr.yaw = this.yaw.val; fr.pitch = this.pitch.val; fr.roll = this.roll.val;
    fr.hovX = hovX + this.shakeX.val; fr.hovY = hovY + this.hopY.val;
    fr.sqX = this.sqX.val; fr.sqY = this.sqY.val;
    fr.eyeX = this.eyeX.val; fr.eyeY = this.eyeY.val;
    fr.e = this._eyeOut;
    fr.curX = this.curX.val; fr.curY = this.curY.val; fr.curZ = this.curZ.val;
    fr.curRot = this.curRot.val; fr.curVis = cVis;
    fr.badgeGlow = (this.state === 5 || this.bonk.timer > 0 || (this.drag.active && this.drag.tension > 0.55) || (this.drag.rejectStage === 2 && (this.drag.rejectStyle === 0 || this.drag.rejectStyle === 3) && this.drag.rejectT < 1.05))
      ? (1.1 + 0.8 * Math.sin(t * 28))
      : (this.microStory.active === 2 ? (1.2 + 0.85 * Math.sin(this.microStory.t * 8))
        : (this.sleepYawnT > 0 ? (0.45 + 0.55 * Math.sin(this.sleepYawnT * 6))
          : (this.state === 4 ? (0.8 + 0.4 * Math.sin(t * 5)) : 1.0)));
    fr.statusPulse = this.talk.active ? (0.7 + 1.45 * this.talk.amp) : (0.7 + 0.5 * Math.sin(t * 3.5));
    fr.timeSec = t % 3600;
    fr.telemetryMode = this.telemetryMode;
    fr.fxMode = fxMode; fr.fxAmt = fxAmt;
    fr.dragOffX = this.drag.offX.val; fr.dragOffY = this.drag.offY.val; fr.dragTension = this.drag.tension;
    fr.alertCrimson = (this.bonk.timer > 0 || this.roleOverride === 12);
    return fr;
  }
}

// ============================================================================
// 4. POSE-QUANTIZED FRAME HASH (1:1 PORT OF FlxPip3D.h HashPip3DPose!)
// ============================================================================
function hashPip3DPose(f, skin, isDark, pxSize) {
  let h = 2166136261 >>> 0;
  const mixI = v => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
  const mixQ = (v, inv) => mixI(Math.round(v * inv));
  mixI(pxSize);
  mixI(isDark ? 1 : 0);
  mixI(f.telemetryMode > 0.5 ? 1 : 0);
  mixI(Math.round(f.fxMode || 0));
  mixQ(f.fxAmt || 0, 40);
  mixQ(f.yaw, 90);
  mixQ(f.pitch, 90);
  mixQ(f.roll, 90);
  mixQ(f.hovX, 90);
  mixQ(f.hovY, 90);
  mixQ(f.sqX, 90);
  mixQ(f.sqY, 90);
  mixQ(f.eyeX, 140);
  mixQ(f.eyeY, 140);
  const e = f.e;
  for (let i = 0; i < 18; i++) mixQ(e[i], 48);
  mixQ(f.curX, 40); mixQ(f.curY, 40); mixQ(f.curZ, 40); mixQ(f.curRot, 40); mixQ(f.curVis, 24);
  mixQ(f.badgeGlow, 14);
  mixQ(f.statusPulse, 5);
  mixQ(skin.shell[0], 60); mixQ(skin.shell[1], 60); mixQ(skin.shell[2], 60);
  mixQ(skin.led[0], 60);   mixQ(skin.led[1], 60);   mixQ(skin.led[2], 60);
  mixQ(skin.badgeDark, 10);
  mixI(f.alertCrimson ? 1 : 0);
  if (f.capEnabled) {
    mixI(1);
    mixQ(f.capHop || 0, 220);
    mixQ(f.tasselAng || 0, 120);
  }
  if ((f.fxMode || 0) > 0.5 || f.telemetryMode > 0.5) {
    mixQ(f.timeSec, 30);
  } else if (f.curVis > 0.05) {
    mixQ(f.timeSec, 3);
  }
  return h;
}

// ============================================================================
// 5. WEBGL2 SDF SHADER v3.0 (34-step + mapBodyOnly AO/Shadow -> ~35% faster GPU!)
// ============================================================================
const VERT_SRC = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
void main() { gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;

const FRAG_SRC = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec4 uViewport;
uniform vec4 uRenderCfg;
uniform vec4 uBodyPose;
uniform vec4 uBodyMotion;
uniform vec4 uEyeL;
uniform vec4 uEyeR;
uniform vec4 uEyeMorphL;
uniform vec4 uEyeMorphR;
uniform vec4 uEyeStyle;
uniform vec4 uEyeEmit;
uniform vec4 uCursor0;
uniform vec4 uCursor1;
uniform vec4 uCap;
uniform vec4 uColCollar;
uniform vec4 uColShell;
uniform vec4 uColShellDeep;
uniform vec4 uColVisor;
uniform vec4 uColLed;
uniform vec4 uColRimWarm;
uniform vec4 uColRimCool;
uniform vec4 uColCursor;

const float CAM_D = 3.515625;
const mat2 kRotKey  = mat2(0.9838437, -0.1790296, 0.1790296, 0.9838437);
const mat2 kRotPort = mat2(0.9713380,  0.2377026,-0.2377026, 0.9713380);
const mat2 kCapTilt = mat2(0.9286646, -0.3709205, 0.3709205, 0.9286646);
const mat2 kRot45   = mat2(0.7071068,  0.7071068,-0.7071068, 0.7071068);
const vec3 kTetra[4] = vec3[4](
  vec3( 0.57735, -0.57735, -0.57735),
  vec3(-0.57735, -0.57735,  0.57735),
  vec3(-0.57735,  0.57735, -0.57735),
  vec3( 0.57735,  0.57735,  0.57735)
);

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

struct FrameData {
  mat3 invR;
  vec3 bodyOff;
  vec3 invS;
  float minS;
  mat2 curRotXY;
  mat2 curRotXZ;
  float curSc;
};

mat3 buildInvRot(float yaw, float pitch, float roll) {
  float cy = cos(yaw), sy = sin(yaw);
  float cp = cos(pitch), sp = sin(pitch);
  float cr = cos(roll), sr = sin(roll);
  return mat3(
    vec3(cr*cy + sr*sp*sy, -sr*cp, cr*sy - sr*sp*cy),
    vec3(sr*cy - cr*sp*sy,  cr*cp, sr*sy + cr*sp*cy),
    vec3(-cp*sy,           -sp,    cp*cy)
  );
}

float sdStadium2D(vec2 p, float Lh, float R) {
  vec2 q = vec2(max(abs(p.x) - Lh, 0.0), p.y);
  return length(q) - R;
}
float sdRoundBox2D(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float sdRoundBox3D(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float opExtrusion(vec3 p, float d2d, float h) {
  vec2 w = vec2(d2d, abs(p.z) - h);
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
}
float opSmoothSub(float dSub, float dBase, float k) {
  float h = clamp(0.5 - 0.5 * (dBase + dSub) / k, 0.0, 1.0);
  return mix(dBase, -dSub, h) + k * h * (1.0 - h);
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float sdTaperedTassel(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return (length(pa - ba * h) - mix(r1, r2, h)) * 0.94;
}
vec3 toCapLocal(vec3 q) {
  vec3 qc = q - vec3(0.0, 0.410 + uCap.y, -0.018);
  qc.yz = kCapTilt * qc.yz;
  return qc;
}
float sdCapShell(vec3 qc) {
  vec3 qCr = qc - vec3(0.0, 0.056, 0.0);
  float dCrown = opExtrusion(qCr.xzy, sdStadium2D(qCr.xz, 0.088, 0.150), 0.088) - 0.016;
  vec3 qBd = qc - vec3(0.0, 0.160, 0.0);
  qBd.xz = kRot45 * qBd.xz;
  float dBoard = sdRoundBox3D(qBd, vec3(0.312, 0.014, 0.312), 0.011);
  return min(dCrown, dBoard);
}
float sdCapTassel(vec3 qc) {
  vec3 qBtn = qc - vec3(0.0, 0.188, 0.0);
  float dBtn = opExtrusion(qBtn.xzy, length(qBtn.xz) - 0.028, 0.005) - 0.008;
  vec3 rimA = vec3(0.318, 0.172, 0.148);
  float dTopCord = sdCapsule(qc, vec3(0.0, 0.190, 0.0), rimA, 0.011);
  vec3 tDir = normalize(vec3(0.05 - sin(uCap.z), -cos(uCap.z) * 0.92, 0.52));
  vec3 knotP = rimA + tDir * 0.142;
  vec3 tipP = knotP + tDir * 0.102;
  float dHang = sdCapsule(qc, rimA, knotP, 0.0105);
  float dKnot = length(qc - knotP) - 0.022;
  float dPlume = sdTaperedTassel(qc, knotP + tDir * 0.012, tipP, 0.014, 0.038);
  return min(min(dBtn, dTopCord), min(dHang, min(dKnot, dPlume)));
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sdBolt2D(vec2 p) {
  const vec2 v[6] = vec2[6](
    vec2( 0.014,  0.062), vec2(-0.044, -0.006), vec2(-0.004, -0.006),
    vec2(-0.018, -0.066), vec2( 0.044,  0.008), vec2( 0.004,  0.008)
  );
  float d = dot(p - v[0], p - v[0]);
  float s = 1.0;
  for (int i = 0, j = 5; i < 6; j = i, i++) {
    vec2 e = v[j] - v[i], w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 cond = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(cond) || all(not(cond))) s = -s;
  }
  return s * sqrt(d);
}

float sdCursor2D(vec2 p) {
  const vec2 v[7] = vec2[7](
    vec2(-0.056,  0.118), vec2(-0.056, -0.092), vec2(-0.010, -0.046),
    vec2( 0.026, -0.118), vec2( 0.056, -0.104), vec2( 0.020, -0.032),
    vec2( 0.088, -0.024)
  );
  float d = dot(p - v[0], p - v[0]);
  float s = 1.0;
  for (int i = 0, j = 6; i < 7; j = i, i++) {
    vec2 e = v[j] - v[i], w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 cond = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(cond) || all(not(cond))) s = -s;
  }
  return s * sqrt(d);
}

float sdLedEye(vec2 p, vec2 sc, vec4 morph, float chev, float slant, float mirrorSign) {
  vec2 q = p;
  float gradScale = 1.0;
  if (abs(chev) > 0.01) q.x += mirrorSign * chev * abs(q.y) * 0.56;
  if (abs(morph.w) > 0.01) {
    float invW = 1.0 / max(0.058 * sc.x, 0.01);
    float xn = q.x * invW;
    q.y += morph.w * 0.056 * (xn * xn - 0.34);
    float dyDx = morph.w * 0.112 * xn * invW;
    gradScale = 1.0 / sqrt(1.0 + dyDx * dyDx);
  }
  vec2 halfB = vec2(0.052 * sc.x, 0.102 * sc.y);
  float r = min(halfB.x, halfB.y) * clamp(morph.x * 2.0, 0.16, 1.0);
  float d = sdRoundBox2D(q, halfB, r) * gradScale;
  if (morph.y > 0.005) {
    float cutY = halfB.y * (1.0 - 1.85 * morph.y);
    d = max(d, dot(vec2(-mirrorSign * sin(slant), cos(slant)), q - vec2(0.0, cutY)));
  }
  if (morph.z > 0.005) d = max(d, (-q.y - halfB.y * (1.0 - 1.85 * morph.z)));
  return d;
}

struct MapRes { float d; float mat; float rim; float dSt; vec3 q; };

float mapBodyOnly(vec3 pWorld, FrameData fd) {
  vec3 q = (fd.invR * (pWorld - fd.bodyOff)) * fd.invS;
  float dStBody = sdStadium2D(q.xy, 0.295, 0.325);
  float domeZ = 0.140 - 0.028 * dot(q.xy, q.xy);
  float dBody = opExtrusion(q, dStBody, max(0.06, domeZ)) - 0.082;
  float dStVis = sdStadium2D(q.xy - vec2(0.056, 0.0), 0.175, 0.188);
  float dCav = opExtrusion(q - vec3(0.056, 0.0, 0.265), dStVis, 0.088) - 0.032;
  float dCarved = opSmoothSub(dCav, dBody, 0.026);
  vec2 visD = (q.xy - vec2(0.056, 0.0)) * 2.2;
  float glassZ = 0.162 + 0.016 * (1.0 - clamp(dot(visD, visD), 0.0, 1.0));
  float dGlass = opExtrusion(q - vec3(0.056, 0.0, glassZ - 0.035), sdStadium2D(q.xy - vec2(0.056, 0.0), 0.170, 0.180), 0.035) - 0.012;
  vec3 qKey = q - vec3(-0.505, 0.0, 0.185);
  qKey.xz = kRotKey * qKey.xz;
  float dKey = sdRoundBox3D(qKey, vec3(0.066, 0.072, 0.026), 0.026);
  float dRes = min(dCarved, min(dGlass, dKey));
  if (uCap.x > 0.5) {
    vec3 qc = toCapLocal(q);
    if (length(qc - vec3(0.0, 0.10, 0.0)) < 0.54) {
      dRes = min(dRes, sdCapShell(qc));
    }
  }
  return dRes * fd.minS;
}

MapRes mapPip(vec3 pWorld, FrameData fd) {
  MapRes res;
  res.d = 1e5; res.mat = 0.0; res.rim = 1.0; res.dSt = -1.0; res.q = pWorld;
  vec3 q = (fd.invR * (pWorld - fd.bodyOff)) * fd.invS;
  res.q = q;
  float dStBody = sdStadium2D(q.xy, 0.295, 0.325);
  res.dSt = dStBody;
  float domeZ = 0.140 - 0.028 * dot(q.xy, q.xy);
  float dBody = opExtrusion(q, dStBody, max(0.06, domeZ)) - 0.082;
  float dStVis = sdStadium2D(q.xy - vec2(0.056, 0.0), 0.175, 0.188);
  float dCav = opExtrusion(q - vec3(0.056, 0.0, 0.265), dStVis, 0.088) - 0.032;
  float dCarved = opSmoothSub(dCav, dBody, 0.026);
  vec2 visD = (q.xy - vec2(0.056, 0.0)) * 2.2;
  float glassZ = 0.162 + 0.016 * (1.0 - clamp(dot(visD, visD), 0.0, 1.0));
  float dGlass = opExtrusion(q - vec3(0.056, 0.0, glassZ - 0.035), sdStadium2D(q.xy - vec2(0.056, 0.0), 0.170, 0.180), 0.035) - 0.012;
  vec3 qKey = q - vec3(-0.505, 0.0, 0.185);
  qKey.xz = kRotKey * qKey.xz;
  float dKey = sdRoundBox3D(qKey, vec3(0.066, 0.072, 0.026), 0.026);
  vec3 qPort = q - vec3(0.575, 0.0, 0.175);
  qPort.xz = kRotPort * qPort.xz;
  dCarved = opSmoothSub(sdRoundBox3D(qPort, vec3(0.010, 0.048, 0.040), 0.008), dCarved, 0.006);

  res.d = dCarved * fd.minS; res.mat = 1.0; res.rim = abs(dCav);
  float dGlassS = dGlass * fd.minS;
  float dKeyS   = dKey * fd.minS;
  if (dGlassS < res.d) { res.d = dGlassS; res.mat = 3.0; }
  if (dKeyS < res.d)   { res.d = dKeyS;   res.mat = 4.0; }

  if (uCap.x > 0.5) {
    vec3 qc = toCapLocal(q);
    float capBound = (length(qc - vec3(0.08, 0.09, 0.05)) - 0.60) * fd.minS;
    if (capBound < res.d) {
      float dCapS = sdCapShell(qc) * fd.minS;
      float dTasS = sdCapTassel(qc) * fd.minS;
      if (dCapS < res.d) { res.d = dCapS; res.mat = 6.0; }
      if (dTasS < res.d) { res.d = dTasS; res.mat = 7.0; }
    }
  }

  if (uCursor0.w > 0.01) {
    vec3 dp = pWorld - uCursor0.xyz;
    float cBound = length(dp) - 0.165 * fd.curSc;
    if (cBound < res.d) {
      vec3 pc = dp / fd.curSc;
      pc.xy = fd.curRotXY * pc.xy;
      pc.xz = fd.curRotXZ * pc.xz;
      float dCur = (opExtrusion(pc, sdCursor2D(pc.xy), 0.013) - 0.007) * fd.curSc;
      if (dCur < res.d) { res.d = dCur; res.mat = 5.0; }
    }
  }
  return res;
}

int zeroGuard() { return int(uViewport.x < 0.0); }

vec3 calcNormal(vec3 p, FrameData fd) {
  vec3 n = vec3(0.0);
  for (int i = zeroGuard(); i < 4; i++) {
    vec3 e = kTetra[i];
    n += e * mapPip(p + 0.0018 * e, fd).d;
  }
  return normalize(n);
}

float calcAO(vec3 pos, vec3 nor, FrameData fd) {
  float occ = 0.0, sca = 1.0;
  for (int i = zeroGuard(); i < 4; i++) {
    float h = 0.020 + 0.032 * float(i);
    float d = mapBodyOnly(pos + h * nor, fd);
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.2 * occ, 0.25, 1.0);
}

float calcShadow(vec3 ro, vec3 rd, FrameData fd) {
  float res = 1.0, t = 0.03;
  for (int i = zeroGuard(); i < 10; i++) {
    float h = mapBodyOnly(ro + rd * t, fd);
    if (h < 0.001) return 0.15;
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.020, 0.22);
    if (t > 1.6) break;
  }
  return clamp(res, 0.15, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055;
  return mix(hi, lo, lessThanEqual(c, vec3(0.0031308)));
}

vec4 shadeRay(vec2 pUV, FrameData fd, float dark01) {
  vec3 ro = vec3(0.0, 0.0, CAM_D);
  vec3 rd = normalize(vec3(pUV.x, pUV.y, -CAM_D));

  float hoverLift = clamp(uBodyPose.w * 2.5, -0.2, 0.35);
  vec2 shP = (pUV - vec2(uBodyMotion.x * 0.85, -0.58)) / vec2(0.52 - hoverLift * 0.12, 0.068);
  float floorShadow = exp(-dot(shP, shP) * 2.4) * (1.0 - hoverLift * 0.4) * (1.0 - uRenderCfg.y);

  vec3 bCenter = fd.bodyOff + vec3(0.0, uCap.x > 0.5 ? 0.12 : 0.0, 0.0);
  float bRad = uCap.x > 0.5 ? 1.04 : 0.88;
  vec3 ocB = ro - bCenter;
  float bB = dot(ocB, rd);
  float discB = bB * bB - (dot(ocB, ocB) - bRad * bRad);
  float tStart = 1e5, tEnd = -1e5;
  if (discB >= 0.0) {
    float sB = sqrt(discB);
    tStart = min(tStart, max(0.0, -bB - sB));
    tEnd   = max(tEnd,   -bB + sB);
  }
  if (uCursor0.w > 0.01) {
    vec3 ocC = ro - uCursor0.xyz;
    float bC = dot(ocC, rd);
    float rC = 0.22 * fd.curSc;
    float discC = bC * bC - (dot(ocC, ocC) - rC * rC);
    if (discC >= 0.0) {
      float sC = sqrt(discC);
      tStart = min(tStart, max(0.0, -bC - sC));
      tEnd   = max(tEnd,   -bC + sC);
    }
  }

  float t = 0.0, hitMat = 0.0;
  MapRes m;
  m.d = 1e5; m.mat = 0.0; m.rim = 1.0; m.dSt = -1.0; m.q = vec3(0.0);
  float pxRad = (2.0 / min(uViewport.x, uViewport.y)) / CAM_D;
  float bestT = 0.0, minEdgeRatio = 1e5;
  MapRes bestM = m;

  if (tStart < tEnd) {
    t = tStart;
    for (int i = zeroGuard(); i < 34; i++) {
      m = mapPip(ro + rd * t, fd);
      float pxW = max(t * pxRad, 0.0012);
      float er = m.d / pxW;
      if (er < minEdgeRatio) { minEdgeRatio = er; bestT = t; bestM = m; }
      if (m.d < 0.22 * pxW) { hitMat = m.mat; break; }
      t += m.d;
      if (t > tEnd) break;
    }
  }

  vec3 surfSrgb = vec3(0.0);
  float cov = 0.0;
  if (hitMat > 0.5) {
    cov = 1.0;
  } else if (minEdgeRatio < 0.85) {
    hitMat = bestM.mat; m = bestM; t = bestT;
    cov = smoothstep(0.85, 0.22, minEdgeRatio);
  }

  if (hitMat > 0.5 && cov > 0.002) {
    vec3 pos = ro + rd * t;
    vec3 N = calcNormal(pos, fd);
    vec3 V = -rd;
    float NoV = clamp(dot(N, V), 0.0, 1.0);
    vec3 L1 = normalize(vec3(-0.55, 0.78, 0.72));
    vec3 L2 = normalize(vec3( 0.75, 0.25, 0.55));
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float NoL1 = clamp(dot(N, L1), 0.0, 1.0);
    float NoL2 = clamp(dot(N, L2), 0.0, 1.0);
    float fres = pow(1.0 - NoV, uColLed.w);
    vec3 R = reflect(-V, N);
    float softbox = smoothstep(0.56, 0.90, R.y * 0.85 + R.z * 0.55 - R.x * 0.20);
    float envBounce = mix(0.14, 0.42, 0.5 + 0.5 * N.y);
    vec3 col = vec3(0.0);
    vec3 q = m.q;

    if (hitMat < 2.5) {
      float ao = calcAO(pos, N, fd);
      float sh = calcShadow(pos + N * 0.005, L1, fd);
      float skirtW  = smoothstep(-0.048, -0.062, q.z);
      float collarW = max(smoothstep(-0.028, -0.016, m.dSt), smoothstep(0.052, 0.038, q.z)) * (1.0 - skirtW);
      float shellW  = clamp(1.0 - skirtW - collarW, 0.0, 1.0);
      vec3 shellBase = mix(uColShellDeep.rgb, uColShell.rgb, smoothstep(-0.34, 0.28, q.y + 0.14 * q.z));
      vec3 baseA = uColCollar.rgb * collarW + shellBase * shellW + (uColShellDeep.rgb * 0.36) * skirtW;
      float metal = uColCollar.w * collarW + uColShell.w * shellW + 0.55 * skirtW;
      float rough = 0.22 * collarW + uColShellDeep.w * shellW + 0.36 * skirtW;
      float specPow = mix(110.0, 22.0, rough);
      float spec1 = pow(clamp(dot(N, H1), 0.0, 1.0), specPow) * mix(0.42, 0.85, collarW);
      float spec2 = pow(clamp(dot(N, H2), 0.0, 1.0), specPow * 0.6) * 0.16;
      vec3 diff = baseA * (1.0 - metal * 0.46) * (0.28 * envBounce + 0.88 * NoL1 * sh + 0.18 * NoL2);
      vec3 specCol = mix(vec3(1.0), baseA * 1.25 + 0.15, metal);
      vec3 spec = specCol * (spec1 * sh + spec2 + softbox * uColVisor.w * mix(0.10, 0.26, collarW));
      float leftMask = smoothstep(0.15, -0.55, N.x);
      float rightMask = smoothstep(-0.15, 0.55, N.x);
      vec3 rim = (uColRimWarm.rgb * leftMask + uColRimCool.rgb * rightMask) * fres * uColRimWarm.w * mix(0.72, 0.28, skirtW);
      float rimLip = exp(-m.rim * 34.0) * smoothstep(0.08, 0.19, q.z);
      float talkBoost = (uEyeEmit.z > 2.5 && uEyeEmit.z < 3.5) ? (1.0 + 0.85 * uEyeEmit.w) : 1.0;
      vec3 visorBleed = uColLed.rgb * rimLip * (0.22 + 0.26 * dark01) * talkBoost;
      float portLedD = length(q.xy - vec2(0.575, 0.0));
      float portLed = smoothstep(0.022, 0.008, portLedD) * smoothstep(0.04, 0.08, q.z);
      vec3 portEmit = uColLed.rgb * portLed * 1.15 * uCursor1.w;
      col = (diff + spec + rim) * ao + visorBleed + portEmit;
      float inkRim = smoothstep(0.28, 0.07, NoV);
      vec3 contourCol = mix(vec3(0.012, 0.020, 0.045), vec3(0.004, 0.006, 0.015), dark01);
      col = mix(col, contourCol, inkRim * mix(0.78, 0.44, dark01));
    } else if (hitMat < 3.5) {
      vec3 rdObj = normalize(fd.invR * rd);
      vec2 visP = (q - rdObj * 0.048).xy - vec2(0.056, 0.0);
      vec3 glassBase = mix(uColVisor.rgb * 1.45 + vec3(0.0012, 0.0024, 0.0055), uColVisor.rgb * 0.65, clamp(length(visP * 2.5), 0.0, 1.0));
      float fxMode = uEyeEmit.z, fxAmt = uEyeEmit.w;
      float visEdge = sdStadium2D(q.xy - vec2(0.056, 0.0), 0.170, 0.180);
      float ringPulse = (fxMode > 2.5 && fxMode < 3.5) ? (0.20 + 0.65 * fxAmt) : 0.20;
      float innerRing = smoothstep(-0.015, -0.001, visEdge) * ringPulse;
      vec2 fxVisP = visP;
      if (fxMode > 0.5 && fxMode < 1.5 && fxAmt > 0.01) {
        float sl = floor(visP.y * 38.0);
        float hsh = hash12(vec2(sl, mod(floor(uViewport.w * 16.0), 1024.0)));
        fxVisP.x += (hsh - 0.5) * 0.048 * step(0.62, hsh) * fxAmt;
      }
      vec3 ledEmit = vec3(0.0);
      if (uRenderCfg.z < 0.5) {
        vec2 pL = fxVisP - vec2(-0.125 + uEyeL.x, uEyeL.y);
        vec2 pR = fxVisP - vec2( 0.125 + uEyeR.x, uEyeR.y);
        float dL, dR;
        if (fxMode > 0.5 && fxMode < 1.5 && fxAmt > 0.05) {
          float spinA = uViewport.w * 5.8;
          vec2 rL = rot2( spinA) * pL, rR = rot2(-spinA) * pR;
          dL = min(sdRoundBox2D(rL, vec2(0.070, 0.017), 0.012), sdRoundBox2D(rL, vec2(0.017, 0.070), 0.012));
          dR = min(sdRoundBox2D(rR, vec2(0.070, 0.017), 0.012), sdRoundBox2D(rR, vec2(0.017, 0.070), 0.012));
        } else {
          dL = sdLedEye(pL, uEyeL.zw, uEyeMorphL, uEyeStyle.x, uEyeStyle.z,  1.0);
          dR = sdLedEye(pR, uEyeR.zw, uEyeMorphR, uEyeStyle.y, uEyeStyle.w, -1.0);
        }
        float aaW = 0.0055;
        float fillL = 1.0 - smoothstep(-aaW, aaW, dL), fillR = 1.0 - smoothstep(-aaW, aaW, dR);
        float coreL = 1.0 - smoothstep(-0.020, -0.004, dL), coreR = 1.0 - smoothstep(-0.020, -0.004, dR);
        float haloL = exp(-max(dL, 0.0) * 28.0) * 0.16, haloR = exp(-max(dR, 0.0) * 28.0) * 0.16;
        vec3 eyeCol = mix(uColLed.rgb, vec3(0.96, 0.36, 0.01), smoothstep(1.50, 1.62, uEyeEmit.x));
        if (fxMode > 0.5 && fxMode < 1.5 && fxAmt > 0.05) {
          eyeCol = mix(uColLed.rgb, vec3(0.98, 0.52, 0.04), (0.5 + 0.5 * sin(uViewport.w * 24.0 + visP.y * 30.0)) * 0.55 * fxAmt);
        }
        vec3 hiCore = mix(eyeCol, vec3(0.95, 1.0, 0.99), 0.58);
        ledEmit += (eyeCol * (fillL * 1.15 + haloL) + hiCore * coreL * 0.72) * uEyeEmit.x;
        ledEmit += (eyeCol * (fillR * 1.15 + haloR) + hiCore * coreR * 0.72) * uEyeEmit.y;
      } else {
        float tW = uViewport.w;
        float spBoost = (fxMode > 2.5 && fxMode < 3.5) ? (0.45 + 0.95 * fxAmt) : 1.0;
        for (int b = -2; b <= 2; b++) {
          float fb = float(b);
          float hBar = (0.042 + 0.055 * (1.0 - 0.32 * abs(fb))) * (0.62 + 0.38 * sin(tW * (5.2 + 4.5 * float(fxMode > 2.5)) + fb * 1.25)) * spBoost;
          float dBar = sdRoundBox2D(fxVisP - vec2(fb * 0.068 + uEyeL.x * 0.5, uEyeL.y * 0.5), vec2(0.018, clamp(hBar, 0.018, 0.115)), 0.017);
          float fillB = 1.0 - smoothstep(-0.0045, 0.0045, dBar);
          float haloB = exp(-max(dBar, 0.0) * 30.0) * 0.14;
          ledEmit += uColLed.rgb * (fillB * 1.20 + haloB) + vec3(0.88, 1.0, 0.98) * (1.0 - smoothstep(-0.011, -0.002, dBar)) * 0.55;
        }
      }
      if (fxMode > 1.5 && fxMode < 2.5 && fxAmt > 0.01) {
        float scanX = sin(uViewport.w * 2.9) * 0.255;
        float scanDir = cos(uViewport.w * 2.9);
        float scanBeam = exp(-abs(visP.x - scanX) * 56.0);
        float trD = (visP.x - scanX) * (scanDir >= 0.0 ? -1.0 : 1.0);
        float trail = exp(-max(trD, 0.0) * 14.0) * step(0.0, trD) * 0.42 * smoothstep(0.0, 0.35, abs(scanDir));
        float horizGuide = exp(-abs(visP.y) * 95.0) * 0.24;
        ledEmit += (uColLed.rgb * (scanBeam * 1.45 + trail + horizGuide) + vec3(0.92, 1.0, 0.99) * scanBeam * 0.72) * fxAmt;
      }
      float lat = 1.0 - uRenderCfg.w * (0.5 + 0.5 * sin(visP.x * 260.0) * sin(visP.y * 260.0));
      float sheenBand = smoothstep(0.015, -0.035, visP.x * 0.78 - visP.y * 0.62 + 0.11) * smoothstep(-0.22, -0.01, visP.y + 0.10);
      float glassSpec = pow(clamp(dot(N, H1), 0.0, 1.0), 180.0) * 0.35 + softbox * 0.014;
      col = glassBase + ledEmit * lat + uColLed.rgb * innerRing + vec3(0.85, 0.94, 1.0) * (sheenBand * 0.022 + glassSpec + fres * 0.030);
    } else if (hitMat < 4.5) {
      vec3 qKey = q - vec3(-0.505, 0.0, 0.185);
      qKey.xz = kRotKey * qKey.xz;
      float dBolt = sdBolt2D(qKey.xy * 0.92);
      float boltMask = (1.0 - smoothstep(-0.004, 0.004, dBolt)) * smoothstep(0.014, 0.022, qKey.z);
      vec3 keyBase = mix(vec3(0.92, 0.36, 0.01), vec3(0.025, 0.035, 0.068), uColRimCool.w);
      vec3 boltCol = mix(vec3(0.010, 0.015, 0.030), vec3(0.98, 0.55, 0.03), uColRimCool.w);
      float keySpec = pow(clamp(dot(N, H1), 0.0, 1.0), 64.0) * 0.35;
      col = mix(keyBase * (0.48 + 0.65 * NoL1) * uBodyMotion.w + vec3(1.0, 0.92, 0.75) * keySpec, boltCol, boltMask);
      col += vec3(0.98, 0.55, 0.04) * fres * 0.32 * uBodyMotion.w;
    } else if (hitMat < 5.5) {
      float cDim = mix(0.45, 1.0, clamp(uCursor0.w, 0.0, 1.0));
      vec3 cHi = mix(uColCursor.rgb, vec3(0.92, 1.0, 0.99), mix(0.20, 0.55, dark01));
      vec3 cBase = mix(uColCursor.rgb * 0.82, cHi, smoothstep(0.18, 0.72, N.y + 0.35 * N.z));
      float cSpec = pow(clamp(dot(N, H1), 0.0, 1.0), 80.0) * 0.32;
      col = (cBase * (0.68 + 0.45 * NoL1) + vec3(1.0) * cSpec + uColCursor.rgb * fres * 0.35) * cDim;
      float cInk = smoothstep(0.38, 0.12, NoV);
      col = mix(col, vec3(0.010, 0.020, 0.042), cInk * mix(0.88, 0.55, dark01));
    } else if (hitMat < 6.5) {
      // True 3D Raymarched Graduation Cap (Satin Academic Navy-Slate + Luminous Trim Band)
      float ao = calcAO(pos, N, fd);
      float sh = calcShadow(pos + N * 0.005, L1, fd);
      vec3 qc = toCapLocal(q);
      float isCrown = 1.0 - smoothstep(0.128, 0.142, qc.y);
      float trimBand = isCrown * (1.0 - smoothstep(0.010, 0.020, abs(qc.y - 0.062)));
      float topFace = smoothstep(0.165, 0.180, qc.y);
      vec3 capLo = mix(vec3(0.024, 0.036, 0.072), vec3(0.018, 0.027, 0.058), dark01);
      vec3 capHi = mix(vec3(0.088, 0.120, 0.205), vec3(0.074, 0.104, 0.180), dark01);
      vec3 capBase = mix(capLo, capHi, clamp(topFace * 0.65 + smoothstep(-0.35, 0.35, qc.z) * 0.35, 0.0, 1.0));
      float capSpec = pow(clamp(dot(N, H1), 0.0, 1.0), 44.0) * mix(0.30, 0.48, topFace);
      float capSpec2 = pow(clamp(dot(N, H2), 0.0, 1.0), 26.0) * 0.14;
      vec3 capDiff = capBase * (0.38 * envBounce + 0.94 * NoL1 * sh + 0.24 * NoL2);
      vec3 capRim = (uColRimCool.rgb * 0.85 + vec3(0.22, 0.34, 0.54)) * fres * mix(0.65, 0.98, topFace);
      vec3 capCol = (capDiff + vec3(0.88, 0.95, 1.0) * (capSpec * sh + capSpec2 + softbox * 0.16 * topFace) + capRim) * ao;
      vec3 trimEmit = mix(uColLed.rgb, uColCursor.rgb, 0.35) * (0.95 + 0.35 * NoL1);
      col = mix(capCol, trimEmit, trimBand * 0.94);
      float capInk = smoothstep(0.28, 0.07, NoV);
      col = mix(col, mix(vec3(0.010, 0.016, 0.034), uColRimCool.rgb * 0.22 + vec3(0.018, 0.028, 0.056), dark01), capInk * mix(0.75, 0.38, dark01));
    } else {
      // True 3D Cap Button, Cord & Swinging 3D Pendulum Tassel (Theme-synced luminous accent)
      vec3 qc = toCapLocal(q);
      float isButton = smoothstep(0.065, 0.022, length(qc.xz)) * smoothstep(0.168, 0.184, qc.y);
      float rib = 0.88 + 0.12 * sin(atan(qc.z - 0.18, qc.x - 0.30) * 14.0);
      vec3 tasCol = mix(uColLed.rgb, uColCursor.rgb, 0.55) * rib;
      vec3 btnCol = mix(vec3(0.055, 0.082, 0.148), uColCursor.rgb * 0.75, fres * 0.65);
      vec3 baseT = mix(tasCol, btnCol, isButton);
      float tSpec = pow(clamp(dot(N, H1), 0.0, 1.0), 72.0) * 0.46;
      col = baseT * (0.58 + 0.58 * NoL1 + 0.22 * NoL2) + vec3(0.95, 0.99, 1.0) * tSpec + uColCursor.rgb * fres * 0.38;
      float tInk = smoothstep(0.34, 0.09, NoV);
      col = mix(col, vec3(0.010, 0.018, 0.036), tInk * mix(0.72, 0.42, dark01));
    }

    float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float u = max(L - 0.85, 0.0);
    float Lt = (L <= 0.85) ? L : (0.85 + 0.15 * (u / (u + 0.15)));
    vec3 tm = col * (Lt / max(L, 1e-5));
    tm = clamp(mix(tm, vec3(Lt), clamp((L - 1.15) * 0.45, 0.0, 0.72)), 0.0, 1.0);
    surfSrgb = linearToSrgb(tm);
  }

  float edgeFade = smoothstep(0.95, 0.38, length(pUV));
  float auraDist = length(pUV - vec2(uBodyMotion.x * 0.6, uBodyPose.w * 0.6));
  float auraA = exp(-auraDist * auraDist * 3.0) * 0.14 * dark01 * edgeFade * (1.0 - uRenderCfg.y);
  vec3 auraRgb = mix(vec3(0.39, 0.40, 0.95), vec3(0.18, 0.83, 0.75), 0.35);
  vec3 shRgb = mix(vec3(0.110, 0.141, 0.243), vec3(0.016, 0.024, 0.055), dark01);
  float shA = floorShadow * mix(0.16, 0.52, dark01) * smoothstep(0.98, 0.68, length(pUV));
  float bgA = clamp(auraA + shA * (1.0 - auraA), 0.0, 1.0);
  vec3 bgPre = auraRgb * auraA + shRgb * shA * (1.0 - auraA);

  float outA = clamp(cov + bgA * (1.0 - cov), 0.0, 1.0) * clamp(uColCursor.w, 0.0, 1.0);
  vec3 outPre = (surfSrgb * cov + bgPre * (1.0 - cov)) * clamp(uColCursor.w, 0.0, 1.0);
  outPre = min(outPre, vec3(outA));
  return vec4(outPre, outA);
}

void main() {
  vec2 sp = vec2(gl_FragCoord.x, uViewport.y - gl_FragCoord.y);
  float invMin = 2.0 / min(uViewport.x, uViewport.y);
  vec2 center = 0.5 * uViewport.xy;
  float dark01 = clamp(uRenderCfg.x, 0.0, 1.0);

  FrameData fd;
  fd.invR = buildInvRot(uBodyPose.x, uBodyPose.y, uBodyPose.z);
  fd.bodyOff = vec3(uBodyMotion.x, uBodyPose.w, 0.0);
  float sx = uBodyMotion.y, sy = uBodyMotion.z;
  float sz = 1.0 / sqrt(max(0.5, sx * sy));
  fd.invS = vec3(1.0 / sx, 1.0 / sy, 1.0 / sz);
  fd.minS = min(sx, min(sy, sz));
  fd.curSc = max(0.3, uCursor1.x);
  fd.curRotXY = rot2(-uCursor1.y);
  fd.curRotXZ = rot2(0.22 * sin(uViewport.w * 1.4));

  vec2 pUV0 = vec2(sp.x - center.x, center.y - sp.y) * invMin;
  fragColor = shadeRay(pUV0, fd, dark01);
}`;

// ============================================================================
// 6. POSE-CACHED WEBGL2 RENDERER (Hover-Bob Hoist + Adaptive Density + Zero Leak)
// ============================================================================
class PipWebGL2Renderer {
  constructor(hostEl, { preserveBuffer = false } = {}) {
    this.host = hostEl;
    this.ok = false;
    this.gl = null;
    this.prog = null;
    this.vao = null;
    this.loc = {};
    this.cssW = 280;
    this.cssH = 280;
    this.maxDpr = 1.5;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this._lastHash = -1;
    this._lastW = 0;
    this._lastH = 0;
    this._hoistFrame = {};

    this.host.innerHTML = '';
    this.canvas = document.createElement('canvas');
    this.fallbackCanvas = document.createElement('canvas');
    this.fallbackCanvas.width = 384;
    this.fallbackCanvas.height = 384;
    this.fallbackCanvas.style.display = 'none';
    this.host.appendChild(this.canvas);
    this.host.appendChild(this.fallbackCanvas);

    this._onLost = e => { e.preventDefault(); this._lastHash = -1; this.showFallback(); };
    this._onRestored = () => { this._lastHash = -1; this.compileProgram(); };
    this.canvas.addEventListener('webglcontextlost', this._onLost);
    this.canvas.addEventListener('webglcontextrestored', this._onRestored);

    this.gl = this.canvas.getContext('webgl2', {
      alpha: true, premultipliedAlpha: true, antialias: false,
      preserveDrawingBuffer: preserveBuffer, powerPreference: 'low-power'
    });
    if (!this.gl) { this.showFallback(); return; }
    this.compileProgram();
  }
  setCssSize(w, h) { this.cssW = Math.max(64, w); this.cssH = Math.max(64, h); }
  invalidateCache() { this._lastHash = -1; }
  showFallback() { this.ok = false; this.canvas.style.display = 'none'; this.fallbackCanvas.style.display = 'block'; }
  showWebGL()    { this.canvas.style.display = 'block'; this.fallbackCanvas.style.display = 'none'; }

  compileProgram() {
    this.ok = false;
    const gl = this.gl;
    if (!gl || gl.isContextLost()) { this.showFallback(); return; }
    const vs = this.compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = this.compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      this.showFallback();
      return;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      this.showFallback();
      return;
    }
    if (this.prog) gl.deleteProgram(this.prog);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.prog = prog;
    this.vao = gl.createVertexArray();
    const names = [
      'uViewport','uRenderCfg','uBodyPose','uBodyMotion',
      'uEyeL','uEyeR','uEyeMorphL','uEyeMorphR','uEyeStyle','uEyeEmit',
      'uCursor0','uCursor1','uCap','uColCollar','uColShell','uColShellDeep',
      'uColVisor','uColLed','uColRimWarm','uColRimCool','uColCursor'
    ];
    this.loc = {};
    for (const n of names) this.loc[n] = gl.getUniformLocation(this.prog, n);
    gl.disable(gl.BLEND);
    this.ok = true;
    this._lastHash = -1;
    this.showWebGL();
  }
  compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  draw(f, skin, isDark, { densityScale = 1.0, hoistHover = true, noFloorShadow = false, force = false } = {}) {
    let bobPxX = 0, bobPxY = 0;
    let baked = f;
    if (hoistHover && Math.abs(f.hovX) < 0.10 && Math.abs(f.hovY) < 0.10) {
      const unitPx = this.cssW * 0.48;
      bobPxX = f.hovX * unitPx;
      bobPxY = -f.hovY * unitPx;
      baked = Object.assign(this._hoistFrame, f);
      baked.curX = f.curX - f.hovX;
      baked.curY = f.curY - f.hovY;
      baked.hovX = 0;
      baked.hovY = 0;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const dens = clamp(densityScale, 0.65, 1.0);
    const rawW = clamp(Math.round(this.cssW * dpr * dens), 64, 512);
    const rawH = clamp(Math.round(this.cssH * dpr * dens), 64, 512);
    const w = Math.max(64, ((rawW + 4) >> 3) << 3);
    const h = Math.max(64, ((rawH + 4) >> 3) << 3);
    const hash = hashPip3DPose(baked, skin, isDark, w) ^ (noFloorShadow ? 0x55AA : 0);

    if (!force && hash === this._lastHash && w === this._lastW && h === this._lastH) {
      this.cacheHits++;
      return { drawn: false, bobPxX, bobPxY };
    }
    this.cacheMisses++;

    if (!this.ok || !this.gl || this.gl.isContextLost()) {
      if (this.fallbackCanvas.style.display === 'none') this.showFallback();
      drawPipTier1_25D(this.fallbackCanvas, baked, skin, isDark, this.cssW, false);
      this._lastHash = hash; this._lastW = w; this._lastH = h;
      return { drawn: true, bobPxX, bobPxY };
    }

    this._renderFrame(w, h, dpr, baked, skin, isDark, noFloorShadow, 0.07);
    this._lastHash = hash; this._lastW = w; this._lastH = h;
    return { drawn: true, bobPxX, bobPxY };
  }

  _renderFrame(w, h, dpr, baked, skin, isDark, noFloorShadow, gridAmt) {
    const gl = this.gl, loc = this.loc, e = baked.e;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    const ledRgb = baked.alertCrimson ? [1.0, 0.06, 0.14] : skin.led;
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniform4f(loc.uViewport, w, h, dpr, baked.timeSec);
    gl.uniform4f(loc.uRenderCfg, isDark ? 1.0 : 0.0, noFloorShadow ? 1.0 : 0.0, baked.telemetryMode, gridAmt);
    gl.uniform4f(loc.uBodyPose, baked.yaw, baked.pitch, baked.roll, baked.hovY);
    gl.uniform4f(loc.uBodyMotion, baked.hovX, baked.sqX, baked.sqY, baked.badgeGlow);
    gl.uniform4f(loc.uEyeL, baked.eyeX, baked.eyeY, e[0], e[1]);
    gl.uniform4f(loc.uEyeR, baked.eyeX, baked.eyeY, e[2], e[3]);
    gl.uniform4f(loc.uEyeMorphL, e[4], e[6], e[7], e[10]);
    gl.uniform4f(loc.uEyeMorphR, e[5], e[8], e[9], e[11]);
    gl.uniform4f(loc.uEyeStyle, e[12], e[13], e[14], e[15]);
    gl.uniform4f(loc.uEyeEmit, e[16], e[17], baked.fxMode || 0.0, baked.fxAmt || 0.0);
    gl.uniform4f(loc.uCursor0, baked.curX, baked.curY, baked.curZ, baked.curVis);
    gl.uniform4f(loc.uCursor1, 1.0, baked.curRot, 0.0, baked.statusPulse);
    gl.uniform4f(loc.uCap, baked.capEnabled ? 1.0 : 0.0, baked.capHop || 0.0, baked.tasselAng || 0.0, 0.0);
    gl.uniform4f(loc.uColCollar, skin.collar[0], skin.collar[1], skin.collar[2], skin.collarMetal);
    gl.uniform4f(loc.uColShell, skin.shell[0], skin.shell[1], skin.shell[2], skin.shellMetal);
    gl.uniform4f(loc.uColShellDeep, skin.shellDeep[0], skin.shellDeep[1], skin.shellDeep[2], skin.shellRough);
    gl.uniform4f(loc.uColVisor, skin.visor[0], skin.visor[1], skin.visor[2], skin.clearcoat);
    gl.uniform4f(loc.uColLed, ledRgb[0], ledRgb[1], ledRgb[2], skin.rimPower);
    gl.uniform4f(loc.uColRimWarm, skin.rimWarm[0], skin.rimWarm[1], skin.rimWarm[2], skin.rimIntensity);
    gl.uniform4f(loc.uColRimCool, skin.rimCool[0], skin.rimCool[1], skin.rimCool[2], skin.badgeDark);
    gl.uniform4f(loc.uColCursor, skin.cursor[0], skin.cursor[1], skin.cursor[2], 1.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    if (this.gl && !this.gl.isContextLost()) {
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      if (this.prog) this.gl.deleteProgram(this.prog);
      const ext = this.gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    this.gl = null; this.prog = null; this.vao = null; this.ok = false;
  }
}

// ============================================================================
// 7. TIER-1: ZERO-SHADOWBLUR PARALLAX 2.5D CANVAS2D ENGINE (10x Faster in Chrome!)
// ============================================================================
function drawCursorVector2D(ctx, x, y, sc, rot, srgb, alpha = 1.0) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sc, sc);
  ctx.beginPath();
  ctx.moveTo(-14, -26); ctx.lineTo(-14, 21); ctx.lineTo(-2, 10);
  ctx.lineTo(7, 27); ctx.lineTo(14, 24); ctx.lineTo(5, 7); ctx.lineTo(22, 5);
  ctx.closePath();
  const cg = ctx.createLinearGradient(-12, -24, 18, 22);
  cg.addColorStop(0, srgb.cursorHi);
  cg.addColorStop(1, srgb.cursorLo);
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = '#0F172A';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawPipTier1_25D(canvas, f, skin, isDark, lodPx, forceLogo = false) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const s = skin.srgb;
  const isMicro = lodPx <= 20;
  const isCompact = lodPx <= 40 || forceLogo;

  const yawS = isCompact ? 0 : Math.sin(clamp(f.yaw, -0.75, 0.75));
  const pitS = isCompact ? 0 : Math.sin(clamp(f.pitch, -0.45, 0.45));
  const roll = isCompact ? 0 : -f.roll;
  const cx = W * 0.5 + (isCompact ? 0 : f.hovX * W * 0.45);
  const cy = H * 0.5 - (isCompact ? 0 : f.hovY * H * 0.45);
  const u = W / 512;

  const showCur = !isCompact && lodPx >= 56 && f.curVis > 0.02;
  const curPt = projectPoint3D(f.curX, f.curY, f.curZ, W * 0.5, H * 0.5, W * 0.48);
  if (showCur && f.curZ < 0) {
    drawCursorVector2D(ctx, curPt.x, curPt.y, curPt.scale * u * 1.05, -f.curRot, s, f.curVis * 0.72);
  }

  if (!isCompact) {
    ctx.beginPath();
    ctx.ellipse(W * 0.5 + f.hovX * W * 0.35, H * 0.80, W * 0.25, H * 0.036, 0, 0, TAU);
    ctx.fillStyle = isDark ? 'rgba(6, 10, 22, 0.52)' : 'rgba(28, 36, 62, 0.14)';
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.scale(isCompact ? 1 : f.sqX, isCompact ? 1 : f.sqY);

  const bw = (isMicro ? 450 : 344) * u;
  const bh = (isMicro ? 268 : 196) * u;
  const br = bh * 0.5;
  const extX = -yawS * 26 * u;
  const extY =  pitS * 20 * u;

  if (!isMicro) {
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5 + extX, -bh * 0.5 + extY + 8 * u, bw, bh, br);
    ctx.fillStyle = s.collarLo;
    ctx.fill();
  }

  ctx.beginPath();
  ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, br);
  const colG = ctx.createLinearGradient(-bw * 0.5 + yawS * 40 * u, -bh * 0.5, bw * 0.5, bh * 0.5);
  colG.addColorStop(0, s.collarHi);
  colG.addColorStop(1, s.collarLo);
  ctx.fillStyle = colG;
  ctx.fill();
  if (!isMicro) {
    ctx.lineWidth = Math.max(1.2, 3.2 * u);
    ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.75)' : '#1E293B';
    ctx.stroke();
  }

  const sw = bw * 0.92, sh = bh * 0.88;
  ctx.beginPath();
  ctx.roundRect(-sw * 0.5 + yawS * 6 * u, -sh * 0.5 - pitS * 5 * u, sw, sh, sh * 0.5);
  const shG = ctx.createLinearGradient(0, -sh * 0.5, 0, sh * 0.5);
  shG.addColorStop(0, s.shellHi);
  shG.addColorStop(0.55, s.shellMid);
  shG.addColorStop(1, s.shellLo);
  ctx.fillStyle = shG;
  ctx.fill();

  const vw = (isMicro ? 310 : 218) * u;
  const vh = (isMicro ? 178 : 118) * u;
  const vx = (isMicro ? 0 : 16 * u) + yawS * 18 * u;
  const vy = -pitS * 13 * u;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh, vh * 0.5);
  const vg = ctx.createRadialGradient(vx, vy - vh * 0.15, vh * 0.08, vx, vy, vw * 0.65);
  vg.addColorStop(0, s.visorHi);
  vg.addColorStop(1, s.visorLo);
  ctx.fillStyle = vg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.0, 3.0 * u);
  ctx.strokeStyle = s.ledRim;
  ctx.stroke();
  ctx.clip();

  const ex = vx + f.eyeX * 220 * u + yawS * 10 * u;
  const ey = vy - f.eyeY * 180 * u - pitS * 8 * u;
  const e = f.e;
  const eyeCol = f.alertCrimson ? '#FF4567' : (e[16] > 1.52 ? '#F59E0B' : s.ledMid);
  if (f.telemetryMode === 1 && !isMicro) {
    for (let b = -2; b <= 2; b++) {
      const hb = (18 + 20 * (1 - 0.35 * Math.abs(b))) * (0.7 + 0.3 * Math.sin(f.timeSec * 5.2 + b * 1.15)) * u;
      ctx.fillStyle = eyeCol;
      ctx.beginPath();
      ctx.roundRect(ex + b * 18 * u - 5 * u, ey - hb, 10 * u, hb * 2, 5 * u);
      ctx.fill();
    }
  } else {
    const sep = (isMicro ? 64 : 33) * u;
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? e[0] : e[2];
      const sy = side === 0 ? e[1] : e[3];
      const arch = side === 0 ? e[10] : e[11];
      const chev = side === 0 ? e[12] : e[13];
      const cxE = ex + (side === 0 ? -sep : sep);
      const ew = (isMicro ? 46 : 26) * sx * u;
      const eh = (isMicro ? 88 : 52) * sy * u;
      ctx.save();
      ctx.translate(cxE, ey);
      if (!isMicro && lodPx > 36) {
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = eyeCol;
        ctx.beginPath();
        ctx.ellipse(0, 0, ew * 0.85, Math.max(ew * 0.45, eh * 0.72), 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }
      if (f.fxMode === 1 && !isMicro) {
        ctx.rotate((side === 0 ? 1 : -1) * f.timeSec * 5.8);
        ctx.strokeStyle = eyeCol; ctx.lineWidth = Math.max(2, 9 * u); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-ew * 0.42, 0); ctx.lineTo(ew * 0.42, 0);
        ctx.moveTo(0, -ew * 0.42); ctx.lineTo(0, ew * 0.42);
        ctx.stroke();
      } else if (arch > 0.55 && !isMicro) {
        ctx.beginPath();
        ctx.arc(0, eh * 0.25, ew * 0.62, Math.PI * 1.12, Math.PI * 1.88);
        ctx.lineWidth = Math.max(2, 11 * u); ctx.lineCap = 'round'; ctx.strokeStyle = eyeCol;
        ctx.stroke();
      } else if (chev > 0.5 && !isMicro) {
        const dir = side === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(-dir * ew * 0.45, -eh * 0.42);
        ctx.lineTo( dir * ew * 0.45, 0);
        ctx.lineTo(-dir * ew * 0.45,  eh * 0.42);
        ctx.lineWidth = Math.max(2, 10 * u); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = eyeCol;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(-ew * 0.5, -eh * 0.5, ew, Math.max(3 * u, eh), Math.min(ew, eh) * 0.5);
        ctx.fillStyle = eyeCol; ctx.fill();
        if (!isMicro) {
          ctx.fillStyle = s.ledCore;
          ctx.beginPath();
          ctx.roundRect(-ew * 0.24, -eh * 0.34, ew * 0.48, Math.max(2 * u, eh * 0.68), ew * 0.24);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    if (f.fxMode === 2 && !isMicro) {
      const sxScan = vx + Math.sin(f.timeSec * 2.9) * vw * 0.42;
      ctx.strokeStyle = s.ledMid; ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(3, 10 * u);
      ctx.beginPath(); ctx.moveTo(sxScan, vy - vh * 0.48); ctx.lineTo(sxScan, vy + vh * 0.48); ctx.stroke();
      ctx.globalAlpha = 1.0; ctx.lineWidth = Math.max(1.5, 3.5 * u);
      ctx.beginPath(); ctx.moveTo(sxScan, vy - vh * 0.48); ctx.lineTo(sxScan, vy + vh * 0.48); ctx.stroke();
    } else if (f.fxMode === 3 && !isMicro && f.fxAmt > 0.02) {
      ctx.beginPath();
      ctx.roundRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh, vh * 0.5);
      ctx.lineWidth = Math.max(2, (4 + 4 * f.fxAmt) * u);
      ctx.strokeStyle = s.ledMid; ctx.globalAlpha = 0.25 + 0.65 * f.fxAmt;
      ctx.stroke(); ctx.globalAlpha = 1.0;
    }
  }
  ctx.restore();

  if (lodPx >= 28 && yawS < 0.65) {
    const kx = -132 * u + yawS * 14 * u;
    const kScaleX = clamp(1.0 - Math.max(0, yawS) * 0.65, 0.2, 1.0);
    ctx.save();
    ctx.translate(kx, -pitS * 8 * u);
    ctx.scale(kScaleX, 1);
    ctx.beginPath();
    ctx.roundRect(-18 * u, -20 * u, 36 * u, 40 * u, 10 * u);
    const bg = ctx.createLinearGradient(0, -18 * u, 0, 18 * u);
    bg.addColorStop(0, s.badgeHi); bg.addColorStop(1, s.badgeLo);
    ctx.fillStyle = bg; ctx.fill();
    if (lodPx >= 44) {
      ctx.beginPath();
      ctx.moveTo(3*u, -11*u); ctx.lineTo(-8*u, 1*u); ctx.lineTo(0, 1*u);
      ctx.lineTo(-3*u, 12*u); ctx.lineTo(8*u, -1*u); ctx.lineTo(0, -1*u);
      ctx.closePath();
      ctx.fillStyle = skin.badgeDark > 0.5 ? '#F59E0B' : '#0B0D14';
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  if (showCur && f.curZ >= 0) {
    drawCursorVector2D(ctx, curPt.x, curPt.y, curPt.scale * u * 1.05, -f.curRot, s, f.curVis);
  }
}

// ============================================================================
// 8. PIP PLAYGROUND PHYSICS (JS PORT OF PipPlayground.h — Free-Hover + Throw!)
// ============================================================================
class PipPlaygroundController {
  constructor() {
    this.mode = 'free-hover';
    this.motionState = 'none';
    this.bounds = { left: 16, top: 16, right: 620, bottom: 390 };
    this.pipRadius = 56;
    this.homeX = 320; this.homeY = 200;
    this.posX = 320; this.posY = 200;
    this.vx = 0; this.vy = 0;
    this.hoverTargetX = 320; this.hoverTargetY = 200;
    this.carrySmoothVx = 0; this.carrySmoothVy = 0;
    this.spinDeg = 0; this.spinVel = 0;
    this.flightTime = 0; this.bounceCombo = 0;
    this.dizzyTimer = 0; this.thrusterGlow = 0;
    this.dragging = false; this.dragStartX = 0; this.dragStartY = 0;
    this.grabOffX = 0; this.grabOffY = 0;
    this.lastPtrX = 0; this.lastPtrY = 0; this.lastPtrMs = 0;
    this.obstacles = [];
    this.trail = []; this.sparks = []; this.rings = []; this.popups = [];
    this.vfxTime = 0; this.trailAcc = 0;
  }

  setLayout(bounds, homeX, homeY, radius = 56) {
    this.bounds = bounds; this.homeX = homeX; this.homeY = homeY; this.pipRadius = radius;
    if (this.motionState === 'none') {
      this.posX = homeX; this.posY = homeY;
      this.hoverTargetX = homeX; this.hoverTargetY = homeY;
    } else {
      const minX = bounds.left + radius, maxX = Math.max(minX, bounds.right - radius);
      const minY = bounds.top + radius, maxY = Math.max(minY, bounds.bottom - radius);
      this.posX = clamp(this.posX, minX, maxX); this.posY = clamp(this.posY, minY, maxY);
      this.hoverTargetX = clamp(this.hoverTargetX, minX, maxX); this.hoverTargetY = clamp(this.hoverTargetY, minY, maxY);
    }
  }

  resetHome() {
    this.dragging = false; this.motionState = 'none';
    this.posX = this.homeX; this.posY = this.homeY;
    this.hoverTargetX = this.homeX; this.hoverTargetY = this.homeY;
    this.vx = this.vy = this.spinDeg = this.spinVel = 0;
    this.bounceCombo = 0; this.dizzyTimer = 0; this.thrusterGlow = 0;
    this.trail.length = 0;
  }

  spawnRing(x, y, r0, r1, life, col) {
    if (this.rings.length >= 16) this.rings.shift();
    this.rings.push({ x, y, r0, r1, age: 0, life, col });
  }
  spawnSpark(x, y, vx, vy, life, sz, col, grav = true) {
    if (this.sparks.length >= 72) this.sparks.shift();
    this.sparks.push({ x, y, vx, vy, age: 0, life, sz, col, grav });
  }
  spawnPopup(x, y, text, col = '#FBBF24') {
    if (this.popups.length >= 8) this.popups.shift();
    this.popups.push({ x, y, vy: -46, age: 0, life: 0.92, text, col });
  }

  _overlapCost(cx, cy, rad) {
    const padR = rad + 6;
    let cost = 0;
    for (const ob of this.obstacles) {
      const nx = clamp(cx, ob.left, ob.right), ny = clamp(cy, ob.top, ob.bottom);
      const dSq = (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny);
      if (dSq < padR * padR) {
        const pen = padR - Math.sqrt(dSq);
        const inside = (cx >= ob.left && cx <= ob.right && cy >= ob.top && cy <= ob.bottom);
        cost += pen * (inside ? 2.4 : 1.0);
      }
    }
    return cost;
  }

  findBestHoverPerchNear(prefX, prefY, liftOffFloor) {
    const b = this.bounds, r = this.pipRadius;
    const minX = b.left + r + 6, maxX = Math.max(minX, b.right - r - 6);
    const minY = b.top + r + 6, maxY = Math.max(minY, b.bottom - r - 6);
    let seedX = clamp(prefX, minX, maxX), seedY = clamp(prefY, minY, maxY);
    if (liftOffFloor && seedY > maxY - 26) seedY = Math.max(minY, maxY - 34);
    const seedOv = this._overlapCost(seedX, seedY, r * 0.88);
    if (seedOv <= 0.5) return { x: seedX, y: seedY, relocated: Math.hypot(seedX - prefX, seedY - prefY) > 10 };
    let bestX = seedX, bestY = seedY, bestScore = seedOv * 16;
    const rings = [34, 68, 102, 142, 188, 240];
    for (const rad of rings) {
      for (let ai = 0; ai < 16; ai++) {
        const ang = (ai / 16) * TAU;
        const cx = clamp(seedX + Math.cos(ang) * rad, minX, maxX);
        const cy = clamp(seedY + Math.sin(ang) * rad, minY, maxY);
        const ov = this._overlapCost(cx, cy, r * 0.88);
        const sc = Math.hypot(cx - seedX, cy - seedY) + ov * 16;
        if (sc < bestScore) { bestScore = sc; bestX = cx; bestY = cy; }
      }
      if (this._overlapCost(bestX, bestY, r * 0.88) <= 0.5) break;
    }
    return { x: bestX, y: bestY, relocated: Math.hypot(bestX - prefX, bestY - prefY) > 10 };
  }

  _beginSmartSettle(fromThrow, rig) {
    const p = this.findBestHoverPerchNear(this.posX, this.posY, fromThrow);
    this.hoverTargetX = p.x; this.hoverTargetY = p.y;
    this.motionState = 'settle'; this.flightTime = 0; this.bounceCombo = 0; this.thrusterGlow = 1.0;
    if (fromThrow) {
      this.vx *= 0.35; this.vy = Math.min(this.vy * 0.25, -65);
      this.spawnRing(this.posX, this.posY + this.pipRadius * 0.42, 8, 54, 0.34, '#38BDF8');
      for (let i = 0; i < 8; i++) {
        const ox = (Math.random() - 0.5) * this.pipRadius * 0.9;
        this.spawnSpark(this.posX + ox, this.posY + this.pipRadius * 0.42, ox * 1.4, 95 + Math.random() * 100, 0.32, 3, '#38BDF8', false);
      }
      if (this.dizzyTimer <= 0.05 && rig.drag.onReaction) rig.drag.onReaction('✨ استقريت بمكان هادئ!');
    } else {
      this.vx *= 0.25; this.vy *= 0.25;
      this.spawnRing(p.x, p.y, 10, 48, 0.32, '#2DD4BF');
      rig.setState(8);
      if (rig.drag.onReaction) {
        rig.drag.onReaction(p.relocated ? '✨ تحركت قليلاً لمساحة فارغة بجانبك!' : '✨ مكان رائع! سأطفو هنا في الهواء!');
      }
    }
  }

  onGrabStart(ptrX, ptrY, rig) {
    this.dragging = true;
    this.dragStartX = ptrX; this.dragStartY = ptrY;
    this.lastPtrX = ptrX; this.lastPtrY = ptrY; this.lastPtrMs = performance.now();
    const midAirCatch = (this.motionState === 'ballistic' && Math.hypot(this.vx, this.vy) > 210);
    if (this.motionState === 'none') { this.posX = this.homeX; this.posY = this.homeY; }
    this.motionState = 'carrying';
    this.grabOffX = clamp(this.posX - ptrX, -this.pipRadius * 0.7, this.pipRadius * 0.7);
    this.grabOffY = clamp(this.posY - ptrY, -this.pipRadius * 0.7, this.pipRadius * 0.7);
    this.vx = this.vy = this.carrySmoothVx = this.carrySmoothVy = this.spinVel = 0;
    this.flightTime = 0; this.bounceCombo = 0; this.dizzyTimer = 0; this.thrusterGlow = 0;
    this.trail.length = 0;
    rig.wake(); rig.clearReject(); rig.clearTeach();
    rig.sqX.val = 1.14; rig.sqY.val = 0.88;
    if (midAirCatch) {
      rig.setState(2); pipAudio.playGiggle();
      this.spawnRing(this.posX, this.posY, 12, 74, 0.34, '#34D399');
      this.spawnPopup(this.posX, this.posY - this.pipRadius - 8, 'التقاط! 🎯', '#34D399');
      if (rig.drag.onReaction) rig.drag.onReaction('🎯 أمسكتني بالهواء! ردّة فعل خرافية!');
    } else {
      rig.setState(1); pipAudio.playTap();
    }
  }

  onPointerMove(ptrX, ptrY, rig) {
    if (!this.dragging) return;
    const now = performance.now();
    const dtMove = clamp((now - this.lastPtrMs) * 0.001 || (1 / 60), 0.002, 0.040);
    const b = this.bounds, r = this.pipRadius;
    const tx = clamp(ptrX + this.grabOffX, b.left + r, Math.max(b.left + r, b.right - r));
    const ty = clamp(ptrY + this.grabOffY, b.top + r, Math.max(b.top + r, b.bottom - r));
    const alpha = 1.0 - Math.exp(-dtMove / 0.020);
    this.carrySmoothVx += ((tx - this.posX) / dtMove - this.carrySmoothVx) * alpha;
    this.carrySmoothVy += ((ty - this.posY) / dtMove - this.carrySmoothVy) * alpha;
    this.posX = tx; this.posY = ty;
    this.spinDeg = clamp(this.carrySmoothVx * 0.022, -26, 26);
    rig.eyeX.target = clamp(this.carrySmoothVx / 900, -0.10, 0.10);
    rig.eyeY.target = clamp(-this.carrySmoothVy / 900, -0.07, 0.07);
    if (Math.hypot(this.carrySmoothVx, this.carrySmoothVy) > 480) {
      this.trail.unshift({ x: tx, y: ty, age: 0 });
      if (this.trail.length > 14) this.trail.pop();
    }
    this.lastPtrX = ptrX; this.lastPtrY = ptrY; this.lastPtrMs = now;
  }

  onGrabRelease(rig) {
    if (!this.dragging) return;
    this.dragging = false;
    const pauseSec = Math.max(0, (performance.now() - this.lastPtrMs) * 0.001);
    const decay = Math.exp(-pauseSec * 18);
    const relVx = this.carrySmoothVx * decay, relVy = this.carrySmoothVy * decay;
    const relSpd = Math.hypot(relVx, relVy);
    const dragDist = Math.hypot(this.lastPtrX - this.dragStartX, this.lastPtrY - this.dragStartY);
    if (dragDist < 10 && relSpd < 130) {
      rig.sqX.val = 0.84; rig.sqY.val = 1.20; rig.hopY.impulse(1.45);
      rig.setState(7);
      this.spawnRing(this.posX, this.posY, 8, 52, 0.30, '#2DD4BF');
      this.hoverTargetX = this.posX; this.hoverTargetY = this.posY;
      this.motionState = 'hover-idle';
      return;
    }
    if (relSpd < 240) {
      this.vx = relVx; this.vy = relVy;
      this._beginSmartSettle(false, rig);
      return;
    }
    const scale = relSpd > 2000 ? (2000 / relSpd) : 1.0;
    this.vx = relVx * scale; this.vy = relVy * scale;
    this.spinVel = clamp(this.vx * 0.45, -540, 540);
    this.flightTime = 0; this.bounceCombo = 0; this.motionState = 'ballistic';
    if (relSpd > 540) {
      rig.setState(1); pipAudio.playDodge();
      if (rig.drag.onReaction) rig.drag.onReaction('🚀 ويييييي! طيران حر!');
    }
  }

  hasActiveMotion() {
    if (this.dragging || this.dizzyTimer > 0.01 || this.thrusterGlow > 0.02) return true;
    if (this.motionState === 'ballistic' || this.motionState === 'settle' || this.motionState === 'carrying') return true;
    if (Math.abs(this.spinDeg) > 0.2 || Math.abs(this.spinVel) > 0.8) return true;
    return this.trail.length > 0 || this.sparks.length > 0 || this.rings.length > 0 || this.popups.length > 0;
  }

  step(dtRaw, rig) {
    const dt = clamp(dtRaw, 0.001, 0.033);
    this.vfxTime += dt;
    if (this.mode === 'free-hover' && !this.dragging) {
      const b = this.bounds, r = this.pipRadius;
      const minX = b.left + r, maxX = Math.max(minX, b.right - r);
      const minY = b.top + r, maxY = Math.max(minY, b.bottom - r);
      if (this.motionState === 'ballistic') {
        this.flightTime += dt;
        this.vy += 1260 * dt;
        const damp = Math.exp(-0.42 * dt);
        this.vx *= damp; this.vy *= damp;
        this.posX += this.vx * dt; this.posY += this.vy * dt;
        this.spinDeg += this.spinVel * dt;
        this.spinVel *= Math.exp(-2.4 * dt); this.spinDeg *= Math.exp(-1.6 * dt);

        const onImpact = (ix, iy, nx, ny, spd) => {
          if (spd < 130) return;
          this.bounceCombo++;
          const hard = spd > 600;
          const sq = clamp(spd / 1600, 0.10, 0.30);
          rig.sqX.val = Math.abs(nx) > 0.5 ? (1 - sq) : (1 + sq * 0.9);
          rig.sqY.val = Math.abs(nx) > 0.5 ? (1 + sq * 0.9) : (1 - sq);
          const col = hard ? '#F59E0B' : '#38BDF8';
          this.spawnRing(ix, iy, 8, hard ? 86 : 56, hard ? 0.38 : 0.28, col);
          for (let i = 0; i < (hard ? 16 : 8); i++) {
            const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.0;
            const sp = (110 + Math.random() * 240) * (hard ? 1.2 : 0.85);
            this.spawnSpark(ix, iy, Math.cos(a) * sp, Math.sin(a) * sp, 0.36, hard ? 4.2 : 3.2, col, true);
          }
          if (hard) pipAudio.playBonk(); else pipAudio.playTap();
          if (this.bounceCombo >= 2) {
            const lbl = this.bounceCombo >= 5 ? `x${this.bounceCombo} بينبول!` : (this.bounceCombo >= 3 ? `x${this.bounceCombo} ارتداد!` : `x${this.bounceCombo}!`);
            this.spawnPopup(clamp(ix + nx * 24, b.left + 44, b.right - 44), clamp(iy + ny * 18 - 12, b.top + 24, b.bottom - 24), lbl, '#FBBF24');
          }
          if (hard) {
            this.dizzyTimer = 2.2; rig.setState(11);
            if (rig.drag.onReaction) rig.drag.onReaction('🌀 آي! الجدار صلب جداً!');
          } else if (this.bounceCombo === 3) {
            rig.setState(2);
            if (rig.drag.onReaction) rig.drag.onReaction('⚡ كومبو ارتداد رهيب!');
          }
        };

        let hitFloorSoft = false;
        if (this.posX < minX) { const s = Math.abs(this.vx); this.posX = minX; this.vx = s * 0.74; this.spinVel += this.vy * 0.26; onImpact(b.left + 4, this.posY, 1, 0, s); }
        else if (this.posX > maxX) { const s = Math.abs(this.vx); this.posX = maxX; this.vx = -s * 0.74; this.spinVel -= this.vy * 0.26; onImpact(b.right - 4, this.posY, -1, 0, s); }
        if (this.posY < minY) { const s = Math.abs(this.vy); this.posY = minY; this.vy = s * 0.70; this.spinVel -= this.vx * 0.22; onImpact(this.posX, b.top + 4, 0, 1, s); }
        if (this.posY >= maxY) {
          const s = Math.abs(this.vy); this.posY = maxY;
          if (s < 175) hitFloorSoft = true;
          else { this.vy = -s * 0.64; this.vx *= 0.86; this.spinVel += this.vx * 0.22; onImpact(this.posX, b.bottom - 4, 0, -1, s); }
        }
        const curSpd = Math.hypot(this.vx, this.vy);
        if (curSpd > 200) {
          this.trailAcc += dt;
          if (this.trailAcc >= 0.014) { this.trailAcc = 0; this.trail.unshift({ x: this.posX, y: this.posY, age: 0 }); if (this.trail.length > 14) this.trail.pop(); }
        }
        if (hitFloorSoft || (this.bounceCombo >= 1 && this.flightTime >= 0.45 && curSpd < 220) || (this.flightTime >= 2.2 && curSpd < 360) || this.flightTime >= 3.1) {
          this._beginSmartSettle(true, rig);
        }
      } else if (this.motionState === 'settle') {
        const ax = (this.hoverTargetX - this.posX) * 82 - this.vx * 17.5;
        const ay = (this.hoverTargetY - this.posY) * 82 - this.vy * 17.5;
        this.vx += ax * dt; this.vy += ay * dt;
        this.posX += this.vx * dt; this.posY += this.vy * dt;
        const targetTilt = clamp(this.vx * 0.022, -16, 16);
        this.spinDeg += (targetTilt - this.spinDeg) * (1 - Math.exp(-10 * dt));
        this.spinVel *= Math.exp(-10 * dt);
        if (Math.hypot(this.hoverTargetX - this.posX, this.hoverTargetY - this.posY) < 1.2 && Math.hypot(this.vx, this.vy) < 8) {
          this.posX = this.hoverTargetX; this.posY = this.hoverTargetY; this.vx = this.vy = 0;
          this.motionState = 'hover-idle';
        }
      } else if (this.motionState === 'hover-idle') {
        this.spinDeg *= Math.exp(-9 * dt); this.spinVel *= Math.exp(-9 * dt);
        if (Math.abs(this.spinDeg) < 0.15) this.spinDeg = 0;
        if (Math.abs(this.spinVel) < 0.5) this.spinVel = 0;
      }
    }

    if (this.thrusterGlow > 0) {
      const tgt = this.motionState === 'settle' ? 0.85 : 0;
      this.thrusterGlow += (tgt - this.thrusterGlow) * (1 - Math.exp(-5.5 * dt));
      if (this.thrusterGlow < 0.015 && tgt === 0) this.thrusterGlow = 0;
    }
    if (this.dizzyTimer > 0) this.dizzyTimer = Math.max(0, this.dizzyTimer - dt);
    for (let i = this.trail.length - 1; i >= 0; i--) { this.trail[i].age += dt; if (this.trail[i].age > 0.34) this.trail.splice(i, 1); }
    const sDrag = Math.exp(-3.2 * dt);
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]; s.age += dt;
      if (s.age >= s.life) { this.sparks.splice(i, 1); continue; }
      if (s.grav) s.vy += 460 * dt;
      s.vx *= sDrag; s.vy *= sDrag; s.x += s.vx * dt; s.y += s.vy * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].age += dt; if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1); }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]; p.age += dt; p.y += p.vy * dt; p.vy *= Math.exp(-2.8 * dt);
      if (p.age >= p.life) this.popups.splice(i, 1);
    }
    rig.extraRollRad = (this.mode === 'free-hover' && this.motionState !== 'none') ? clamp(this.spinDeg, -42, 42) * DEG : 0;
  }

  drawBack(ctx, accentHex = '#2DD4BF') {
    if (this.thrusterGlow > 0.02) {
      const pulse = 0.85 + 0.15 * Math.sin(this.vfxTime * 22);
      ctx.save();
      ctx.globalAlpha = this.thrusterGlow * 0.28 * pulse;
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.ellipse(this.posX, this.posY + this.pipRadius * 0.62, this.pipRadius * 0.56, 10 * pulse, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = this.thrusterGlow * 0.65 * pulse;
      ctx.strokeStyle = '#ECFEFF'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(this.posX, this.posY + this.pipRadius * 0.58, this.pipRadius * 0.36 * pulse, 5.5 * pulse, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (this.trail.length >= 2) {
      ctx.save();
      for (let i = 0; i + 1 < this.trail.length; i++) {
        const a = this.trail[i], b = this.trail[i + 1];
        const frac = i / (this.trail.length - 1);
        const alpha = (1 - frac) * (1 - a.age / 0.34);
        ctx.strokeStyle = accentHex; ctx.globalAlpha = alpha * 0.45;
        ctx.lineWidth = Math.max(2, (1 - frac) * 24); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = '#F0FDFA'; ctx.globalAlpha = alpha * 0.72;
        ctx.lineWidth = Math.max(1, (1 - frac) * 5);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }
    for (const rg of this.rings) {
      const u = clamp(rg.age / rg.life, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3);
      const rad = lerp(rg.r0, rg.r1, ease);
      ctx.save();
      ctx.strokeStyle = rg.col; ctx.globalAlpha = (1 - u) * (1 - u) * 0.85;
      ctx.lineWidth = 4.2 * (1 - u) + 1;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rad, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  drawFront(ctx) {
    for (const s of this.sparks) {
      const u = clamp(s.age / s.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - u;
      ctx.strokeStyle = s.col; ctx.lineWidth = Math.max(1, s.sz * (1 - 0.6 * u)); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x - s.vx * 0.024, s.y - s.vy * 0.024); ctx.lineTo(s.x, s.y); ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.sz * 0.42, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (this.dizzyTimer > 0.02) {
      const fade = Math.min(1, this.dizzyTimer / 0.45);
      const ox = this.posX, oy = this.posY - this.pipRadius * 0.86;
      const rx = this.pipRadius * 0.68, ry = this.pipRadius * 0.22;
      ctx.save();
      ctx.globalAlpha = fade * 0.40; ctx.strokeStyle = '#FBBF24'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, 0, 0, TAU); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const ang = this.vfxTime * 5.2 + i * (TAU / 3);
        const sx = ox + Math.cos(ang) * rx, sy = oy + Math.sin(ang) * ry;
        const sr = 5.4 * (0.72 + 0.35 * (0.5 + 0.5 * Math.sin(ang)));
        ctx.globalAlpha = fade * 0.96; ctx.strokeStyle = '#FBBF24'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx - sr, sy); ctx.lineTo(sx + sr, sy); ctx.moveTo(sx, sy - sr); ctx.lineTo(sx, sy + sr); ctx.stroke();
        ctx.fillStyle = '#FFFBEB'; ctx.beginPath(); ctx.arc(sx, sy, sr * 0.4, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    for (const pp of this.popups) {
      const u = clamp(pp.age / pp.life, 0, 1);
      const a = u < 0.15 ? (u / 0.15) : (1 - (u - 0.15) / 0.85);
      ctx.save();
      ctx.globalAlpha = a; ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)'; ctx.fillText(pp.text, pp.x + 1, pp.y + 1.5);
      ctx.fillStyle = pp.col; ctx.fillText(pp.text, pp.x, pp.y);
      ctx.restore();
    }
  }
}

// ============================================================================
// 9. 14-ROLE DESKTOP CURSOR METADATA & ANIMATED VECTOR TOOLS (PipLiveCursor.h)
// ============================================================================
const PIP_CURSOR_ROLES = [
  { id: 0,  key: 'pointer',   ar: 'السهم',       en: 'Arrow',       eyePreset: 0,  icon: '↖', hsX: 12, hsY: 10, pipCx: 80, pipCy: 76, pipSize: 92, centered: false },
  { id: 1,  key: 'link',      ar: 'يد / رابط',   en: 'Link ^ ^',    eyePreset: 2,  icon: '👆', hsX: 22, hsY: 12, pipCx: 82, pipCy: 76, pipSize: 90, centered: false },
  { id: 2,  key: 'text',      ar: 'مؤشر النص',   en: 'Text I-Beam', eyePreset: 6,  icon: 'I',  hsX: 24, hsY: 34, pipCx: 82, pipCy: 76, pipSize: 88, centered: false },
  { id: 3,  key: 'busy',      ar: 'انتظار دوّار', en: 'Wait Spiral', eyePreset: 13, icon: '🌀', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 78, centered: true  },
  { id: 4,  key: 'work',      ar: 'عمل بالخلفية', en: 'Working',     eyePreset: 14, icon: '📡', hsX: 12, hsY: 10, pipCx: 80, pipCy: 78, pipSize: 88, centered: false },
  { id: 5,  key: 'cross',     ar: 'تقاطع دقيق',  en: 'Crosshair',   eyePreset: 6,  icon: '⌖', hsX: 26, hsY: 26, pipCx: 82, pipCy: 76, pipSize: 84, centered: false },
  { id: 6,  key: 'alternate', ar: 'سهم علوي',    en: 'Up Arrow',    eyePreset: 5,  icon: '⬆', hsX: 26, hsY: 12, pipCx: 82, pipCy: 74, pipSize: 86, centered: false },
  { id: 7,  key: 'dgn1',      ar: 'قطري NWSE',   en: 'Diag NWSE',   eyePreset: 6,  icon: '⤡', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 78, centered: true  },
  { id: 8,  key: 'dgn2',      ar: 'قطري NESW',   en: 'Diag NESW',   eyePreset: 6,  icon: '⤢', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 78, centered: true  },
  { id: 9,  key: 'horz',      ar: 'أفقي WE',     en: 'Horiz WE',    eyePreset: 6,  icon: '↔', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 82, centered: true  },
  { id: 10, key: 'vert',      ar: 'عمودي NS',    en: 'Vert NS',     eyePreset: 6,  icon: '↕', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 82, centered: true  },
  { id: 11, key: 'move',      ar: 'تحريك الكل',  en: 'Move All',    eyePreset: 5,  icon: '✥', hsX: 64, hsY: 64, pipCx: 64, pipCy: 64, pipSize: 76, centered: true  },
  { id: 12, key: 'unavail',   ar: 'غير متاح',    en: 'Unavailable', eyePreset: 7,  icon: '🚫', hsX: 26, hsY: 26, pipCx: 82, pipCy: 76, pipSize: 88, centered: false },
  { id: 13, key: 'help',      ar: 'مساعدة ؟',    en: 'Help ?',      eyePreset: 11, icon: '?',  hsX: 26, hsY: 16, pipCx: 82, pipCy: 76, pipSize: 88, centered: false },
];

function getPipCursorRoleLayout(roleIdx) {
  return PIP_CURSOR_ROLES[clamp(roleIdx | 0, 0, PIP_CURSOR_ROLES.length - 1)];
}

function _strokeLayeredPath(ctx, drawPath, widths, colors) {
  for (let i = 0; i < widths.length; i++) {
    ctx.beginPath();
    drawPath();
    ctx.lineWidth = widths[i];
    ctx.strokeStyle = colors[i];
    ctx.stroke();
  }
}

function _drawRoleArrow(ctx, geom, srgb) {
  const { x, y, sc } = geom;
  const path = () => {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 39 * sc);
    ctx.lineTo(x + 10.5 * sc, y + 30 * sc);
    ctx.lineTo(x + 18 * sc, y + 43 * sc);
    ctx.lineTo(x + 24.5 * sc, y + 39.5 * sc);
    ctx.lineTo(x + 17.2 * sc, y + 26.8 * sc);
    ctx.lineTo(x + 30.5 * sc, y + 25.5 * sc);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  _strokeLayeredPath(ctx, path, [5.2 * sc, 2.5 * sc], ['rgba(11,18,36,0.92)', srgb.ledMid]);
  ctx.beginPath(); path();
  ctx.fillStyle = srgb.cursorHi;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 3 * sc, y + 7 * sc);
  ctx.lineTo(x + 3 * sc, y + 32 * sc);
  ctx.strokeStyle = srgb.ledMid;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2 * sc;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function _drawRoleChevron(ctx, pose, col) {
  const { cx, cy, angRad, sz } = pose;
  const c = Math.cos(angRad), s = Math.sin(angRad);
  const pt = (lx, ly) => [cx + (lx * c - ly * s) * sz, cy + (lx * s + ly * c) * sz];
  const [x0, y0] = pt(-0.45, -0.78);
  const [x1, y1] = pt(0.45, 0);
  const [x2, y2] = pt(-0.45, 0.78);
  const path = () => { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  _strokeLayeredPath(ctx, path, [6.2, 3.2, 1.3], ['rgba(11,18,36,0.88)', col, '#F0FDFA']);
}

function _drawRoleSparkle4(ctx, star, col) {
  const { cx, cy, rOuter } = star;
  const rIn = rOuter * 0.28;
  ctx.beginPath();
  ctx.moveTo(cx, cy - rOuter); ctx.lineTo(cx + rIn, cy - rIn);
  ctx.lineTo(cx + rOuter, cy); ctx.lineTo(cx + rIn, cy + rIn);
  ctx.lineTo(cx, cy + rOuter); ctx.lineTo(cx - rIn, cy + rIn);
  ctx.lineTo(cx - rOuter, cy); ctx.lineTo(cx - rIn, cy - rIn);
  ctx.closePath();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(11,18,36,0.72)';
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.fill();
}

function _drawRoleHand(ctx, anim, srgb) {
  const hx = 22, hy = 12;
  const f = (anim.timeSec * 0.9) % 1.0;
  const ripR = 6 + 9 * f;
  const ripA = (1 - f) * 0.85;
  ctx.save();
  ctx.globalAlpha = ripA;
  _strokeLayeredPath(ctx, () => ctx.arc(hx, hy, ripR, 0, TAU), [3.6, 2.0], ['rgba(11,18,36,0.7)', srgb.ledMid]);
  ctx.restore();
  const handPath = () => {
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + 5, hy + 2); ctx.lineTo(hx + 5, hy + 16);
    ctx.lineTo(hx + 16, hy + 17.5); ctx.lineTo(hx + 18, hy + 30);
    ctx.lineTo(hx + 11, hy + 37.5); ctx.lineTo(hx - 4, hy + 37.5);
    ctx.lineTo(hx - 11.5, hy + 24); ctx.lineTo(hx - 7, hy + 19);
    ctx.lineTo(hx - 3, hy + 22); ctx.lineTo(hx - 3.5, hy + 2);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  _strokeLayeredPath(ctx, handPath, [4.8, 2.4], ['rgba(11,18,36,0.90)', srgb.ledMid]);
  ctx.beginPath(); handPath();
  ctx.fillStyle = srgb.cursorHi;
  ctx.fill();
  _drawRoleSparkle4(ctx, { cx: 108, cy: 26, rOuter: 8.5 + 2.0 * anim.pulse }, srgb.ledMid);
  _drawRoleSparkle4(ctx, { cx: 117, cy: 44, rOuter: 5.5 + 1.5 * (1 - anim.pulse) }, srgb.ledCore);
}

function _drawRoleIBeam(ctx, phase, srgb) {
  const bx = 24, topY = 12, botY = 56;
  const beamPath = () => {
    ctx.moveTo(bx, topY); ctx.lineTo(bx, botY);
    ctx.moveTo(bx - 10, topY); ctx.lineTo(bx + 10, topY);
    ctx.moveTo(bx - 10, botY); ctx.lineTo(bx + 10, botY);
  };
  ctx.lineCap = 'round';
  _strokeLayeredPath(ctx, beamPath, [7.6, 4.2, 1.8], ['rgba(11,18,36,0.92)', srgb.ledMid, '#F8FAFC']);
  ctx.beginPath();
  ctx.roundRect(78, 12, 40, 22, 8);
  ctx.fillStyle = 'rgba(11,18,36,0.92)';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = srgb.ledMid;
  ctx.stroke();
  for (let d = 0; d < 3; d++) {
    const dy = -2.2 * Math.max(0, Math.sin(phase * 1.4 - d * 1.05));
    ctx.beginPath();
    ctx.arc(88 + d * 10, 23 + dy, 2.7, 0, TAU);
    ctx.fillStyle = srgb.ledCore;
    ctx.fill();
  }
}

function _drawRoleWorkGear(ctx, phase, srgb) {
  _drawRoleArrow(ctx, { x: 12, y: 10, sc: 0.96 }, srgb);
  for (let d = 0; d < 3; d++) {
    const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(phase * 1.5 - d * 1.1));
    ctx.save(); ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(60 + d * 11, 28, 4.0, 0, TAU);
    ctx.fillStyle = 'rgba(11,18,36,0.85)'; ctx.fill();
    ctx.beginPath(); ctx.arc(60 + d * 11, 28, 2.5, 0, TAU);
    ctx.fillStyle = srgb.ledMid; ctx.fill();
    ctx.restore();
  }
  const gx = 104, gy = 28;
  ctx.lineCap = 'round';
  for (let t = 0; t < 8; t++) {
    const a = phase * 0.7 + t * (Math.PI * 0.25);
    const tooth = () => {
      ctx.moveTo(gx + Math.cos(a) * 8.4, gy + Math.sin(a) * 8.4);
      ctx.lineTo(gx + Math.cos(a) * 12.0, gy + Math.sin(a) * 12.0);
    };
    _strokeLayeredPath(ctx, tooth, [5.4, 3.0], ['rgba(11,18,36,0.85)', srgb.ledMid]);
  }
  _strokeLayeredPath(ctx, () => ctx.arc(gx, gy, 7.6, 0, TAU), [5.2, 2.8], ['rgba(11,18,36,0.90)', srgb.ledMid]);
  ctx.beginPath(); ctx.arc(gx, gy, 4.0, 0, TAU);
  ctx.lineWidth = 1.3; ctx.strokeStyle = srgb.ledCore; ctx.stroke();
}

function _drawRoleCrosshair(ctx, phase, srgb) {
  const cx = 26, cy = 26, r = 13, arm = 20;
  const retPath = () => {
    ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU);
    ctx.moveTo(cx - arm, cy); ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy); ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy + 5); ctx.lineTo(cx, cy + arm);
  };
  ctx.lineCap = 'round';
  _strokeLayeredPath(ctx, retPath, [5.8, 2.8], ['rgba(11,18,36,0.92)', srgb.ledMid]);
  ctx.beginPath(); ctx.arc(cx, cy, 2.3, 0, TAU);
  ctx.fillStyle = '#F8FAFC'; ctx.fill();
  const hx = 82, hy = 76, hr = 37;
  ctx.save(); ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU);
  ctx.lineWidth = 1.8; ctx.strokeStyle = srgb.ledMid; ctx.stroke();
  ctx.globalAlpha = 0.85; ctx.lineWidth = 2.2; ctx.strokeStyle = srgb.ledCore;
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5) + 0.15 * Math.sin(phase);
    ctx.beginPath();
    ctx.moveTo(hx + Math.cos(a) * (hr - 5), hy + Math.sin(a) * (hr - 5));
    ctx.lineTo(hx + Math.cos(a) * (hr + 5), hy + Math.sin(a) * (hr + 5));
    ctx.stroke();
  }
  ctx.restore();
}

function _drawRoleUpArrow(ctx, srgb) {
  const ax = 26, ay = 12;
  const path = () => {
    ctx.moveTo(ax, ay); ctx.lineTo(ax + 15, ay + 18); ctx.lineTo(ax + 6.5, ay + 18);
    ctx.lineTo(ax + 6.5, ay + 38); ctx.lineTo(ax - 6.5, ay + 38);
    ctx.lineTo(ax - 6.5, ay + 18); ctx.lineTo(ax - 15, ay + 18);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  _strokeLayeredPath(ctx, path, [5.2, 2.4], ['rgba(11,18,36,0.90)', srgb.ledMid]);
  ctx.beginPath(); path();
  ctx.fillStyle = srgb.cursorHi; ctx.fill();
}

function _drawRoleNoSign(ctx) {
  const cx = 26, cy = 26, r = 16.5;
  const signPath = () => {
    ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU);
    ctx.moveTo(cx - 11, cy - 11); ctx.lineTo(cx + 11, cy + 11);
  };
  ctx.lineCap = 'round';
  _strokeLayeredPath(ctx, signPath, [8.2, 4.6], ['rgba(11,18,36,0.92)', '#F43F5E']);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,228,230,0.80)'; ctx.stroke();
}

function _drawRoleHelpMark(ctx) {
  const qx = 26, qy = 26;
  const hookPath = () => {
    ctx.arc(qx, qy - 6.0, 8.8, Math.PI * 0.95, Math.PI * 2.12, false);
    ctx.quadraticCurveTo(qx + 5.5, qy + 4.5, qx + 0.5, qy + 6.5);
    ctx.lineTo(qx + 0.5, qy + 12.0);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  _strokeLayeredPath(ctx, hookPath, [8.2, 4.4, 1.8], ['rgba(11,18,36,0.92)', '#FBBF24', '#FEF3C7']);
  ctx.beginPath(); ctx.arc(qx + 0.5, qy + 21.0, 4.6, 0, TAU);
  ctx.fillStyle = 'rgba(11,18,36,0.92)'; ctx.fill();
  ctx.beginPath(); ctx.arc(qx + 0.5, qy + 21.0, 2.8, 0, TAU);
  ctx.fillStyle = '#38BDF8'; ctx.fill();
}

const ROLE_FRONT_DRAWERS = [
  (ctx, anim, s) => _drawRoleArrow(ctx, { x: 12, y: 10, sc: 1.0 }, s),
  (ctx, anim, s) => _drawRoleHand(ctx, anim, s),
  (ctx, anim, s) => _drawRoleIBeam(ctx, anim.phase, s),
  null,
  (ctx, anim, s) => _drawRoleWorkGear(ctx, anim.phase, s),
  (ctx, anim, s) => _drawRoleCrosshair(ctx, anim.phase, s),
  (ctx, anim, s) => _drawRoleUpArrow(ctx, s),
  (ctx, anim, s) => {
    const d = (43 + 3 * anim.pulse) * 0.7071;
    _drawRoleChevron(ctx, { cx: 64 - d, cy: 64 - d, angRad: -Math.PI * 0.75, sz: 13 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64 + d, cy: 64 + d, angRad:  Math.PI * 0.25, sz: 13 }, s.ledMid);
  },
  (ctx, anim, s) => {
    const d = (43 + 3 * anim.pulse) * 0.7071;
    _drawRoleChevron(ctx, { cx: 64 + d, cy: 64 - d, angRad: -Math.PI * 0.25, sz: 13 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64 - d, cy: 64 + d, angRad:  Math.PI * 0.75, sz: 13 }, s.ledMid);
  },
  (ctx, anim, s) => {
    const d = 48 + 3.2 * anim.pulse;
    _drawRoleChevron(ctx, { cx: 64 - d, cy: 64, angRad: Math.PI, sz: 13.5 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64 + d, cy: 64, angRad: 0,       sz: 13.5 }, s.ledMid);
  },
  (ctx, anim, s) => {
    const d = 48 + 3.2 * anim.pulse;
    _drawRoleChevron(ctx, { cx: 64, cy: 64 - d, angRad: -Math.PI * 0.5, sz: 13.5 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64, cy: 64 + d, angRad:  Math.PI * 0.5, sz: 13.5 }, s.ledMid);
  },
  (ctx, anim, s) => {
    const d = 49 + 2.8 * anim.pulse;
    _drawRoleChevron(ctx, { cx: 64 - d, cy: 64, angRad: Math.PI,        sz: 11.5 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64 + d, cy: 64, angRad: 0,              sz: 11.5 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64, cy: 64 - d, angRad: -Math.PI * 0.5, sz: 11.5 }, s.ledMid);
    _drawRoleChevron(ctx, { cx: 64, cy: 64 + d, angRad:  Math.PI * 0.5, sz: 11.5 }, s.ledMid);
  },
  (ctx) => _drawRoleNoSign(ctx),
  (ctx) => _drawRoleHelpMark(ctx),
];

function drawPipRoleBackProps2D(ctx, roleIdx, frameCtx, skin) {
  if (roleIdx !== 3 && roleIdx !== 6) return;
  const { originX, originY, scale, timeSec } = frameCtx;
  const phase = timeSec * 4.2;
  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  if (roleIdx === 3) {
    for (let s = 0; s < 4; s++) {
      const a0 = phase + s * (Math.PI * 0.5);
      const a1 = a0 + Math.PI * 0.34;
      const segCol = (s % 2 === 0) ? skin.srgb.ledMid : '#818CF8';
      _strokeLayeredPath(ctx, () => ctx.arc(64, 64, 47, a0, a1), [8.0, 4.6], ['rgba(11,18,36,0.72)', segCol]);
    }
  } else {
    const pulse = 0.85 + 0.15 * Math.sin(phase * 1.5);
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = skin.srgb.ledMid;
    ctx.beginPath(); ctx.ellipse(82, 108, 17 * pulse, 7 * pulse, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.80;
    ctx.fillStyle = skin.srgb.ledCore;
    ctx.beginPath(); ctx.ellipse(82, 104, 10.5 * pulse, 4.2 * pulse, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawPipRoleFrontProps2D(ctx, roleIdx, frameCtx, skin) {
  const drawFn = ROLE_FRONT_DRAWERS[roleIdx];
  if (!drawFn) return;
  const { originX, originY, scale, timeSec } = frameCtx;
  const phase = timeSec * 4.2;
  const anim = { timeSec, phase, pulse: 0.5 + 0.5 * Math.sin(phase) };
  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(scale, scale);
  drawFn(ctx, anim, skin.srgb);
  ctx.restore();
}

// ============================================================================
// 10. HOLOGRAPHIC AIR-SKETCH RENDERER (JS PORT OF PipCutscene.h!)
// ============================================================================
function drawPipHoloSketch2D(ctx, kind, rect, pipCx, pipCy, skin, beatTime, fade01 = 1) {
  if (!kind || kind === 'none' || fade01 <= 0.02) return;
  const { x, y, w, h } = rect;
  const cx = x + w * 0.5, cy = y + h * 0.5;
  const loopT = (beatTime % 3.2) / 3.2;
  const cyan = '#38BDF8', teal = '#2DD4BF', amber = '#F59E0B', berry = '#EC4899', lime = '#22C55E';

  ctx.save();
  ctx.globalAlpha = fade01;

  ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
  ctx.beginPath();
  ctx.moveTo(pipCx, pipCy - 6);
  if (cy < pipCy) { ctx.lineTo(x + 16, y + h - 2); ctx.lineTo(x + w - 16, y + h - 2); }
  else { ctx.lineTo(x + 16, y + 2); ctx.lineTo(x + w - 16, y + 2); }
  ctx.closePath(); ctx.fill();

  ctx.fillStyle = 'rgba(6, 14, 30, 0.94)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)'; ctx.lineWidth = 1.4; ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)'; ctx.lineWidth = 1;
  for (let gx = x + 22; gx < x + w - 6; gx += 22) { ctx.beginPath(); ctx.moveTo(gx, y + 4); ctx.lineTo(gx, y + h - 4); ctx.stroke(); }
  for (let gy = y + 20; gy < y + h - 6; gy += 20) { ctx.beginPath(); ctx.moveTo(x + 4, gy); ctx.lineTo(x + w - 4, gy); ctx.stroke(); }

  const drawLbl = (txt, lx, ly, col) => {
    ctx.font = '700 10.5px "Cascadia Mono", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillStyle = col;
    ctx.fillText(txt, lx, ly);
  };

  let penX = x + w - 22, penY = y + 22;
  if (kind === 'drag-drop') {
    const sx = x + 36, sy = cy - 10, ex = x + w - 44, ey = cy + 8, cpx = cx, cpy = y + 12;
    const u = clamp(loopT * 1.25, 0, 1);
    ctx.strokeStyle = cyan; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(cpx, cpy, ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = u > 0.85 ? 'rgba(45,212,191,0.34)' : 'rgba(45,212,191,0.14)';
    ctx.strokeStyle = teal; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(ex - 22, ey - 20, 44, 40, 8); ctx.fill(); ctx.stroke();
    const o = 1 - u;
    const fx = o*o*sx + 2*o*u*cpx + u*u*ex, fy = o*o*sy + 2*o*u*cpy + u*u*ey;
    ctx.fillStyle = amber;
    ctx.beginPath(); ctx.roundRect(fx - 13, fy - 15, 26, 30, 5); ctx.fill();
    if (u > 0.85) {
      const bu = (u - 0.85) / 0.15;
      ctx.strokeStyle = lime; ctx.globalAlpha = fade01 * (1 - bu);
      ctx.beginPath(); ctx.arc(ex, ey, 20 + bu * 20, 0, TAU); ctx.stroke();
      ctx.globalAlpha = fade01;
    }
    drawLbl('سحب وإفلات مباشر • DRAG & DROP', cx, y + h - 10, '#A5F3FC');
    penX = fx + 8; penY = fy + 10;
  } else if (kind === 'hold-vs-tap') {
    ctx.strokeStyle = 'rgba(100,116,139,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx, y + 14); ctx.lineTo(cx, y + h - 18); ctx.stroke();
    const lx = x + w * 0.25, pulse = 1 - ((beatTime * 1.4) % 1);
    ctx.strokeStyle = amber; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(lx - 20, cy - 16, 40, 28, 7); ctx.stroke();
    ctx.globalAlpha = fade01 * pulse * 0.7;
    ctx.beginPath(); ctx.arc(lx, cy - 2, 14 + (1 - pulse) * 16, 0, TAU); ctx.stroke();
    ctx.globalAlpha = fade01;
    drawLbl('نقرة <220ms', lx, y + 18, amber);
    const rx = x + w * 0.75, fill = clamp(loopT * 1.6, 0, 1);
    ctx.fillStyle = 'rgba(45,212,191,0.25)';
    ctx.beginPath(); ctx.roundRect(rx - 34, cy - 8, 68, 16, 6); ctx.fill();
    ctx.fillStyle = teal;
    ctx.beginPath(); ctx.roundRect(rx - 34, cy - 8, 68 * fill, 16, 6); ctx.fill();
    drawLbl('ضغط + طبقة', rx, y + 18, teal);
    drawLbl('قوة مزدوجة • HOLD vs TAP', cx, y + h - 10, '#E2E8F0');
    penX = rx - 34 + 68 * fill; penY = cy;
  } else if (kind === 'lens-scan') {
    const bx = x + 22, by = y + 20, bw = w - 44, bh = h - 46;
    const scanY = by + loopT * bh;
    ctx.fillStyle = 'rgba(56,189,248,0.12)'; ctx.strokeStyle = cyan; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
    for (let r = 0; r < 3; r++) {
      const ry = by + 14 + r * 18;
      ctx.fillStyle = scanY >= ry ? teal : 'rgba(245,158,11,0.6)';
      ctx.beginPath(); ctx.roundRect(bx + 12, ry - 4, bw - (r === 2 ? 52 : 24), 8, 4); ctx.fill();
    }
    ctx.strokeStyle = cyan; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(bx + 4, scanY); ctx.lineTo(bx + bw - 4, scanY); ctx.stroke();
    drawLbl('مسح ← ترجمة فورية • 0% CPU', cx, y + h - 10, teal);
    penX = bx + bw - 6; penY = scanY;
  } else {
    const lx = x + 46, rx = x + w - 46, ny = cy - 6;
    ctx.strokeStyle = cyan; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(lx + 16, ny - 6); ctx.lineTo(rx - 16, ny - 6); ctx.stroke();
    ctx.strokeStyle = teal;
    ctx.beginPath(); ctx.moveTo(lx + 16, ny + 6); ctx.lineTo(rx - 16, ny + 6); ctx.stroke();
    const p1 = lx + 16 + loopT * (rx - lx - 32), p2 = rx - 16 - loopT * (rx - lx - 32);
    ctx.fillStyle = amber; ctx.beginPath(); ctx.arc(p1, ny - 6, 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = lime;  ctx.beginPath(); ctx.arc(p2, ny + 6, 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = cyan;  ctx.beginPath(); ctx.roundRect(lx - 16, ny - 15, 32, 30, 8); ctx.fill();
    ctx.fillStyle = berry; ctx.beginPath(); ctx.roundRect(rx - 16, ny - 15, 32, 30, 8); ctx.fill();
    drawLbl('شعار موحّد لكل منتجات الشركة', cx, y + h - 10, teal);
    penX = p1; penY = ny - 6;
  }

  drawCursorVector2D(ctx, penX, penY, 0.56, -0.18, skin.srgb, 0.92);
  ctx.restore();
}

// ============================================================================
// 11. OFFICIAL COMPANY LOGO & BRAND ASSET EXPORTERS (ZERO-CPU SVG + 3D PNG!)
// ============================================================================
function generatePipBrandSvg(skinId = 0, {
  isDark = true, primary = '#10B981', secondary = '#38BDF8',
  variant = 'logo', size = 512, includeCursor = false
} = {}) {
  if (variant === 'mono-dark' || variant === 'mono-light') {
    const fg = variant === 'mono-dark' ? '#0F172A' : '#F8FAFC';
    const cutout = variant === 'mono-dark' ? '#FFFFFF' : '#0B0D14';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512" role="img" aria-label="Pip Brand Mark (${variant})">
  <title>Pip Official Brand Mark</title>
  <rect x="66" y="156" width="380" height="200" rx="100" fill="${fg}"/>
  <rect x="148" y="192" width="234" height="128" rx="64" fill="${cutout}"/>
  <rect x="210" y="224" width="30" height="64" rx="15" fill="${fg}"/>
  <rect x="286" y="224" width="30" height="64" rx="15" fill="${fg}"/>
  <rect x="86" y="232" width="38" height="48" rx="12" fill="${cutout}"/>
  <polygon points="109,240 95,256 104,256 101,271 116,253 107,253" fill="${fg}"/>
</svg>`;
  }

  const skin = resolveSkin(skinId, isDark, primary, secondary);
  const s = skin.srgb;
  const tilt = variant === 'hero' ? ' transform="rotate(-5 256 256)"' : '';
  const boltCol = skin.badgeDark > 0.5 ? '#F59E0B' : '#0B0D14';
  const showCur = includeCursor || variant === 'hero';
  const curSvg = showCur ? `
  <g transform="translate(416 144) rotate(-14)">
    <path d="M -14 -26 L -14 21 L -2 10 L 7 27 L 14 24 L 5 7 L 22 5 Z" fill="url(#pipCur)" stroke="#0F172A" stroke-width="3" stroke-linejoin="round"/>
  </g>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512" role="img" aria-label="Pip Official Logo (${skin.name})">
  <title>Pip — ${skin.name}</title>
  <defs>
    <linearGradient id="pipCollar" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${s.collarHi}"/>
      <stop offset="100%" stop-color="${s.collarLo}"/>
    </linearGradient>
    <linearGradient id="pipShell" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="${s.shellHi}"/>
      <stop offset="52%" stop-color="${s.shellMid}"/>
      <stop offset="100%" stop-color="${s.shellLo}"/>
    </linearGradient>
    <radialGradient id="pipVisor" cx="50%" cy="38%" r="60%">
      <stop offset="0%" stop-color="${s.visorHi}"/>
      <stop offset="100%" stop-color="${s.visorLo}"/>
    </radialGradient>
    <linearGradient id="pipLed" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${s.ledCore}"/>
      <stop offset="45%" stop-color="${s.ledMid}"/>
      <stop offset="100%" stop-color="${s.ledRim}"/>
    </linearGradient>
    <linearGradient id="pipBadge" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${s.badgeHi}"/>
      <stop offset="100%" stop-color="${s.badgeLo}"/>
    </linearGradient>
    <linearGradient id="pipCur" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${s.cursorHi}"/>
      <stop offset="100%" stop-color="${s.cursorLo}"/>
    </linearGradient>
  </defs>
  <g${tilt}>
    <rect x="64" y="166" width="384" height="202" rx="101" fill="${s.collarLo}" stroke="#080A12" stroke-width="6"/>
    <rect x="64" y="152" width="384" height="202" rx="101" fill="url(#pipCollar)" stroke="#080A12" stroke-width="6"/>
    <rect x="78" y="164" width="356" height="178" rx="89" fill="url(#pipShell)"/>
    <path d="M 152 167 L 360 167" fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
    <rect x="88" y="226" width="46" height="54" rx="14" fill="url(#pipBadge)" stroke="#0F172A" stroke-width="2.5"/>
    <polygon points="114,236 100,254 110,254 106,271 122,250 112,250" fill="${boltCol}"/>
    <rect x="150" y="186" width="244" height="134" rx="67" fill="url(#pipVisor)" stroke="${s.ledRim}" stroke-width="3.5"/>
    <rect x="216" y="220" width="32" height="66" rx="16" fill="url(#pipLed)"/>
    <rect x="296" y="220" width="32" height="66" rx="16" fill="url(#pipLed)"/>
    <rect x="225" y="230" width="14" height="44" rx="7" fill="${s.ledCore}" opacity="0.85"/>
    <rect x="305" y="230" width="14" height="44" rx="7" fill="${s.ledCore}" opacity="0.85"/>
    <rect x="408" y="238" width="7" height="30" rx="3.5" fill="#1E293B"/>
    <circle cx="411.5" cy="253" r="2.6" fill="${s.ledMid}"/>
  </g>${curSvg}
</svg>`;
}

function renderPipBrandPng(skinId = 0, {
  size = 512, isDark = true, primary = '#10B981', secondary = '#38BDF8',
  includeCursor = false, yawDeg = 0, pitchDeg = 4, rollDeg = 0,
  eyePreset = 10, telemetryMode = 0, transparentBg = true,
  accessory = 'none', capHop = 0, tasselAng = 0
} = {}) {
  const px = clamp(Math.round(size), 32, 1024);
  const skin = resolveSkin(skinId, isDark, primary, secondary);
  const frame = {
    yaw: yawDeg * DEG, pitch: pitchDeg * DEG, roll: rollDeg * DEG,
    hovX: 0, hovY: 0, sqX: 1, sqY: 1, eyeX: 0, eyeY: 0,
    e: new Float32Array(EYE_PRESETS[clamp(eyePreset, 0, 15)]),
    curX: 0.72, curY: 0.44, curZ: 0.22, curRot: -0.22,
    curVis: includeCursor ? 1.0 : 0.0,
    badgeGlow: 1.0, statusPulse: 1.0, timeSec: 0.0,
    telemetryMode, fxMode: 0, fxAmt: 0, alertCrimson: false,
    capEnabled: accessory === 'grad-cap' ? 1 : 0,
    capHop: clamp(capHop, 0, 0.12),
    tasselAng: clamp(tasselAng, -0.78, 0.78)
  };

  const tmpHost = document.createElement('div');
  const glr = new PipWebGL2Renderer(tmpHost, { preserveBuffer: true });
  glr.maxDpr = 1.0;
  let dataUrl = '';
  if (glr.ok && glr.gl) {
    glr._renderFrame(px, px, 1.0, frame, skin, isDark, transparentBg, 0.06);
    glr.gl.finish();
    dataUrl = glr.canvas.toDataURL('image/png');
  } else {
    const c = document.createElement('canvas');
    c.width = px; c.height = px;
    drawPipTier1_25D(c, frame, skin, isDark, px, !includeCursor && yawDeg === 0);
    dataUrl = c.toDataURL('image/png');
  }
  glr.destroy();
  return dataUrl;
}

// ============================================================================
// 11.5. ADAPTIVE CAPABILITY, SOFTWARE-GPU, BATTERY & WATCHDOG ENGINE v3.1
// ============================================================================
const PIP_PERF_CACHE_KEY = 'flx_pip_perf_tier_v1';
const PIP_PERF_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let _cachedWebGLProbe = null;

function probePipWebGLSupport() {
  if (_cachedWebGLProbe) return _cachedWebGLProbe;
  if (typeof document === 'undefined') {
    return { supported: false, software: false, rendererName: 'ssr' };
  }
  try {
    const c = document.createElement('canvas');
    c.width = 1; c.height = 1;
    const gl = c.getContext('webgl2', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false });
    if (!gl) {
      _cachedWebGLProbe = { supported: false, software: false, rendererName: 'none' };
      return _cachedWebGLProbe;
    }
    let rendererName = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
    const software = /swiftshader|llvmpipe|softpipe|basic render driver|software rasterizer|mesa offscreen/i.test(rendererName);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    _cachedWebGLProbe = { supported: true, software, rendererName };
    return _cachedWebGLProbe;
  } catch (_) {
    _cachedWebGLProbe = { supported: false, software: false, rendererName: 'error' };
    return _cachedWebGLProbe;
  }
}

function readCachedPipWatchdogTier() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PIP_PERF_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > PIP_PERF_CACHE_TTL_MS) {
      localStorage.removeItem(PIP_PERF_CACHE_KEY);
      return null;
    }
    return parsed.tier === '2.5d' ? '2.5d' : null;
  } catch (_) {
    return null;
  }
}

function saveCachedPipWatchdogTier(tier) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PIP_PERF_CACHE_KEY, JSON.stringify({ tier, ts: Date.now() }));
  } catch (_) {}
}

function clearCachedPipWatchdogTier() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(PIP_PERF_CACHE_KEY);
  } catch (_) {}
}

function detectPipDeviceCapability({ sizePx = 180, batteryState = null, batterySaver = true } = {}) {
  const hasWin = typeof window !== 'undefined';
  const reducedMotion = Boolean(
    hasWin && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  if (reducedMotion) {
    return { tier: 'static', reason: 'reduced-motion', recommendedFps: 0 };
  }
  if (batterySaver && batteryState && batteryState.supported && !batteryState.charging) {
    if (batteryState.level <= 0.12) {
      return { tier: 'static', reason: 'battery-critical', recommendedFps: 0 };
    }
    if (batteryState.level <= 0.25) {
      return { tier: '2.5d', reason: 'battery-low', recommendedFps: 20 };
    }
  }
  if (sizePx <= 72) {
    return { tier: '2.5d', reason: 'small-size', recommendedFps: 30 };
  }
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const saveData = Boolean(nav && nav.connection && nav.connection.saveData);
  if (saveData) {
    return { tier: '2.5d', reason: 'save-data', recommendedFps: 24 };
  }
  const probe = probePipWebGLSupport();
  if (!probe.supported) {
    return { tier: '2.5d', reason: 'webgl-unavailable', recommendedFps: 30 };
  }
  if (probe.software) {
    return { tier: '2.5d', reason: 'software-gpu', recommendedFps: 30 };
  }
  if (readCachedPipWatchdogTier() === '2.5d') {
    return { tier: '2.5d', reason: 'watchdog', recommendedFps: 30 };
  }
  const isCoarse = Boolean(hasWin && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const mem = nav && typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cores = nav && typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const isWeakMobile = isCoarse && ((mem !== null && mem <= 4) || (cores !== null && cores <= 4));
  const isWeakDesktop = !isCoarse && ((mem !== null && mem <= 2) || (cores !== null && cores <= 2));
  if (isWeakMobile || isWeakDesktop) {
    return { tier: '2.5d', reason: 'low-hardware', recommendedFps: 30 };
  }
  return { tier: '3d', reason: 'auto-3d', recommendedFps: isCoarse ? 30 : 60 };
}

function subscribePipBattery(onUpdate) {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (!nav || typeof nav.getBattery !== 'function') {
    onUpdate({ supported: false, level: 1, charging: true });
    return () => {};
  }
  let disposed = false;
  let batteryRef = null;
  const emit = () => {
    if (disposed || !batteryRef) return;
    onUpdate({
      supported: true,
      level: typeof batteryRef.level === 'number' ? batteryRef.level : 1,
      charging: Boolean(batteryRef.charging),
    });
  };
  nav.getBattery().then(bat => {
    if (disposed || !bat) return;
    batteryRef = bat;
    emit();
    bat.addEventListener('levelchange', emit);
    bat.addEventListener('chargingchange', emit);
  }).catch(() => {
    if (!disposed) onUpdate({ supported: false, level: 1, charging: true });
  });
  return () => {
    disposed = true;
    if (batteryRef) {
      batteryRef.removeEventListener('levelchange', emit);
      batteryRef.removeEventListener('chargingchange', emit);
      batteryRef = null;
    }
  };
}

function triggerPipHaptic(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

// ============================================================================
// 11.6. PROFESSOR PIP GRADUATION CAP ACCESSORY & PENDULUM TASSEL PHYSICS
// Opt-in accessory ('grad-cap') — zero WebGL2 SDF shader cost, 1:1 3D-projected
// onto both WebGL2 and 2.5D renderers, with true 0% CPU settle!
// ============================================================================
class PipGradCapPhysics {
  constructor() {
    this.tasselAng = 0;
    this.tasselVel = 0;
    this.capHop = 0;
    this.capVel = 0;
    this._prevRoll = 0;
    this._prevYaw = 0;
    this._prevHovY = 0;
    this._hasPrev = false;
  }

  feedAccel(ax = 0, ay = 0) {
    this.tasselVel = clamp(this.tasselVel - ax * 0.00145, -7.5, 7.5);
    if (ay > 420) {
      this.triggerHop(clamp(ay / 1400, 0.35, 1.35));
    }
  }

  triggerHop(strength = 1.0) {
    const s = clamp(strength, 0.2, 1.6);
    this.capVel = Math.max(this.capVel, 145 * s);
    this.tasselVel = clamp(this.tasselVel + (this.tasselAng >= 0 ? 1.8 : -1.8) * s, -7.5, 7.5);
  }

  step(dtRaw, f) {
    const dt = clamp(dtRaw, 0.001, 0.05);
    if (this._hasPrev) {
      const dRoll = (f.roll - this._prevRoll) / dt;
      const dYaw = (f.yaw - this._prevYaw) / dt;
      const dHovY = (f.hovY - this._prevHovY) / dt;
      this.tasselVel += clamp(dRoll * 0.38 - dYaw * 0.16, -9, 9) * dt * 6;
      if (dHovY < -1.25 && this.capHop < 2) {
        this.capVel = Math.max(this.capVel, clamp(-dHovY * 32, 30, 110));
      }
    }
    this._prevRoll = f.roll;
    this._prevYaw = f.yaw;
    this._prevHovY = f.hovY;
    this._hasPrev = true;

    // Target equilibrium subtly compensates Pip's head roll so gravity keeps tassel vertical
    const targetAng = clamp(f.roll * 0.82, -0.52, 0.52);
    const accAng = -34.0 * Math.sin(this.tasselAng - targetAng) - 5.2 * this.tasselVel;
    this.tasselVel = clamp(this.tasselVel + accAng * dt, -8.5, 8.5);
    this.tasselAng = clamp(this.tasselAng + this.tasselVel * dt, -0.78, 0.78);

    // Cap-hop damped spring (bounces briefly on wall impact / jump and settles flush on crown)
    if (this.capHop > 0.01 || Math.abs(this.capVel) > 0.2) {
      const capAcc = -240.0 * this.capHop - 16.5 * this.capVel;
      this.capVel += capAcc * dt;
      this.capHop += this.capVel * dt;
      if (this.capHop < 0) {
        this.capHop = 0;
        this.capVel = Math.abs(this.capVel) > 22 ? -this.capVel * 0.22 : 0;
      }
      if (this.capHop > 28) {
        this.capHop = 28;
        this.capVel = Math.min(0, this.capVel);
      }
    } else {
      this.capHop = 0;
      this.capVel = 0;
    }
  }

  isSettled(f) {
    const targetAng = clamp((f ? f.roll : 0) * 0.82, -0.52, 0.52);
    return (
      Math.abs(this.tasselAng - targetAng) < 0.005 &&
      Math.abs(this.tasselVel) < 0.015 &&
      this.capHop < 0.08 &&
      Math.abs(this.capVel) < 0.4
    );
  }
}

function drawPipGradCap2D(ctx, W, H, f, skin, isDark, {
  capHopPx = 0,
  tasselAng = 0,
  hoistZero = false,
  lodPx = 120,
} = {}) {
  const s = skin.srgb;
  const u = W / 512;
  const yawS = Math.sin(clamp(f.yaw || 0, -0.75, 0.75));
  const pitS = Math.sin(clamp(f.pitch || 0, -0.45, 0.45));
  const roll = -(f.roll || 0);
  const cx = W * 0.5 + (hoistZero ? 0 : (f.hovX || 0) * W * 0.45);
  const cy = H * 0.5 - (hoistZero ? 0 : (f.hovY || 0) * H * 0.45);
  const sqX = f.sqX || 1;
  const sqY = f.sqY || 1;
  const compact = lodPx < 54;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.scale(sqX, sqY);

  // Anchor smoothly on Pip's upper titanium dome (tracks yaw/pitch/hop)
  const crownX = yawS * 12 * u;
  const crownY = -92 * u - pitS * 14 * u;
  const hopU = capHopPx * u;

  // Soft contact shadow sitting directly on Pip's head (fades gracefully while cap pops up)
  const shAlpha = clamp(0.62 - capHopPx * 0.022, 0.12, 0.62);
  ctx.fillStyle = `rgba(4, 7, 16, ${shAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(crownX, crownY + 5 * u, 68 * u, 12 * u, 0, 0, TAU);
  ctx.fill();

  ctx.translate(crownX, crownY - hopU);

  // Perspective scale of mortarboard diamond reacts subtly to head pitch
  const boardDepth = (32 + pitS * 10) * u;
  const boardW = 104 * u;
  const shiftX = yawS * 10 * u;

  // 1. Cylindrical skullcap hugging Pip's dome
  const baseGrad = ctx.createLinearGradient(-56 * u, -36 * u, 56 * u, 4 * u);
  baseGrad.addColorStop(0, isDark ? '#0f172a' : '#1e293b');
  baseGrad.addColorStop(0.35, isDark ? '#27344f' : '#334155');
  baseGrad.addColorStop(0.8, isDark ? '#111827' : '#1e293b');
  baseGrad.addColorStop(1, '#080b14');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.moveTo(-50 * u, -34 * u);
  ctx.lineTo(-55 * u, -2 * u);
  ctx.bezierCurveTo(-30 * u, 11 * u, 30 * u, 11 * u, 55 * u, -2 * u);
  ctx.lineTo(50 * u, -34 * u);
  ctx.closePath();
  ctx.fill();

  // Luminous trim band synced to Pip's active theme LED accent
  ctx.strokeStyle = s.ledMid;
  ctx.lineWidth = Math.max(1.4, 4.0 * u);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-53 * u, -5 * u);
  ctx.bezierCurveTo(-29 * u, 7 * u, 29 * u, 7 * u, 53 * u, -5 * u);
  ctx.stroke();

  // 2. Mortarboard underside lip (gives true 3D thickness)
  const midY = -48 * u;
  ctx.fillStyle = '#090e1c';
  ctx.beginPath();
  ctx.moveTo(shiftX, midY - boardDepth);
  ctx.lineTo(shiftX + boardW, midY);
  ctx.lineTo(shiftX + boardW, midY + 6 * u);
  ctx.lineTo(shiftX, midY + boardDepth + 6 * u);
  ctx.lineTo(shiftX - boardW, midY + 6 * u);
  ctx.lineTo(shiftX - boardW, midY);
  ctx.closePath();
  ctx.fill();

  // 3. Mortarboard top beveled face
  const topGrad = ctx.createLinearGradient(-boardW, midY - boardDepth, boardW, midY + boardDepth);
  topGrad.addColorStop(0, isDark ? '#3b4a68' : '#475569');
  topGrad.addColorStop(0.5, isDark ? '#182238' : '#1e293b');
  topGrad.addColorStop(1, '#0c1220');
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.moveTo(shiftX, midY - boardDepth);
  ctx.lineTo(shiftX + boardW, midY);
  ctx.lineTo(shiftX, midY + boardDepth);
  ctx.lineTo(shiftX - boardW, midY);
  ctx.closePath();
  ctx.fill();

  // Specular front V-bevel edge
  ctx.strokeStyle = s.cursorHi;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = Math.max(1.0, 2.4 * u);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(shiftX - boardW, midY);
  ctx.lineTo(shiftX, midY + boardDepth);
  ctx.lineTo(shiftX + boardW, midY);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  // 4. Center cap button + anchored cord + real swinging pendulum tassel
  const btnX = shiftX;
  const btnY = midY - 1 * u;
  const rimAnchorX = shiftX + boardW * 0.72;
  const rimAnchorY = midY + boardDepth * 0.28;

  // Cord anchored from center button to cap right edge (never drifts off cap!)
  ctx.strokeStyle = s.ledMid;
  ctx.lineWidth = Math.max(1.2, 4.0 * u);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(btnX, btnY);
  ctx.quadraticCurveTo(btnX + boardW * 0.42, btnY + boardDepth * 0.04, rimAnchorX, rimAnchorY);
  ctx.stroke();

  // Pendulum hanging portion pivoting cleanly around (rimAnchorX, rimAnchorY)
  if (!compact) {
    ctx.save();
    ctx.translate(rimAnchorX, rimAnchorY);
    ctx.rotate(tasselAng);

    const dropLen = 34 * u;
    ctx.strokeStyle = s.cursorHi;
    ctx.lineWidth = Math.max(1.2, 3.6 * u);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.sin(tasselAng) * -8 * u, dropLen * 0.5, 0, dropLen);
    ctx.stroke();

    // Tassel knot bead
    ctx.fillStyle = s.cursorHi;
    ctx.beginPath();
    ctx.arc(0, dropLen, 4.6 * u, 0, TAU);
    ctx.fill();

    // Flared luminous tassel plume
    const plGrad = ctx.createLinearGradient(0, dropLen, 0, dropLen + 24 * u);
    plGrad.addColorStop(0, s.cursorHi);
    plGrad.addColorStop(1, s.ledMid);
    ctx.fillStyle = plGrad;
    ctx.beginPath();
    ctx.moveTo(-3.6 * u, dropLen + 2 * u);
    ctx.lineTo(3.6 * u, dropLen + 2 * u);
    ctx.lineTo(8.5 * u, dropLen + 22 * u);
    ctx.quadraticCurveTo(0, dropLen + 27 * u, -8.5 * u, dropLen + 22 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Center button sits cleanly on top of cord start
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = s.cursorHi;
  ctx.lineWidth = Math.max(1.0, 2.0 * u);
  ctx.beginPath();
  ctx.ellipse(btnX, btnY, 8 * u, 5 * u, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// 12. <flx-pip> SHADOW-DOM WEB COMPONENT v3.1 (Adaptive 3D/2.5D + Battery + Touch!)
// ============================================================================
const SKIN_MAP = {
  'carbon-indigo': 0, '0': 0,
  'ceramic-pearl': 1, '1': 1,
  'ceramic-indigo': 2, '2': 2,
  'adaptive-carbon': 3, '3': 3,
  'adaptive-ceramic': 4, '4': 4,
};
const STATE_MAP = {
  idle: 0, curious: 1, celebrate: 2, teach: 3, think: 4, alert: 5,
  sleep: 6, tap: 7, greet: 8, logo: 9, scan: 10, dizzy: 11,
};

const BaseHTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class FlxPipElement extends BaseHTMLElement {
  static get observedAttributes() {
    return [
      'state', 'skin', 'theme', 'size', 'fps', 'mode', 'primary', 'secondary',
      'interactive', 'eye-track', 'sound', 'telemetry', 'renderer', 'reduced-motion',
      'look-around', 'battery-saver', 'touch-mode', 'accessory'
    ];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.rig = new PipRigController();
    this._ac = null;
    this._ro = null;
    this._io = null;
    this._unsubBattery = null;
    this._batteryState = { supported: false, level: 1, charging: true };
    this._activeTier = '3d';
    this._tierReason = 'auto-3d';
    this._watchdogFrames = 0;
    this._watchdogDone = false;
    this._emaDrawMs = 0;
    this._emaGapMs = 16.6;
    this._lastActiveDrawT = 0;
    this._visible = true;
    this._winFocused = (typeof document !== 'undefined' && typeof document.hasFocus === 'function') ? document.hasFocus() : true;
    this._rafId = 0;
    this._timerId = 0;
    this._lastT = performance.now();
    this._lastDrawT = 0;
    this._glRenderer = null;
    this._canvas2d = null;
    this._accCanvas = null;
    this._accCtx = null;
    this._lastAccHash = -1;
    this._capPhys = new PipGradCapPhysics();
    this._last2dHash = -1;
    this._skinKey = '';
    this._cachedSkin = null;
    this._cssSize = 180;
    this._rectCache = null;
    this._rectDirty = true;
    this._pendingPtr = null;
    this._dragging = false;
    this._dragOriginX = 0;
    this._dragOriginY = 0;
    this._activePid = -1;
    this._touch = null;
    this._touchHoldTimer = 0;
    this._lastTapAt = 0;
    this._glanceResetTimer = 0;
    this._fixedOverlay = null;
    this._fixedCtx = null;
    this._talkTimer = null;
  }

  get activeTier() { return this._activeTier; }
  get tierReason() { return this._tierReason; }
  get _sizePx()   { return Math.max(16, Number(this.getAttribute('size') || 180)); }
  get _skinId()   { const k = String(this.getAttribute('skin') || 'carbon-indigo').toLowerCase(); return SKIN_MAP[k] ?? 0; }
  get _batterySaver() { return this.getAttribute('battery-saver') !== 'false'; }
  get _touchMode() {
    const m = (this.getAttribute('touch-mode') || 'scroll-safe').toLowerCase();
    return m === 'free' ? 'free' : 'scroll-safe';
  }
  get _accessory() {
    const a = (this.getAttribute('accessory') || 'none').toLowerCase();
    return a === 'grad-cap' ? 'grad-cap' : 'none';
  }
  get _fpsCap()   {
    if (!this.hasAttribute('fps')) {
      const cap = this._resolveEffectiveCapability();
      return cap.recommendedFps;
    }
    const v = Number(this.getAttribute('fps'));
    return Number.isFinite(v) ? (v <= 0 ? 0 : clamp(v, 5, 60)) : 60;
  }
  get _isDark()   {
    const th = (this.getAttribute('theme') || 'dark').toLowerCase();
    if (th === 'light') return false;
    if (th === 'auto') return !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    return true;
  }
  get _primary()  { return this.getAttribute('primary') || '#10B981'; }
  get _secondary(){ return this.getAttribute('secondary') || '#38BDF8'; }
  get _interactive() { return this.hasAttribute('interactive') && this.getAttribute('interactive') !== 'false'; }
  get _eyeTrack() { return this.getAttribute('eye-track') !== 'false'; }

  _resolveEffectiveCapability() {
    const r = (this.getAttribute('renderer') || 'auto').toLowerCase();
    if (r === 'static') {
      return { tier: 'static', reason: 'manual', recommendedFps: 0 };
    }
    if (r === '2d' || r === 'canvas2d' || r === '2.5d') {
      if (this._batterySaver && this._batteryState.supported && !this._batteryState.charging && this._batteryState.level <= 0.12) {
        return { tier: 'static', reason: 'battery-critical', recommendedFps: 0 };
      }
      return { tier: '2.5d', reason: 'manual', recommendedFps: 30 };
    }
    if (r === 'webgl2' || r === '3d') {
      if (this._batterySaver && this._batteryState.supported && !this._batteryState.charging) {
        if (this._batteryState.level <= 0.12) return { tier: 'static', reason: 'battery-critical', recommendedFps: 0 };
        if (this._batteryState.level <= 0.25) return { tier: '2.5d', reason: 'battery-low', recommendedFps: 20 };
      }
      return { tier: '3d', reason: 'manual', recommendedFps: 60 };
    }
    return detectPipDeviceCapability({
      sizePx: this._cssSize || this._sizePx,
      batteryState: this._batteryState,
      batterySaver: this._batterySaver,
    });
  }

  _applyCapabilityDecision(forceRemount = false) {
    const cap = this._resolveEffectiveCapability();
    const prevTier = this._activeTier;
    const prevReason = this._tierReason;
    this._activeTier = cap.tier;
    this._tierReason = cap.reason;
    const wantGL = cap.tier === '3d';
    const hasGL = Boolean(this._glRenderer);
    if (forceRemount || wantGL !== hasGL || (!this._glRenderer && !this._canvas2d)) {
      this._mountRenderer(wantGL);
    } else if (this._glRenderer) {
      this._glRenderer.setCssSize(this._cssSize, this._cssSize);
    }
    this.rig.maxFps = cap.tier === 'static' ? 0 : this._fpsCap;
    if (prevTier !== this._activeTier || prevReason !== this._tierReason) {
      this.dispatchEvent(new CustomEvent('pip-tier-change', {
        detail: { tier: this._activeTier, reason: this._tierReason },
        bubbles: true, composed: true,
      }));
    }
  }

  _getSkin() {
    const key = `${this._skinId}|${this._isDark ? 1 : 0}|${this._primary}|${this._secondary}`;
    if (key !== this._skinKey) {
      this._skinKey = key;
      this._cachedSkin = resolveSkin(this._skinId, this._isDark, this._primary, this._secondary);
      this._last2dHash = -1;
      if (this._glRenderer) this._glRenderer.invalidateCache();
    }
    return this._cachedSkin;
  }

  _getCachedRect() {
    if (this._rectDirty || !this._rectCache) {
      this._rectCache = this.getBoundingClientRect();
      this._rectDirty = false;
    }
    return this._rectCache;
  }

  connectedCallback() {
    const sz = this._sizePx;
    this._cssSize = sz;
    const touchCss = this._touchMode === 'free' ? 'none' : 'pan-y';
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: inline-block; width: ${sz}px; height: ${sz}px; position: relative; vertical-align: middle; contain: layout style; -webkit-tap-highlight-color: transparent; }
        .wrap { width: 100%; height: 100%; position: relative; touch-action: ${touchCss}; outline: none; border-radius: 18px; will-change: transform; user-select: none; -webkit-user-select: none; }
        .wrap.interactive { cursor: grab; }
        .wrap.interactive:active { cursor: grabbing; }
        .wrap.is-touch-pull { touch-action: none; }
        .wrap:focus-visible { box-shadow: 0 0 0 2px #2DD4BF, 0 0 0 5px rgba(45,212,191,0.28); }
        canvas { display: block; width: 100%; height: 100%; }
      </style>
      <div class="wrap" part="wrap"></div>
    `;
    this._wrap = this.shadowRoot.querySelector('.wrap');
    this._applyCapabilityDecision(true);
    this._syncAttrs();
    this._bindEvents();
    this._syncBatterySubscription();
    this.wake();
  }

  disconnectedCallback() {
    this._stopTalk();
    this._clearTouchHold();
    this._clearGlanceTimer();
    this._removeFixedOverlay();
    this._cancelSchedule();
    if (this._unsubBattery) { this._unsubBattery(); this._unsubBattery = null; }
    if (this._ac) { this._ac.abort(); this._ac = null; }
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    if (this._io) { this._io.disconnect(); this._io = null; }
    if (this._glRenderer) { this._glRenderer.destroy(); this._glRenderer = null; }
    this._canvas2d = null;
    this._accCanvas = null;
    this._accCtx = null;
  }

  _syncBatterySubscription() {
    if (this._unsubBattery) { this._unsubBattery(); this._unsubBattery = null; }
    if (!this._batterySaver || !this.isConnected) return;
    this._unsubBattery = subscribePipBattery(state => {
      this._batteryState = state;
      if (!this._wrap) return;
      this._applyCapabilityDecision(false);
      this.wake();
    });
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal || !this._wrap) return;
    if (name === 'size' || name === 'renderer' || name === 'battery-saver') {
      const sz = this._sizePx;
      this._cssSize = sz;
      this.style.width = `${sz}px`;
      this.style.height = `${sz}px`;
      if (name === 'renderer') {
        this._watchdogFrames = 0;
        this._watchdogDone = false;
      }
      if (name === 'battery-saver') this._syncBatterySubscription();
      this._applyCapabilityDecision(false);
      this._rectDirty = true;
    }
    if (name === 'touch-mode' && this._wrap) {
      this._wrap.style.touchAction = this._touchMode === 'free' ? 'none' : 'pan-y';
    }
    if (name === 'accessory' && this._wrap) {
      this._syncAccessoryLayer();
    }
    if (name === 'eye-track' && !this._eyeTrack) {
      this._pendingPtr = null;
    }
    this._syncAttrs();
    this.wake();
  }

  _cancelSchedule() {
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = 0; }
    if (this._timerId) { clearTimeout(this._timerId); this._timerId = 0; }
  }

  _clearTouchHold() {
    if (this._touchHoldTimer) { clearTimeout(this._touchHoldTimer); this._touchHoldTimer = 0; }
  }

  _clearGlanceTimer() {
    if (this._glanceResetTimer) { clearTimeout(this._glanceResetTimer); this._glanceResetTimer = 0; }
  }

  _mountRenderer(wantGL) {
    if (this._glRenderer) { this._glRenderer.destroy(); this._glRenderer = null; }
    this._wrap.innerHTML = '';
    this._canvas2d = null; this._last2dHash = -1;
    this._accCanvas = null; this._accCtx = null; this._lastAccHash = -1;
    this._watchdogFrames = 0;
    this._lastActiveDrawT = 0;
    if (wantGL) {
      const glr = new PipWebGL2Renderer(this._wrap);
      glr.setCssSize(this._cssSize, this._cssSize);
      if (glr.ok) {
        this._glRenderer = glr;
        this._syncAccessoryLayer();
        return;
      }
      glr.destroy();
      this._wrap.innerHTML = '';
      this._activeTier = '2.5d';
      this._tierReason = 'webgl-unavailable';
    }
    const c = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    c.width = Math.max(32, Math.round(this._cssSize * dpr));
    c.height = Math.max(32, Math.round(this._cssSize * dpr));
    this._wrap.appendChild(c);
    this._canvas2d = c;
    this._syncAccessoryLayer();
  }

  _syncAccessoryLayer() {
    if (!this._wrap) return;
    // WebGL2 3D renders the True 3D SDF Graduation Cap directly inside FRAG_SRC (zero 2D overlay canvas!)
    if (this._accessory === 'none' || this._glRenderer) {
      if (this._accCanvas) {
        this._accCanvas.remove();
        this._accCanvas = null;
        this._accCtx = null;
        this._lastAccHash = -1;
      }
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const px = Math.max(64, Math.round(this._cssSize * dpr));
    if (!this._accCanvas) {
      const ac = document.createElement('canvas');
      ac.className = 'acc-layer';
      ac.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;';
      this._wrap.appendChild(ac);
      this._accCanvas = ac;
      this._accCtx = ac.getContext('2d');
    }
    if (this._accCanvas.width !== px || this._accCanvas.height !== px) {
      this._accCanvas.width = px;
      this._accCanvas.height = px;
      this._lastAccHash = -1;
    }
  }

  _syncAttrs() {
    if (!this._wrap) return;
    const inter = this._interactive;
    this._wrap.classList.toggle('interactive', inter);
    if (inter) {
      this._wrap.setAttribute('tabindex', '0');
      this._wrap.setAttribute('role', 'button');
      if (!this._wrap.hasAttribute('aria-label')) this._wrap.setAttribute('aria-label', 'Pip Interactive Mascot');
    } else {
      this._wrap.removeAttribute('tabindex');
      this._wrap.removeAttribute('role');
    }
    this.rig.maxFps = this._activeTier === 'static' ? 0 : this._fpsCap;
    if (this.hasAttribute('state')) {
      const sName = String(this.getAttribute('state')).toLowerCase();
      const id = STATE_MAP[sName] ?? Number(sName);
      if (Number.isInteger(id) && id >= 0 && id < STATE_NAMES.length && id !== this.rig.state) this.rig.setState(id);
    }
    this.rig.telemetryMode = (this.getAttribute('telemetry') === 'wave') ? 1 : 0;
    if (this.hasAttribute('reduced-motion')) this.rig.reducedMotion = this.getAttribute('reduced-motion') !== 'false';
    if (this.hasAttribute('look-around')) this.rig.lookAroundEnabled = this.getAttribute('look-around') !== 'false';
    if (this.hasAttribute('sound')) pipAudio.enabled = this.getAttribute('sound') !== 'false';
  }

  _bindEvents() {
    if (this._ac) this._ac.abort();
    this._ac = new AbortController();
    const sig = this._ac.signal;

    this.rig.drag.onReaction = msg => {
      this.dispatchEvent(new CustomEvent('pip-reaction', { detail: { message: msg, state: STATE_NAMES[this.rig.state] }, bubbles: true, composed: true }));
    };

    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(() => {
        const w = this.clientWidth || this._sizePx;
        this._cssSize = w; this._rectDirty = true;
        if (this._glRenderer) this._glRenderer.setCssSize(w, w);
        else if (this._canvas2d) {
          const px = Math.max(32, Math.round(w * Math.min(window.devicePixelRatio || 1, 1.5)));
          if (this._canvas2d.width !== px) { this._canvas2d.width = px; this._canvas2d.height = px; this._last2dHash = -1; }
        }
        this._syncAccessoryLayer();
        this.wake();
      });
      this._ro.observe(this);
    }

    if (window.IntersectionObserver) {
      this._io = new IntersectionObserver(entries => {
        this._visible = entries[0] ? entries[0].isIntersecting : true;
        if (this._visible) { this._rectDirty = true; this.wake(); }
        else this._cancelSchedule();
      }, { threshold: 0.01 });
      this._io.observe(this);
    }

    window.addEventListener('scroll', () => { this._rectDirty = true; }, { passive: true, signal: sig });
    window.addEventListener('resize', () => { this._rectDirty = true; }, { passive: true, signal: sig });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this._finishPull(); this._resetTouch(); this._cancelSchedule(); }
      else {
        this._winFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
        this._rectDirty = true;
        if (this._winFocused) this.wake();
      }
    }, { signal: sig });

    // Ambient touch glance: tapping anywhere on screen makes Pip curiously look toward the tap!
    window.addEventListener('pointerdown', e => {
      if ((!this._interactive && !this._eyeTrack) || !this._visible || !this._winFocused || e.pointerType !== 'touch' || this.rig.maxFps <= 0 || this.rig.state === 9) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(this._wrap)) return;
      const r = this._getCachedRect();
      this.triggerGlance(e.clientX - (r.left + r.width * 0.5), e.clientY - (r.top + r.height * 0.5), 1350);
    }, { passive: true, signal: sig });

    window.addEventListener('pointermove', e => {
      if (!this._visible || this.rig.state === 9) return;
      if (!this._winFocused) {
        if (typeof document.hasFocus === 'function' && !document.hasFocus()) return;
        this._winFocused = true;
      }
      if (e.pointerType === 'touch') {
        if (this._interactive) this._handleTouchMove(e);
        return;
      }
      if (this._dragging) {
        const r = this._getCachedRect();
        const brokeFree = this.rig.updateElasticPull(e.clientX - this._dragOriginX, e.clientY - this._dragOriginY, r.left + r.width * 0.5, r.top + r.height * 0.5);
        if (brokeFree) {
          this._dragging = false;
          try { this._wrap.releasePointerCapture(e.pointerId); } catch (_) {}
          this.dispatchEvent(new CustomEvent('pip-reject', { bubbles: true, composed: true }));
        }
        this.wake();
        return;
      }
      if ((!this._interactive && !this._eyeTrack) || this.rig.maxFps <= 0) return;
      this._pendingPtr = { x: e.clientX, y: e.clientY };
      if (this.rig.state === 6 && this._eyeTrack) {
        this.rig.wake();
      }
      if (this.rig.state !== 6) this.wake();
    }, { passive: true, signal: sig });

    this._wrap.addEventListener('pointerdown', e => {
      if (!this._interactive) return;
      if (e.pointerType === 'touch') {
        this._handleTouchDown(e);
        return;
      }
      if (e.button !== 0) return;
      this._rectDirty = true;
      this._dragging = true; this._activePid = e.pointerId;
      this._dragOriginX = e.clientX; this._dragOriginY = e.clientY;
      try { this._wrap.setPointerCapture(e.pointerId); } catch (_) {}
      this.rig.beginElasticPull();
      this.wake();
    }, { signal: sig });

    this._wrap.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') { this._handleTouchEnd(e, false); return; }
      this._finishPull(e);
    }, { signal: sig });
    this._wrap.addEventListener('pointercancel', e => {
      if (e.pointerType === 'touch') { this._handleTouchEnd(e, true); return; }
      this._finishPull(e);
    }, { signal: sig });
    this._wrap.addEventListener('wheel', e => { if (this._interactive || this._eyeTrack) { this.rig.onWheel(e.deltaY); this.wake(); } }, { passive: true, signal: sig });
    window.addEventListener('blur', () => {
      this._winFocused = false;
      this._finishPull();
      this._resetTouch();
      this.rig.onPointerLeave();
      this._cancelSchedule();
    }, { signal: sig });
    window.addEventListener('focus', () => {
      this._winFocused = true;
      this._rectDirty = true;
      if (!document.hidden && this._visible) this.wake();
    }, { signal: sig });
    document.addEventListener('mouseleave', () => this.rig.onPointerLeave(), { signal: sig });

    this._wrap.addEventListener('keydown', e => {
      if (!this._interactive) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.rig.wake(); this.rig.setState(7); this.wake();
        this.dispatchEvent(new CustomEvent('pip-poke', { bubbles: true, composed: true }));
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        this.rig.wake();
        const dx = e.key === 'ArrowLeft' ? -220 : (e.key === 'ArrowRight' ? 220 : 0);
        const dy = e.key === 'ArrowUp' ? -180 : (e.key === 'ArrowDown' ? 180 : 0);
        this.rig.onPointer(dx, dy, true);
        this.wake();
      }
    }, { signal: sig });
  }

  _resetTouch() {
    this._clearTouchHold();
    this._touch = null;
    if (this._wrap) this._wrap.classList.remove('is-touch-pull');
  }

  _handleTouchDown(e) {
    this._rectDirty = true;
    this._clearTouchHold();
    const r = this._getCachedRect();
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    this.rig.wake();
    this.rig.onPointer(e.clientX - cx, e.clientY - cy, true);
    this.wake();

    if (this._touchMode === 'free') {
      this._dragging = true; this._activePid = e.pointerId;
      this._dragOriginX = e.clientX; this._dragOriginY = e.clientY;
      try { this._wrap.setPointerCapture(e.pointerId); } catch (_) {}
      this.rig.beginElasticPull();
      return;
    }

    this._touch = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      rubAccum: 0,
      petTriggered: false,
      mode: 'pending',
    };

    // Deliberate 380ms hold unlocks elastic tug-of-war without ever blocking casual page scrolling
    this._touchHoldTimer = setTimeout(() => {
      this._touchHoldTimer = 0;
      if (!this._touch || this._touch.mode !== 'pending') return;
      this._touch.mode = 'pull';
      this._dragging = true;
      this._activePid = this._touch.id;
      this._dragOriginX = this._touch.startX;
      this._dragOriginY = this._touch.startY;
      this._wrap.classList.add('is-touch-pull');
      try { this._wrap.setPointerCapture(this._touch.id); } catch (_) {}
      this.rig.beginElasticPull();
      triggerPipHaptic(14);
      this.wake();
    }, 380);
  }

  _handleTouchMove(e) {
    if (this._dragging && e.pointerId === this._activePid) {
      const r = this._getCachedRect();
      const brokeFree = this.rig.updateElasticPull(
        e.clientX - this._dragOriginX,
        e.clientY - this._dragOriginY,
        r.left + r.width * 0.5,
        r.top + r.height * 0.5
      );
      if (brokeFree) {
        this._dragging = false;
        this._resetTouch();
        try { this._wrap.releasePointerCapture(e.pointerId); } catch (_) {}
        triggerPipHaptic([12, 30, 18]);
        this.dispatchEvent(new CustomEvent('pip-reject', { bubbles: true, composed: true }));
      }
      this.wake();
      return;
    }

    const t = this._touch;
    if (!t || t.id !== e.pointerId || t.mode === 'scroll') return;

    const dx = e.clientX - t.startX;
    const dy = e.clientY - t.startY;
    if (t.mode === 'pending') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        t.mode = 'scroll';
        this._clearTouchHold();
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy) * 1.15) {
        t.mode = 'pet';
        this._clearTouchHold();
      }
    }

    if (t.mode === 'pet') {
      const stepDx = Math.abs(e.clientX - t.lastX);
      t.lastX = e.clientX;
      t.rubAccum += stepDx;
      const r = this._getCachedRect();
      this.rig.onPointer(e.clientX - (r.left + r.width * 0.5), e.clientY - (r.top + r.height * 0.5), true);
      if (t.rubAccum > 76 && !t.petTriggered) {
        t.petTriggered = true;
        this.rig.triggerGiggle();
        triggerPipHaptic([8, 35, 10]);
        this.dispatchEvent(new CustomEvent('pip-pet', { bubbles: true, composed: true }));
      }
      this.wake();
    }
  }

  _handleTouchEnd(e, cancelled) {
    if (this._dragging) {
      this._finishPull(e);
      this._resetTouch();
      return;
    }
    const t = this._touch;
    this._resetTouch();
    if (!t || cancelled) {
      this.rig.onPointerLeave();
      return;
    }
    if (t.mode === 'pending') {
      const now = performance.now();
      const isDouble = (now - this._lastTapAt) < 320;
      this._lastTapAt = isDouble ? 0 : now;
      this.rig.wake();
      if (isDouble) {
        this.rig.setState(2); // celebrate!
        this._capPhys.triggerHop(1.1);
        triggerPipHaptic([10, 40, 16]);
        this.dispatchEvent(new CustomEvent('pip-double-tap', { bubbles: true, composed: true }));
      } else {
        this.rig.setState(7); // playful hop + blink!
        this.rig.hopY.impulse(0.95);
        this.rig.sqX.impulse(0.9);
        this.rig.sqY.impulse(-0.7);
        this._capPhys.triggerHop(0.75);
        triggerPipHaptic(10);
        this.dispatchEvent(new CustomEvent('pip-tap', { bubbles: true, composed: true }));
        this.dispatchEvent(new CustomEvent('pip-poke', { bubbles: true, composed: true }));
      }
      this.wake();
    }
    this._clearGlanceTimer();
    this._glanceResetTimer = setTimeout(() => {
      this._glanceResetTimer = 0;
      this.rig.onPointerLeave();
      this.wake();
    }, 900);
  }

  _finishPull(e) {
    if (!this._dragging) return;
    this._dragging = false;
    if (this._wrap) this._wrap.classList.remove('is-touch-pull');
    if (this._activePid >= 0) {
      try { this._wrap.releasePointerCapture(this._activePid); } catch (_) {}
      this._activePid = -1;
    }
    const r = this._getCachedRect();
    const prevState = this.rig.state;
    this.rig.releaseElasticPull(r.left + r.width * 0.5, r.top + r.height * 0.5);
    if (this.rig.state === 7 && prevState !== 7) this.dispatchEvent(new CustomEvent('pip-poke', { bubbles: true, composed: true }));
    if (e && e.pointerType === 'touch') this.rig.onPointerLeave();
    this.wake();
  }

  _ensureFixedOverlay() {
    if (this._fixedOverlay) return;
    const c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;';
    document.body.appendChild(c);
    this._fixedOverlay = c; this._fixedCtx = c.getContext('2d');
  }
  _removeFixedOverlay() {
    if (this._fixedOverlay) { this._fixedOverlay.remove(); this._fixedOverlay = null; this._fixedCtx = null; }
  }
  _stopTalk() {
    if (this._talkTimer) { clearInterval(this._talkTimer); this._talkTimer = null; }
    this.rig.talk.active = false; this.rig.talk.amp = 0;
  }

  setState(nameOrId) {
    this._stopTalk();
    const id = typeof nameOrId === 'number' ? nameOrId : (STATE_MAP[String(nameOrId).toLowerCase()] ?? 0);
    this.rig.setState(id);
    this.wake();
  }
  wake() {
    if (document.hidden || !this._winFocused || !this._visible || !this.isConnected) return;
    if (!this._rafId && !this._timerId) {
      this._lastT = performance.now();
      this._lastDrawT = 0;
      this._rafId = requestAnimationFrame(t => this._tick(t));
    }
  }
  sleep() { this.setState('sleep'); }
  triggerBonk(nx = -1, ny = 0) { this.rig.triggerBonk(nx, ny); this._capPhys.triggerHop(1.25); this.wake(); }
  triggerDizzy() { this.rig.triggerDizzy(); this._capPhys.triggerHop(0.9); this.wake(); }
  triggerGiggle() { this.rig.triggerGiggle(); this._capPhys.triggerHop(0.65); this.wake(); }
  triggerCelebrate() { this.setState('celebrate'); this._capPhys.triggerHop(1.0); }
  triggerCapHop(strength = 1.0) { this._capPhys.triggerHop(strength); this.wake(); }
  feedAccel(ax = 0, ay = 0) {
    if (this._accessory === 'none' || this.rig.maxFps <= 0) return;
    this._capPhys.feedAccel(ax, ay);
    this.wake();
  }
  retestCapability() {
    clearCachedPipWatchdogTier();
    this._watchdogFrames = 0;
    this._watchdogDone = false;
    this._applyCapabilityDecision(true);
    this.wake();
  }
  triggerGlance(dx, dy, durationMs = 1400) {
    if (this.rig.maxFps <= 0 || this.rig.state === 9) return;
    this.rig.wake();
    this.rig.onPointer(dx, dy, true);
    this.wake();
    this._clearGlanceTimer();
    this._glanceResetTimer = setTimeout(() => {
      this._glanceResetTimer = 0;
      this.rig.onPointerLeave();
      this.wake();
    }, clamp(durationMs, 300, 4000));
  }
  nudgeFlight(vx = 0, vy = 0) {
    if (this.rig.maxFps <= 0 || this.rig.reducedMotion) return;
    this.rig.wake();
    this.rig.extraRollRad = clamp(-vx * 0.00024 + vy * 0.00010, -0.26, 0.26);
    this._capPhys.feedAccel(vx * 1.4, vy * 0.5);
    if (Math.abs(vy) > 40 || Math.abs(vx) > 40) {
      this.rig.onPointer(clamp(vx * 0.45, -240, 240), clamp(vy * 0.45, -220, 220), true);
    }
    this.wake();
  }
  reactScroll(deltaY) {
    if (this.rig.maxFps <= 0 || this.rig.state === 9) return;
    this.rig.onWheel(deltaY);
    this.wake();
  }
  exportSvg(opts = {}) {
    return generatePipBrandSvg(this._skinId, { isDark: this._isDark, primary: this._primary, secondary: this._secondary, ...opts });
  }
  exportPng(size = 512, opts = {}) {
    return renderPipBrandPng(this._skinId, { size, isDark: this._isDark, primary: this._primary, secondary: this._secondary, ...opts });
  }
  pointTo(targetElOrSelector) {
    const el = typeof targetElOrSelector === 'string' ? document.querySelector(targetElOrSelector) : targetElOrSelector;
    if (!el) return false;
    this._stopTalk();
    this._rectDirty = true;
    const r = this._getCachedRect();
    const br = el.getBoundingClientRect();
    const pCur = projectPoint3D(this.rig.curX.val, this.rig.curY.val, this.rig.curZ.val, r.left + r.width * 0.5, r.top + r.height * 0.5, this._cssSize * 0.5);
    this._ensureFixedOverlay();
    this.rig.startTeachPoint(pCur.x, pCur.y, br.left + br.width * 0.5, br.top + br.height * 0.5, el);
    this.wake();
    return true;
  }
  say(text, { onStep, autoPointTo } = {}) {
    this._stopTalk();
    const line = String(text || '');
    let i = 0;
    this.rig.setState(0, { keepTalk: true });
    this.rig.talk.active = true; this.rig.talk.amp = 0.8;
    this.wake();
    this._talkTimer = setInterval(() => {
      if (!this.rig.talk.active) { this._stopTalk(); return; }
      i += 2;
      if (onStep) onStep(line.slice(0, i));
      const ch = line[Math.min(i, line.length - 1)] || ' ';
      this.rig.talk.amp = (ch === ' ' || ch === '،' || ch === '.') ? 0.18 : (0.55 + Math.random() * 0.45);
      if (i >= line.length) {
        this._stopTalk();
        if (autoPointTo) this.pointTo(autoPointTo);
      }
    }, 52);
  }

  _checkWatchdog(now, drawElapsedMs, effectiveCap) {
    if (this._watchdogDone || (this.getAttribute('renderer') || 'auto').toLowerCase() !== 'auto') return;
    if (this.rig.powerStage > 0) return;
    const gap = this._lastActiveDrawT > 0 ? (now - this._lastActiveDrawT) : 16.6;
    this._lastActiveDrawT = now;
    if (gap > 250) return; // ignore idle wake gap
    this._watchdogFrames++;
    const a = this._watchdogFrames === 1 ? 1.0 : 0.22;
    this._emaDrawMs = this._emaDrawMs * (1 - a) + drawElapsedMs * a;
    this._emaGapMs = this._emaGapMs * (1 - a) + gap * a;

    if (this._watchdogFrames >= 10) {
      const slowCpu = this._emaDrawMs > 18;
      const slowFps = effectiveCap >= 28 && this._emaGapMs > 46;
      if (slowCpu || slowFps) {
        this._watchdogDone = true;
        saveCachedPipWatchdogTier('2.5d');
        this._activeTier = '2.5d';
        this._tierReason = 'watchdog';
        this._mountRenderer(false);
        this.dispatchEvent(new CustomEvent('pip-tier-change', {
          detail: { tier: '2.5d', reason: 'watchdog' },
          bubbles: true, composed: true,
        }));
        return;
      }
      if (this._watchdogFrames >= 28) {
        this._watchdogDone = true;
      }
    }
  }

  _scheduleNext(now, lastFrame = null) {
    if (document.hidden || !this._winFocused || !this._visible || !this.isConnected) return;
    const capSettled = this._accessory === 'none' || this._capPhys.isSettled(lastFrame);
    if (this.rig.isFullyIdle() && capSettled) return;
    let targetFps = this.rig.maxFps <= 0 ? 15 : this.rig.maxFps;
    if (this.rig.powerStage === 1 && !this.rig.drag.active && this.rig.drag.rejectStage === 0) {
      targetFps = Math.min(targetFps, 20);
    }
    const minInterval = 1000 / targetFps;
    if (targetFps <= 30) {
      const wait = Math.max(4, minInterval - (performance.now() - now));
      this._timerId = setTimeout(() => {
        this._timerId = 0;
        if (!document.hidden && this._winFocused && this._visible && this.isConnected) {
          this._rafId = requestAnimationFrame(t => this._tick(t));
        }
      }, wait);
    } else {
      this._rafId = requestAnimationFrame(t => this._tick(t));
    }
  }

  _tick(now) {
    this._rafId = 0;
    if (document.hidden || !this._winFocused || !this._visible || !this.isConnected) return;

    const capFps = this.rig.maxFps <= 0 ? 15 : this.rig.maxFps;
    if (this._lastDrawT > 0 && capFps < 120 && (now - this._lastDrawT) < (1000 / capFps - 1.4)) {
      this._rafId = requestAnimationFrame(t => this._tick(t));
      return;
    }

    if (this._pendingPtr) {
      const r = this.getBoundingClientRect();
      this._rectCache = r;
      this._rectDirty = false;
      this.rig.onPointer(this._pendingPtr.x - (r.left + r.width * 0.5), this._pendingPtr.y - (r.top + r.height * 0.5), true);
      this._pendingPtr = null;
    }

    const dt = clamp((now - this._lastT) * 0.001, 0.001, 0.080);
    this._lastT = now;
    this._lastDrawT = now;

    // Smoothly decay transient flight banking roll back to neutral
    if (Math.abs(this.rig.extraRollRad) > 0.001) {
      this.rig.extraRollRad *= Math.exp(-8.5 * dt);
      if (Math.abs(this.rig.extraRollRad) <= 0.001) this.rig.extraRollRad = 0;
    }

    const r = this._fixedOverlay ? this._getCachedRect() : null;
    const stageCx = r ? (r.left + r.width * 0.5) : this._cssSize * 0.5;
    const stageCy = r ? (r.top + r.height * 0.5) : this._cssSize * 0.5;
    const f = this.rig.step(dt, stageCx, stageCy, this._cssSize * 0.5);

    const skin = this._getSkin();
    const isDark = this._isDark;
    const hasCap = this._accessory === 'grad-cap';
    if (hasCap && this.rig.maxFps > 0 && !this.rig.reducedMotion) {
      this._capPhys.step(dt, f);
    }
    f.capEnabled = hasCap ? 1 : 0;
    f.capHop = hasCap ? clamp(this._capPhys.capHop / 256, 0, 0.12) : 0;
    f.tasselAng = hasCap ? this._capPhys.tasselAng : 0;

    let bobX = 0, bobY = 0;
    let hoistZero = false;
    if (this._glRenderer) {
      const dens = (this.rig.drag.active || this.rig.drag.rejectStage === 1) ? 0.80 : 1.0;
      const tDraw0 = performance.now();
      const res = this._glRenderer.draw(f, skin, isDark, { densityScale: dens, hoistHover: true });
      const drawElapsed = performance.now() - tDraw0;
      bobX = res.bobPxX; bobY = res.bobPxY;
      hoistZero = Math.abs(f.hovX) < 0.10 && Math.abs(f.hovY) < 0.10;
      if (res.drawn) this._checkWatchdog(now, drawElapsed, capFps);
    } else if (this._canvas2d) {
      const h2d = hashPip3DPose(f, skin, isDark, this._canvas2d.width);
      if (h2d !== this._last2dHash) {
        this._last2dHash = h2d;
        drawPipTier1_25D(this._canvas2d, f, skin, isDark, this._cssSize, this.rig.state === 9 || this._cssSize <= 40);
      }
    }

    // 2D Cap overlay only runs on Tier-1 2.5D Canvas2D (WebGL2 3D draws it natively in 3D SDF!)
    if (hasCap && !this._glRenderer && this._accCanvas && this._accCtx) {
      const qHop = Math.round(this._capPhys.capHop * 4);
      const qTas = Math.round(this._capPhys.tasselAng * 120);
      const accHash = hashPip3DPose(f, skin, isDark, this._accCanvas.width) ^ (qHop * 2654435761) ^ (qTas * 1597334677);
      if (accHash !== this._lastAccHash) {
        this._lastAccHash = accHash;
        const ac = this._accCanvas;
        this._accCtx.clearRect(0, 0, ac.width, ac.height);
        drawPipGradCap2D(this._accCtx, ac.width, ac.height, f, skin, isDark, {
          capHopPx: this._capPhys.capHop,
          tasselAng: this._capPhys.tasselAng,
          hoistZero,
          lodPx: this._cssSize,
        });
      }
    }

    const tx = f.dragOffX + bobX, ty = f.dragOffY + bobY;
    this._wrap.style.transform = (Math.abs(tx) > 0.05 || Math.abs(ty) > 0.05) ? `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)` : '';

    if (this._fixedOverlay) {
      const alive = (this.rig.teach.active && this.rig.teach.overlayAlpha > 0.01) || (this.rig.teach.rippleT >= 0);
      if (!alive && !this.rig.teach.active) {
        this._removeFixedOverlay();
      } else {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
        if (this._fixedOverlay.width !== w || this._fixedOverlay.height !== h) { this._fixedOverlay.width = w; this._fixedOverlay.height = h; }
        const ctx = this._fixedCtx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        if (this.rig.teach.rippleT >= 0) {
          const rt = this.rig.teach.rippleT;
          ctx.beginPath(); ctx.arc(this.rig.teach.rx, this.rig.teach.ry, 5 + rt * 34, 0, TAU);
          ctx.lineWidth = 2.8 * (1 - rt);
          ctx.strokeStyle = isDark ? `rgba(45, 212, 191, ${(1 - rt) * 0.95})` : `rgba(15, 118, 110, ${(1 - rt) * 0.92})`;
          ctx.stroke();
        }
        if (this.rig.teach.active && this.rig.teach.overlayAlpha > 0.01) {
          drawCursorVector2D(ctx, this.rig.teach.bx, this.rig.teach.by, this.rig.teach.scale * 0.85, this.rig.teach.rot, skin.srgb, this.rig.teach.overlayAlpha);
        }
      }
    }

    this._scheduleNext(now, f);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('flx-pip')) {
  customElements.define('flx-pip', FlxPipElement);
}

export {
  PipExactSpring, PipRigController, PipWebGL2Renderer, PipPlaygroundController,
  PipAudioEngine, resolveSkin, hashPip3DPose, drawPipTier1_25D, drawCursorVector2D,
  drawPipHoloSketch2D, getPipCursorRoleLayout, drawPipRoleBackProps2D, drawPipRoleFrontProps2D,
  generatePipBrandSvg, renderPipBrandPng, PipGradCapPhysics, drawPipGradCap2D,
  probePipWebGLSupport, detectPipDeviceCapability, subscribePipBattery, clearCachedPipWatchdogTier,
  EYE_PRESETS, EYE_PRESET_NAMES, STATE_NAMES, SKIN_NAMES, PIP_CURSOR_ROLES
};
