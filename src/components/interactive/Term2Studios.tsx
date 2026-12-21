// ==============================================================================
// المنصة التعليمية الموحدة — استوديوهات الفصل الثاني التفاعلية (CG · COMP · MAD)
// Pure React + SVG/CSS · Zero Emojis · Western Digits · Clean Modular Helpers
// ==============================================================================

import { useMemo, useState } from "react";

interface GridPoint {
  step: number;
  x: number;
  y: number;
  rawX?: string;
  rawY?: string;
  pk?: number;
}

function computeDdaLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) {
    return [{ step: 0, x: x0, y: y0, rawX: String(x0), rawY: String(y0) }];
  }
  const xInc = dx / steps;
  const yInc = dy / steps;
  const pts: GridPoint[] = [];
  let x = x0;
  let y = y0;
  for (let k = 0; k <= steps; k++) {
    pts.push({
      step: k,
      x: Math.round(x),
      y: Math.round(y),
      rawX: x.toFixed(2),
      rawY: y.toFixed(2)
    });
    x += xInc;
    y += yInc;
  }
  return pts;
}

function computeBresenhamLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const pts: GridPoint[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  const steep = dy > dx;
  let x = x0;
  let y = y0;
  let p = steep ? 2 * dx - dy : 2 * dy - dx;
  const steps = Math.max(dx, dy);

  for (let k = 0; k <= steps; k++) {
    pts.push({ step: k, x, y, pk: p });
    if (k === steps) break;
    if (!steep) {
      x += sx;
      if (p < 0) {
        p += 2 * dy;
      } else {
        y += sy;
        p += 2 * dy - 2 * dx;
      }
    } else {
      y += sy;
      if (p < 0) {
        p += 2 * dx;
      } else {
        x += sx;
        p += 2 * dx - 2 * dy;
      }
    }
  }
  return pts;
}

const CG_PRESETS = [
  { label: "ميل خفيف (2,2)->(10,6)", x0: 2, y0: 2, x1: 10, y1: 6 },
  { label: "ميل حاد (2,1)->(6,9)", x0: 2, y0: 1, x1: 6, y1: 9 },
  { label: "قطري 45° (1,1)->(9,9)", x0: 1, y0: 1, x1: 9, y1: 9 },
  { label: "هابط (1,8)->(10,3)", x0: 1, y0: 8, x1: 10, y1: 3 }
];

export function CgLineRasterStudio() {
  const [x0, setX0] = useState(2);
  const [y0, setY0] = useState(2);
  const [x1, setX1] = useState(10);
  const [y1, setY1] = useState(6);
  const [algo, setAlgo] = useState<"both" | "dda" | "bresenham">("both");

  const ddaPts = useMemo(() => computeDdaLine(x0, y0, x1, y1), [x0, y0, x1, y1]);
  const bresPts = useMemo(() => computeBresenhamLine(x0, y0, x1, y1), [x0, y0, x1, y1]);

  const ddaSet = useMemo(() => new Set(ddaPts.map((p) => `${p.x},${p.y}`)), [ddaPts]);
  const bresSet = useMemo(() => new Set(bresPts.map((p) => `${p.x},${p.y}`)), [bresPts]);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const slopeStr = dx === 0 ? "inf" : ((y1 - y0) / (x1 - x0)).toFixed(2);
  const p0Init = dy <= dx ? 2 * dy - dx : 2 * dx - dy;

  const cols = 13;
  const rows = 11;
  const cell = 24;

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {CG_PRESETS.map((pr) => (
          <button
            key={pr.label}
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setX0(pr.x0);
              setY0(pr.y0);
              setX1(pr.x1);
              setY1(pr.y1);
            }}
          >
            {pr.label}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10, marginBottom: 12 }}>
        {[
          { label: "x0", val: x0, max: 12, set: setX0 },
          { label: "y0", val: y0, max: 10, set: setY0 },
          { label: "x1", val: x1, max: 12, set: setX1 },
          { label: "y1", val: y1, max: 10, set: setY1 }
        ].map((ctrl) => (
          <label key={ctrl.label} className="card" style={{ padding: "8px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: 4 }} dir="ltr">
              <span>{ctrl.label}</span>
              <b>{ctrl.val}</b>
            </div>
            <input
              type="range"
              min={0}
              max={ctrl.max}
              value={ctrl.val}
              onChange={(e) => ctrl.set(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        {(
          [
            ["both", "مقارنة DDA و Bresenham"],
            ["dda", "DDA فقط (عشري)"],
            ["bresenham", "Bresenham فقط (صحيح)"]
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn btn-sm ${algo === id ? "btn-primary" : ""}`}
            onClick={() => setAlgo(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16, alignItems: "start" }}>
        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", textAlign: "center" }}>
          <svg
            viewBox={`0 0 ${cols * cell + 24} ${rows * cell + 24}`}
            style={{ width: "100%", maxWidth: 360, height: "auto", display: "block", margin: "0 auto" }}
            role="img"
            aria-label="شبكة رسم الخط بالبكسلات"
          >
            {Array.from({ length: rows }).map((_, rowIdx) => {
              const y = rows - 1 - rowIdx;
              return Array.from({ length: cols }).map((__, x) => {
                const key = `${x},${y}`;
                const inDda = (algo === "both" || algo === "dda") && ddaSet.has(key);
                const inBres = (algo === "both" || algo === "bresenham") && bresSet.has(key);
                let fill = "var(--sf)";
                if (inDda && inBres) fill = "#ec4899";
                else if (inBres) fill = "#22d3ee";
                else if (inDda) fill = "#f59e0b";
                return (
                  <rect
                    key={key}
                    x={20 + x * cell}
                    y={4 + rowIdx * cell}
                    width={cell - 2}
                    height={cell - 2}
                    rx={3}
                    fill={fill}
                    stroke="var(--ln)"
                    strokeWidth={0.8}
                  />
                );
              });
            })}
            <line
              x1={20 + x0 * cell + (cell - 2) / 2}
              y1={4 + (rows - 1 - y0) * cell + (cell - 2) / 2}
              x2={20 + x1 * cell + (cell - 2) / 2}
              y2={4 + (rows - 1 - y1) * cell + (cell - 2) / 2}
              stroke="#ffffff"
              strokeWidth={1.8}
              strokeDasharray="4 3"
              opacity={0.9}
            />
          </svg>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, fontSize: "0.78rem", marginTop: 8, color: "var(--ink-m)" }}>
            <span><b style={{ color: "#ec4899" }}>■</b> تطابق الخوارزميتين</span>
            <span><b style={{ color: "#22d3ee" }}>■</b> Bresenham</span>
            <span><b style={{ color: "#f59e0b" }}>■</b> DDA</span>
          </div>
        </div>

        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", overflowX: "auto" }}>
          <div style={{ fontSize: "0.82rem", marginBottom: 8, color: "var(--ink-m)" }} dir="ltr">
            dx = {dx} | dy = {dy} | m = {slopeStr} | p0 = {p0Init} | steps = {Math.max(dx, dy)}
          </div>
          <table className="ctbl" style={{ width: "100%", fontSize: "0.78rem" }} dir="ltr">
            <thead>
              <tr>
                <th>k</th>
                <th>DDA (x, y)</th>
                <th>Bresenham (x, y)</th>
                <th>pk</th>
              </tr>
            </thead>
            <tbody>
              {ddaPts.map((dp, i) => {
                const bp = bresPts[i];
                return (
                  <tr key={dp.step}>
                    <td>{dp.step}</td>
                    <td>({dp.x}, {dp.y}) [{dp.rawX}, {dp.rawY}]</td>
                    <td>{bp ? `(${bp.x}, ${bp.y})` : "-"}</td>
                    <td>{bp?.pk ?? "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        <strong>قاعدة الامتحان (L2):</strong> خوارزمية <strong>Bresenham</strong> أسرع من <strong>DDA</strong> لأنها تعتمد على حسابات الأعداد الصحيحة فقط (الجمع والضرب في 2 بالإزاحة) وتتجنب الفاصلة العائمة وعملية التقريب <code>round()</code> المكلفة في DDA.
      </div>
    </div>
  );
}

const CG_COLOR_PRESETS = [
  { label: "Red", r: 1, g: 0, b: 0 },
  { label: "Yellow", r: 1, g: 1, b: 0 },
  { label: "Green", r: 0, g: 1, b: 0 },
  { label: "Cyan", r: 0, g: 1, b: 1 },
  { label: "Blue", r: 0, g: 0, b: 1 },
  { label: "Magenta", r: 1, g: 0, b: 1 },
  { label: "White", r: 1, g: 1, b: 1 },
  { label: "Gray", r: 0.5, g: 0.5, b: 0.5 },
  { label: "Black", r: 0, g: 0, b: 0 }
];

function rgbToHsv(r: number, g: number, b: number): { h: string; s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const v = max;
  const s = max === 0 ? 0 : delta / max;
  let hStr = "*";
  if (delta > 1e-6) {
    let h = 0;
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
    if (h < 0) h += 360;
    hStr = `${Math.round(h)}°`;
  }
  return { h: hStr, s, v };
}

export function CgColorModelsStudio() {
  const [r, setR] = useState(1);
  const [g, setG] = useState(0);
  const [b, setB] = useState(0);

  const c = +(1 - r).toFixed(2);
  const m = +(1 - g).toFixed(2);
  const y = +(1 - b).toFixed(2);
  const hsv = rgbToHsv(r, g, b);
  const hex = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        {CG_COLOR_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setR(p.r);
              setG(p.g);
              setB(p.b);
            }}
          >
            <span
              style={{
                display: "inline-block",
                width: 10,
                height: 10,
                borderRadius: 3,
                background: `rgb(${Math.round(p.r * 255)}, ${Math.round(p.g * 255)}, ${Math.round(p.b * 255)})`,
                border: "1px solid var(--ln)"
              }}
            />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 14, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[
            { label: "R (Red)", val: r, color: "#ef4444", set: setR },
            { label: "G (Green)", val: g, color: "#22c55e", set: setG },
            { label: "B (Blue)", val: b, color: "#3b82f6", set: setB }
          ].map((ch) => (
            <label key={ch.label} className="card" style={{ padding: "8px 12px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: 4 }} dir="ltr">
                <span style={{ color: ch.color, fontWeight: 700 }}>{ch.label}</span>
                <b>{ch.val.toFixed(2)}</b>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={ch.val}
                onChange={(e) => ch.set(Number(e.target.value))}
                style={{ width: "100%" }}
              />
            </label>
          ))}
        </div>

        <div className="card" style={{ padding: 14, background: "var(--sf2)", border: "1px solid var(--ln)", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ height: 58, borderRadius: 10, background: hex, border: "1px solid var(--ln)" }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, textAlign: "center" }} dir="ltr">
            <div className="card" style={{ padding: "8px 6px", background: "var(--sf)", border: "1px solid var(--ln)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--ink-m)" }}>RGB (Additive)</div>
              <b style={{ fontSize: "0.82rem" }}>({r.toFixed(2)}, {g.toFixed(2)}, {b.toFixed(2)})</b>
            </div>
            <div className="card" style={{ padding: "8px 6px", background: "var(--sf)", border: "1px solid var(--ln)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--ink-m)" }}>CMY (Subtractive)</div>
              <b style={{ fontSize: "0.82rem" }}>({c.toFixed(2)}, {m.toFixed(2)}, {y.toFixed(2)})</b>
            </div>
            <div className="card" style={{ padding: "8px 6px", background: "var(--sf)", border: "1px solid var(--ln)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--ink-m)" }}>HSV (Hexcone)</div>
              <b style={{ fontSize: "0.82rem" }}>({hsv.h}, {hsv.s.toFixed(2)}, {hsv.v.toFixed(2)})</b>
            </div>
          </div>
          <div style={{ fontSize: "0.76rem", color: "var(--ink-m)", textAlign: "center" }} dir="ltr">
            C = 1 - R = {c.toFixed(2)} | M = 1 - G = {m.toFixed(2)} | Y = 1 - B = {y.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        <strong>قاعدة الامتحان (L3-S022..S026):</strong> في نموذج <strong>RGB</strong> الجمعي يكون الأسود <code>(0,0,0)</code> والأبيض <code>(1,1,1)</code>، بينما يُعكسان تماماً في <strong>CMY</strong> الطرحي. وفي <strong>HSV</strong> تتوزع زوايا الصبغة <code>H</code> بفارق 60 درجة (أحمر 0، أصفر 60، أخضر 120، سماوي 180، أزرق 240، أرجواني 300)، أما الأبيض والرمادي والأسود فتأخذ <code>H = *</code> (غير معرّف).
      </div>
    </div>
  );
}

// 9x7 grid recreating the diagonal pinch-point boundary diagram from L3-S016:
// Chamber 1 (bottom-left): (1,2),(2,2),(3,2),(1,1),(2,1),(3,1) -> 6 pixels
// Pinch point between (3,2) and (4,3), blocked orthogonally by walls (4,2) & (3,3)
// Chamber 2 (top-right): (4,3),(5,3),(6,3),(4,4),(5,4),(6,4),(4,5) -> 7 pixels (total 13 in 8-connected!)
const FILL_WALLS = new Set([
  "0,0", "1,0", "2,0", "3,0", "4,0",
  "0,1", "4,1",
  "0,2", "4,2", "5,2", "6,2", "7,2",
  "0,3", "1,3", "2,3", "3,3", "7,3",
  "3,4", "7,4",
  "3,5", "5,5", "6,5", "7,5",
  "3,6", "4,6", "5,6"
]);

function computeBoundaryFill(mode: "4" | "8", startX: number, startY: number): Set<string> {
  const filled = new Set<string>();
  const stack: Array<[number, number]> = [[startX, startY]];
  const dirs =
    mode === "4"
      ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
      : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  while (stack.length > 0) {
    const [cx, cy] = stack.pop()!;
    const key = `${cx},${cy}`;
    if (cx < 0 || cx >= 9 || cy < 0 || cy >= 7) continue;
    if (FILL_WALLS.has(key) || filled.has(key)) continue;
    filled.add(key);
    for (const [dx, dy] of dirs) {
      stack.push([cx + dx, cy + dy]);
    }
  }
  return filled;
}

export function CgBoundaryFillStudio() {
  const [conn, setConn] = useState<"4" | "8">("4");
  const start: [number, number] = [2, 2];
  const filled = useMemo(() => computeBoundaryFill(conn, start[0], start[1]), [conn]);

  const cell = 30;
  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <button type="button" className={`btn btn-sm ${conn === "4" ? "btn-primary" : ""}`} onClick={() => setConn("4")}>
          4-Connected (يمين/يسار/أعلى/أسفل)
        </button>
        <button type="button" className={`btn btn-sm ${conn === "8" ? "btn-primary" : ""}`} onClick={() => setConn("8")}>
          8-Connected (مع الأقطار الـ 4)
        </button>
      </div>

      <div className="card" style={{ padding: 14, background: "var(--sf2)", border: "1px solid var(--ln)", textAlign: "center" }}>
        <svg viewBox={`0 0 ${9 * cell + 8} ${7 * cell + 8}`} style={{ width: "100%", maxWidth: 320, height: "auto", margin: "0 auto", display: "block" }}>
          {Array.from({ length: 7 }).map((_, rowIdx) => {
            const y = 6 - rowIdx;
            return Array.from({ length: 9 }).map((__, x) => {
              const key = `${x},${y}`;
              const isWall = FILL_WALLS.has(key);
              const isStart = x === start[0] && y === start[1];
              const isFilled = filled.has(key);
              const fill = isWall ? "#334155" : isStart ? "#ec4899" : isFilled ? "#22d3ee" : "var(--sf)";
              return (
                <rect
                  key={key}
                  x={4 + x * cell}
                  y={4 + rowIdx * cell}
                  width={cell - 2}
                  height={cell - 2}
                  rx={4}
                  fill={fill}
                  stroke="var(--ln)"
                  strokeWidth={1}
                />
              );
            });
          })}
        </svg>
        <div style={{ fontSize: "0.82rem", marginTop: 10, color: "var(--ink)" }}>
          عدد البكسلات المعبّأة من نقطة البذرة (2,2): <b className="usp-num">{filled.size}</b> بكسل
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, fontSize: "0.76rem", marginTop: 6, color: "var(--ink-m)" }}>
          <span><b style={{ color: "#334155" }}>■</b> الحدود (Boundary)</span>
          <span><b style={{ color: "#ec4899" }}>■</b> نقطة البذرة (Seed)</span>
          <span><b style={{ color: "#22d3ee" }}>■</b> المنطقة المعبّأة</span>
        </div>
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        <strong>قاعدة الامتحان (L3-S016..S019):</strong> في <strong>4-Connected</strong> يتوقف التعبئة عند الزاوية القطرية الفاصلة فلا يتسرب إلى الحجرة الثانية، بينما في <strong>8-Connected</strong> يعبر قطرياً ويملأ الحجرتين معاً. وانتبه لترتيب المعاملات المتقلب في الشرائح: <code>L3-S017</code> يضع <code>(b, f)</code> بينما <code>L3-S018/S019</code> يضعان <code>(FillColor, BoundaryColor)</code>.
      </div>
    </div>
  );
}

type TransformMode = "translate" | "rotate_ccw" | "rotate_cw" | "scale" | "reflect_x" | "reflect_y" | "reflect_origin" | "shear" | "fixed_rotate";

const BASE_TRI: Array<[number, number]> = [
  [1, 1],
  [4, 1],
  [2, 4]
];

function computeTransformMatrix(
  mode: TransformMode,
  p: { tx: number; ty: number; theta: number; sx: number; sy: number; shx: number; shy: number; xf: number; yf: number }
): { m: number[][]; label: string; note: string } {
  const rad = (p.theta * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (mode === "translate") {
    return {
      m: [[1, 0, p.tx], [0, 1, p.ty], [0, 0, 1]],
      label: `T(${p.tx}, ${p.ty})`,
      note: "إزاحة خالصة: تحافظ على الشكل والحجم والاتجاه، وتُضاف (tx, ty) في العمود الثالث."
    };
  }
  if (mode === "rotate_ccw") {
    return {
      m: [[c, -s, 0], [s, c, 0], [0, 0, 1]],
      label: `R_CCW(${p.theta} deg)`,
      note: "دوران عكس عقارب الساعة حول الأصل (الاصطلاح القياسي في L4-S008 وL4-S023)."
    };
  }
  if (mode === "rotate_cw") {
    return {
      m: [[c, s, 0], [-s, c, 0], [0, 0, 1]],
      label: `R_CW(${p.theta} deg)`,
      note: "دوران مع عقارب الساعة (كما في مصفوفة 2x2 في L4-S022 — يعادل R_CCW(-theta))."
    };
  }
  if (mode === "scale") {
    return {
      m: [[p.sx, 0, 0], [0, p.sy, 0], [0, 0, 1]],
      label: `S(${p.sx}, ${p.sy})`,
      note: p.sx === p.sy ? "تكبير/تصغير منتظم (Uniform Scaling) يحافظ على نسب الشكل." : "تكبير/تصغير غير منتظم (Non-Uniform Scaling) يغيّر نسب الأبعاد."
    };
  }
  if (mode === "reflect_x") {
    return { m: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], label: "Reflect X-axis", note: "انعكاس حول محور X: يعكس إشارة Y فقط." };
  }
  if (mode === "reflect_y") {
    return { m: [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], label: "Reflect Y-axis", note: "انعكاس حول محور Y: يعكس إشارة X فقط." };
  }
  if (mode === "reflect_origin") {
    return { m: [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], label: "Reflect Origin (0,0)", note: "انعكاس حول نقطة الأصل (يكافئ دوران 180 درجة؛ سمّته الشريحة L4-S037 XY plane)." };
  }
  if (mode === "shear") {
    return {
      m: [[1, p.shx, 0], [p.shy, 1, 0], [0, 0, 1]],
      label: `Shear(${p.shx}, ${p.shy})`,
      note: "قص (Shear): x' = x + Shx*y و y' = y + Shy*x (انتبه للخطأ المطبعي في L4-S013 الذي أسقط y و x)."
    };
  }
  const txComp = p.xf * (1 - c) + p.yf * s;
  const tyComp = p.yf * (1 - c) - p.xf * s;
  return {
    m: [[c, -s, txComp], [s, c, tyComp], [0, 0, 1]],
    label: `T(${p.xf},${p.yf}) * R(${p.theta}) * T(-${p.xf},-${p.yf})`,
    note: "دوران حول نقطة ثابتة (xf, yf) بترتيب الضرب من اليمين إلى اليسار (L4-S033)."
  };
}

export function CgTransform2DStudio() {
  const [mode, setMode] = useState<TransformMode>("rotate_ccw");
  const [tx, setTx] = useState(2);
  const [ty, setTy] = useState(1);
  const [theta, setTheta] = useState(90);
  const [sx, setSx] = useState(1.5);
  const [sy, setSy] = useState(1);
  const [shx, setShx] = useState(1);
  const [shy, setShy] = useState(0);
  const [xf, setXf] = useState(2);
  const [yf, setYf] = useState(2);

  const { m, label, note } = useMemo(
    () => computeTransformMatrix(mode, { tx, ty, theta, sx, sy, shx, shy, xf, yf }),
    [mode, tx, ty, theta, sx, sy, shx, shy, xf, yf]
  );

  const transformed = useMemo(
    () =>
      BASE_TRI.map(([x, y]) => [
        m[0][0] * x + m[0][1] * y + m[0][2],
        m[1][0] * x + m[1][1] * y + m[1][2]
      ] as [number, number]),
    [m]
  );

  const size = 280;
  const minC = -8;
  const maxC = 8;
  const toSvg = (vx: number, vy: number): [number, number] => [
    ((vx - minC) / (maxC - minC)) * size,
    ((maxC - vy) / (maxC - minC)) * size
  ];
  const polyStr = (pts: Array<[number, number]>) => pts.map(([x, y]) => toSvg(x, y).join(",")).join(" ");
  const [ox, oy] = toSvg(0, 0);
  const [fx, fy] = toSvg(xf, yf);

  const modes: Array<[TransformMode, string]> = [
    ["translate", "إزاحة"],
    ["rotate_ccw", "دوران CCW"],
    ["rotate_cw", "دوران CW"],
    ["scale", "تحجيم"],
    ["reflect_x", "انعكاس X"],
    ["reflect_y", "انعكاس Y"],
    ["reflect_origin", "انعكاس الأصل"],
    ["shear", "قص Shear"],
    ["fixed_rotate", "دوران حول نقطة"]
  ];

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        {modes.map(([id, text]) => (
          <button
            key={id}
            type="button"
            className={`btn btn-sm ${mode === id ? "btn-primary" : ""}`}
            onClick={() => setMode(id)}
          >
            {text}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))", gap: 8, marginBottom: 12 }}>
        {mode === "translate" && (
          <>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>tx</span><b>{tx}</b></div>
              <input type="range" min={-5} max={5} step={0.5} value={tx} onChange={(e) => setTx(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>ty</span><b>{ty}</b></div>
              <input type="range" min={-5} max={5} step={0.5} value={ty} onChange={(e) => setTy(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </>
        )}
        {(mode === "rotate_ccw" || mode === "rotate_cw" || mode === "fixed_rotate") && (
          <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>theta</span><b>{theta} deg</b></div>
            <input type="range" min={-180} max={180} step={15} value={theta} onChange={(e) => setTheta(Number(e.target.value))} style={{ width: "100%" }} />
          </label>
        )}
        {mode === "fixed_rotate" && (
          <>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>xf</span><b>{xf}</b></div>
              <input type="range" min={-4} max={4} step={1} value={xf} onChange={(e) => setXf(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>yf</span><b>{yf}</b></div>
              <input type="range" min={-4} max={4} step={1} value={yf} onChange={(e) => setYf(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </>
        )}
        {mode === "scale" && (
          <>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>sx</span><b>{sx}</b></div>
              <input type="range" min={0.5} max={2} step={0.25} value={sx} onChange={(e) => setSx(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>sy</span><b>{sy}</b></div>
              <input type="range" min={0.5} max={2} step={0.25} value={sy} onChange={(e) => setSy(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </>
        )}
        {mode === "shear" && (
          <>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>Shx</span><b>{shx}</b></div>
              <input type="range" min={-1.5} max={1.5} step={0.5} value={shx} onChange={(e) => setShx(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label className="card" style={{ padding: "7px 10px", background: "var(--sf2)", border: "1px solid var(--ln)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }} dir="ltr"><span>Shy</span><b>{shy}</b></div>
              <input type="range" min={-1.5} max={1.5} step={0.5} value={shy} onChange={(e) => setShy(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 14, alignItems: "start" }}>
        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", textAlign: "center" }}>
          <svg viewBox={`0 0 ${size} ${size}`} style={{ width: "100%", maxWidth: 280, height: "auto", display: "block", margin: "0 auto", background: "var(--sf)", borderRadius: 8, border: "1px solid var(--ln)" }}>
            <line x1={0} y1={oy} x2={size} y2={oy} stroke="var(--ln)" strokeWidth={1.2} />
            <line x1={ox} y1={0} x2={ox} y2={size} stroke="var(--ln)" strokeWidth={1.2} />
            <polygon points={polyStr(BASE_TRI)} fill="rgba(34,211,238,0.16)" stroke="#22d3ee" strokeWidth={1.8} strokeDasharray="4 3" />
            <polygon points={polyStr(transformed)} fill="rgba(236,72,153,0.22)" stroke="#ec4899" strokeWidth={2} />
            {mode === "fixed_rotate" && <circle cx={fx} cy={fy} r={4.5} fill="#f59e0b" />}
          </svg>
          <div style={{ display: "flex", justifyContent: "center", gap: 12, fontSize: "0.75rem", marginTop: 8, color: "var(--ink-m)" }}>
            <span><b style={{ color: "#22d3ee" }}>■</b> الشكل الأصلي P</span>
            <span><b style={{ color: "#ec4899" }}>■</b> بعد التحويل P'</span>
            {mode === "fixed_rotate" && <span><b style={{ color: "#f59e0b" }}>●</b> (xf, yf)</span>}
          </div>
        </div>

        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", overflowX: "auto" }}>
          <div style={{ fontSize: "0.78rem", marginBottom: 8, color: "var(--ink-m)", fontWeight: 700 }} dir="ltr">
            M = {label}   (P' = M * P)
          </div>
          <table className="ctbl" style={{ width: "100%", fontSize: "0.78rem", marginBottom: 10, textAlign: "center" }} dir="ltr">
            <tbody>
              {m.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((val, cIdx) => (
                    <td key={cIdx}><b>{val.toFixed(2)}</b></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <table className="ctbl" style={{ width: "100%", fontSize: "0.76rem" }} dir="ltr">
            <thead>
              <tr>
                <th>Vertex</th>
                <th>P (x, y)</th>
                <th>P' (x', y')</th>
              </tr>
            </thead>
            <tbody>
              {BASE_TRI.map(([x, y], i) => (
                <tr key={i}>
                  <td>P{i + 1}</td>
                  <td>({x}, {y})</td>
                  <td><b>({transformed[i][0].toFixed(2)}, {transformed[i][1].toFixed(2)})</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        <strong>ملاحظة (L4):</strong> {note}
      </div>
    </div>
  );
}

interface CompilerExample {
  id: string;
  expr: string;
  tokens: string[];
  ast: string;
  semantic: string;
  tac: string[];
  optimized: string[];
  asm: string[];
}

const COMP_EXAMPLES: CompilerExample[] = [
  {
    id: "dragon",
    expr: "position = initial + rate * 60",
    tokens: ["<id, 1>", "<=>", "<id, 2>", "<+>", "<id, 3>", "<*>", "<num, 60>"],
    ast: "Assign(=)\n ├── id(position)\n └── Add(+)\n      ├── id(initial)\n      └── Mul(*)\n           ├── id(rate)\n           └── num(60)",
    semantic: "تحويل نوع تلقائي (Type Coercion): تحويل الثابت الصحيح 60 إلى inttofloat(60) لمطابقة نوع المتغيرات العشرية (float).",
    tac: ["t1 = inttofloat(60)", "t2 = id3 * t1", "t3 = id2 + t2", "id1 = t3"],
    optimized: ["t1 = id3 * 60.0", "id1 = id2 + t1"],
    asm: ["LDF  R2, id3", "MULF R2, R2, #60.0", "LDF  R1, id2", "ADDF R1, R1, R2", "STF  id1, R1"]
  },
  {
    id: "fold",
    expr: "total = price * (2 + 3) + 0",
    tokens: ["<id, 1>", "<=>", "<id, 2>", "<*>", "<(>", "<num, 2>", "<+>", "<num, 3>", "<)>", "<+>", "<num, 0>"],
    ast: "Assign(=)\n ├── id(total)\n └── Add(+)\n      ├── Mul(*)\n      │    ├── id(price)\n      │    └── Add(2, 3)\n      └── num(0)",
    semantic: "التحقق من وجود المتغيرات في جدول الرموز (Symbol Table) وتوافق أنواع الأعداد الصحيحة في الضرب والجمع.",
    tac: ["t1 = 2 + 3", "t2 = id2 * t1", "t3 = t2 + 0", "id1 = t3"],
    optimized: ["id1 = id2 * 5   // Constant Folding (2+3=5) + Algebraic Identity (+0 removed)"],
    asm: ["LD  R1, id2", "MUL R1, R1, #5", "ST  id1, R1"]
  }
];

const COMP_PHASES = [
  { id: 0, title: "1. Lexical", ar: "التحليل المعجمي (Scanner)" },
  { id: 1, title: "2. Syntax", ar: "التحليل النحوي (AST)" },
  { id: 2, title: "3. Semantic", ar: "التحليل الدلالي" },
  { id: 3, title: "4. IR (TAC)", ar: "التمثيل الوسيط" },
  { id: 4, title: "5. Optimize", ar: "تحسين الشفرة" },
  { id: 5, title: "6. CodeGen", ar: "توليد لغة الآلة" }
];

export function CompPhasesStudio() {
  const [exIdx, setExIdx] = useState(0);
  const [phase, setPhase] = useState(0);
  const ex = COMP_EXAMPLES[exIdx];

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {COMP_EXAMPLES.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            className={`btn btn-sm ${exIdx === idx ? "btn-primary" : ""}`}
            onClick={() => setExIdx(idx)}
            dir="ltr"
          >
            {item.expr}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
        {COMP_PHASES.map((ph) => (
          <button
            key={ph.id}
            type="button"
            className={`btn btn-sm ${phase === ph.id ? "btn-primary" : ""}`}
            onClick={() => setPhase(ph.id)}
          >
            {ph.ar}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 16, background: "var(--sf2)", border: "1px solid var(--ln)" }}>
        <div style={{ fontSize: "0.82rem", color: "var(--ink-m)", marginBottom: 8 }}>
          العبارة المصدرية: <code dir="ltr" style={{ color: "var(--acc)", fontWeight: 700 }}>{ex.expr}</code>
        </div>
        {phase === 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} dir="ltr">
            {ex.tokens.map((tok, i) => (
              <span key={i} className="tag" style={{ fontFamily: "var(--fm)", fontSize: "0.84rem" }}>{tok}</span>
            ))}
          </div>
        )}
        {phase === 1 && (
          <pre dir="ltr" style={{ margin: 0, fontFamily: "var(--fm)", fontSize: "0.84rem", whiteSpace: "pre-wrap", color: "var(--ink)" }}>
            {ex.ast}
          </pre>
        )}
        {phase === 2 && <p style={{ margin: 0, lineHeight: 1.7 }}>{ex.semantic}</p>}
        {phase === 3 && (
          <pre dir="ltr" style={{ margin: 0, fontFamily: "var(--fm)", fontSize: "0.85rem", color: "var(--ink)" }}>
            {ex.tac.join("\n")}
          </pre>
        )}
        {phase === 4 && (
          <pre dir="ltr" style={{ margin: 0, fontFamily: "var(--fm)", fontSize: "0.85rem", color: "#34d399" }}>
            {ex.optimized.join("\n")}
          </pre>
        )}
        {phase === 5 && (
          <pre dir="ltr" style={{ margin: 0, fontFamily: "var(--fm)", fontSize: "0.85rem", color: "#38bdf8" }}>
            {ex.asm.join("\n")}
          </pre>
        )}
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        <strong>تذكير امتحاني (L1 / L11):</strong> المراحل 1 إلى 3 تشكّل <strong>الواجهة الأمامية (Front-End)</strong> المعتمدة على لغة المصدر، بينما 5 و6 تشكّل <strong>الواجهة الخلفية (Back-End)</strong> المعتمدة على معمارية الجهاز، وجدول الرموز (Symbol Table) يخدم جميع المراحل.
      </div>
    </div>
  );
}

const PARSER_MATRIX = [
  { name: "LL(1)", dir: "تنازلي (Top-Down)", deriv: "اشتقاق أيسر (Leftmost)", lookahead: "FIRST / FOLLOW", power: "أضيق — يرفض Left Recursion و Ambiguity" },
  { name: "LR(0)", dir: "تصاعدي (Bottom-Up)", deriv: "عكس الأيمن (Rightmost rev.)", lookahead: "بدون Lookahead", power: "ضعيف — تعارضات Shift/Reduce متكررة" },
  { name: "SLR(1)", dir: "تصاعدي (Bottom-Up)", deriv: "عكس الأيمن", lookahead: "مجموعات FOLLOW الشاملة", power: "متوسط — عدد حالات مطابق لـ LR(0)" },
  { name: "LALR(1)", dir: "تصاعدي (Bottom-Up)", deriv: "عكس الأيمن", lookahead: "دمج حالات LR(1) ذات النواة المتطابقة", power: "المعتمد في Yacc/Bison — قوة عالية وحالات قليلة" },
  { name: "Canonical LR(1)", dir: "تصاعدي (Bottom-Up)", deriv: "عكس الأيمن", lookahead: "Lookahead دقيق لكل عنصر", power: "الأقوى بين LR(1) — لكن حجم الجدول ضخم جداً" }
];

export function CompParsersStudio() {
  const [selected, setSelected] = useState("LALR(1)");
  const active = PARSER_MATRIX.find((r) => r.name === selected) || PARSER_MATRIX[3];

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        {PARSER_MATRIX.map((r) => (
          <button
            key={r.name}
            type="button"
            className={`btn btn-sm ${selected === r.name ? "btn-primary" : ""}`}
            onClick={() => setSelected(r.name)}
            dir="ltr"
          >
            {r.name}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 16, background: "var(--sf2)", border: "1px solid var(--ln)", marginBottom: 14 }}>
        <div style={{ fontWeight: 800, color: "var(--acc)", marginBottom: 8 }} dir="ltr">{active.name}</div>
        <div style={{ display: "grid", gap: 6, fontSize: "0.88rem" }}>
          <div><strong>الاتجاه:</strong> {active.dir}</div>
          <div><strong>نوع الاشتقاق:</strong> {active.deriv}</div>
          <div><strong>آلية التنبؤ (Lookahead):</strong> {active.lookahead}</div>
          <div><strong>القوة والقيود:</strong> {active.power}</div>
        </div>
      </div>

      <div className="studio-note">
        <strong>العلاقة الهرمية الحتمية (L4-L6):</strong>{" "}
        <code dir="ltr">LR(0) &sub; SLR(1) &sub; LALR(1) &sub; LR(1)</code> و <code>LL(1) &sub; LR(1)</code>.
      </div>
    </div>
  );
}

type AxisMain = "flex-start" | "center" | "flex-end" | "space-between" | "space-around" | "space-evenly";
type AxisCross = "flex-start" | "center" | "flex-end" | "stretch";

const MAIN_OPTS: { css: AxisMain; dart: string }[] = [
  { css: "flex-start", dart: "start" },
  { css: "center", dart: "center" },
  { css: "flex-end", dart: "end" },
  { css: "space-between", dart: "spaceBetween" },
  { css: "space-around", dart: "spaceAround" },
  { css: "space-evenly", dart: "spaceEvenly" }
];

const CROSS_OPTS: { css: AxisCross; dart: string }[] = [
  { css: "flex-start", dart: "start" },
  { css: "center", dart: "center" },
  { css: "flex-end", dart: "end" },
  { css: "stretch", dart: "stretch" }
];

export function MadLayoutStudio() {
  const [widget, setWidget] = useState<"Row" | "Column">("Row");
  const [mainIdx, setMainIdx] = useState(3);
  const [crossIdx, setCrossIdx] = useState(1);

  const mainAxis = MAIN_OPTS[mainIdx];
  const crossAxis = CROSS_OPTS[crossIdx];
  const dartCode = `${widget}(\n  mainAxisAlignment: MainAxisAlignment.${mainAxis.dart},\n  crossAxisAlignment: CrossAxisAlignment.${crossAxis.dart},\n  children: [Box('A'), Box('B'), Box('C')],\n)`;

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {(["Row", "Column"] as const).map((w) => (
          <button
            key={w}
            type="button"
            className={`btn btn-sm ${widget === w ? "btn-primary" : ""}`}
            onClick={() => setWidget(w)}
            dir="ltr"
          >
            {w}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 12, marginBottom: 14 }}>
        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)" }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: 8 }} dir="ltr">MainAxisAlignment</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {MAIN_OPTS.map((opt, idx) => (
              <button
                key={opt.dart}
                type="button"
                className={`btn btn-sm ${mainIdx === idx ? "btn-primary" : ""}`}
                onClick={() => setMainIdx(idx)}
                dir="ltr"
              >
                .{opt.dart}
              </button>
            ))}
          </div>
        </div>
        <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)" }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: 8 }} dir="ltr">CrossAxisAlignment</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {CROSS_OPTS.map((opt, idx) => (
              <button
                key={opt.dart}
                type="button"
                className={`btn btn-sm ${crossIdx === idx ? "btn-primary" : ""}`}
                onClick={() => setCrossIdx(idx)}
                dir="ltr"
              >
                .{opt.dart}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="card"
        dir="ltr"
        style={{
          height: 170,
          padding: 12,
          background: "var(--sf2)",
          border: "1px dashed var(--acc)",
          display: "flex",
          flexDirection: widget === "Row" ? "row" : "column",
          justifyContent: mainAxis.css,
          alignItems: crossAxis.css,
          gap: 8,
          marginBottom: 12
        }}
      >
        {[
          { label: "A", bg: "#818cf8", pad: "10px 16px" },
          { label: "B", bg: "#38bdf8", pad: "16px 22px" },
          { label: "C", bg: "#34d399", pad: "10px 16px" }
        ].map((box) => (
          <div
            key={box.label}
            style={{
              background: box.bg,
              color: "#0b1220",
              fontWeight: 800,
              borderRadius: 8,
              padding: box.pad,
              textAlign: "center"
            }}
          >
            {box.label}
          </div>
        ))}
      </div>

      <pre dir="ltr" className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", fontFamily: "var(--fm)", fontSize: "0.82rem", margin: 0, overflowX: "auto" }}>
        {dartCode}
      </pre>
    </div>
  );
}

const LIFECYCLE_STEPS = [
  { fn: "createState()", desc: "تُستدعى مرة واحدة لإنشاء كائن State المرتبط بـ StatefulWidget." },
  { fn: "initState()", desc: "تُستدعى مرة واحدة عند الإدراج في الشجرة (لتهيئة المتحكمات والاشتراكات)." },
  { fn: "build(context)", desc: "تبني شجرة الواجهة (Widget Tree) وتُعاد عند كل تغيير حالة." },
  { fn: "setState(() {})", desc: "تُعلم Flutter بتغيّر الحالة الداخلية فتعيد استدعاء build() فقط." },
  { fn: "didUpdateWidget()", desc: "تُستدعى عندما يعيد الـ Parent تمرير خصائص جديدة لنفس الـ Widget." },
  { fn: "dispose()", desc: "تُستدعى عند إزالة الـ Widget نهائياً لتحرير الذاكرة وControllers." }
];

export function MadLifecycleStudio() {
  const [counter, setCounter] = useState(0);
  const [builds, setBuilds] = useState(1);
  const [activeStep, setActiveStep] = useState(2);

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setCounter((c) => c + 1);
            setBuilds((b) => b + 1);
            setActiveStep(3);
          }}
          dir="ltr"
        >
          setState(() =&gt; count++)
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setActiveStep(4)} dir="ltr">
          Parent Rebuild (didUpdateWidget)
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setCounter(0);
            setBuilds(1);
            setActiveStep(5);
          }}
          dir="ltr"
        >
          Unmount (dispose)
        </button>
      </div>

      <div className="card" style={{ padding: 14, background: "var(--sf2)", border: "1px solid var(--ln)", marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: "0.88rem" }}>
          <span>قيمة الحالة: <b dir="ltr" style={{ color: "var(--acc)" }}>count = {counter}</b></span>
          <span>مرات تنفيذ build(): <b dir="ltr">{builds}</b></span>
          <span>الخطوة الحالية: <code dir="ltr" style={{ color: "#34d399" }}>{LIFECYCLE_STEPS[activeStep].fn}</code></span>
        </div>
      </div>

      <div style={{ display: "grid", gap: 8 }}>
        {LIFECYCLE_STEPS.map((st, idx) => (
          <button
            key={st.fn}
            type="button"
            onClick={() => setActiveStep(idx)}
            className="card"
            style={{
              textAlign: "right",
              padding: "10px 12px",
              cursor: "pointer",
              background: activeStep === idx ? "var(--sf)" : "var(--sf2)",
              border: activeStep === idx ? "1px solid var(--acc)" : "1px solid var(--ln)"
            }}
          >
            <div style={{ fontWeight: 700, color: activeStep === idx ? "var(--acc)" : "var(--ink)" }} dir="ltr">{st.fn}</div>
            <div style={{ fontSize: "0.82rem", color: "var(--ink-m)", marginTop: 2 }}>{st.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ==============================================================================
// استوديوهات الخوارزميات والتحليل (ALG — Ch2, Ch3, Ch4 Brute Force)
// ==============================================================================

interface GrowthPairPreset {
  id: string;
  label: string;
  fLabel: string;
  gLabel: string;
  maxN: number;
  crossover: string;
  note: string;
  f: (n: number) => number;
  g: (n: number) => number;
}

const ALG_GROWTH_PRESETS: GrowthPairPreset[] = [
  {
    id: "p100_5",
    label: "100n^2 مقابل 5n^3 (L1-S034)",
    fLabel: "100n^2",
    gLabel: "5n^3",
    maxN: 34,
    crossover: "n = 20 (كلاهما 40,000)",
    note: "قبل n=20 تبدو 5n^3 أقل، وبعد n=20 تتفوق 100n^2 إلى الأبد.",
    f: (n) => 100 * n * n,
    g: (n) => 5 * n * n * n
  },
  {
    id: "p3_005",
    label: "3n مقابل 0.05n^2 (L1-S035)",
    fLabel: "3n",
    gLabel: "0.05n^2",
    maxN: 100,
    crossover: "n = 60 (كلاهما 180)",
    note: "الدالة الخطية 3n تتغلب على التربيعية 0.05n^2 بدءاً من n = 60.",
    f: (n) => 3 * n,
    g: (n) => 0.05 * n * n
  },
  {
    id: "p_n2_2n",
    label: "n^2 مقابل 2^n (L1-S039)",
    fLabel: "n^2",
    gLabel: "2^n",
    maxN: 14,
    crossover: "n = 4 (كلاهما 16)",
    note: "بعد n=4 تنفجر الدالة الأسية 2^n بعيداً عن n^2 بشكل غير عملي.",
    f: (n) => n * n,
    g: (n) => Math.pow(2, n)
  },
  {
    id: "p_nlogn_n2",
    label: "n log2(n) مقابل n^2",
    fLabel: "n log2(n)",
    gLabel: "n^2",
    maxN: 32,
    crossover: "n = 1 (0 مقابل 1)",
    note: "هذا هو الفارق بين Closest-Pair بـ D&C وClosest-Pair بالقوة الغاشمة.",
    f: (n) => n * Math.log2(Math.max(n, 1)),
    g: (n) => n * n
  }
];

function formatCompact(v: number): string {
  if (!Number.isFinite(v)) return "inf";
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 10_000) return `${(v / 1_000).toFixed(1)}K`;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(1);
}

export function AlgGrowthStudio() {
  const [presetId, setPresetId] = useState(ALG_GROWTH_PRESETS[0].id);
  const preset = ALG_GROWTH_PRESETS.find((p) => p.id === presetId) || ALG_GROWTH_PRESETS[0];
  const [nVal, setNVal] = useState(20);

  const clampedN = Math.min(preset.maxN, Math.max(1, nVal));
  const fAtN = preset.f(clampedN);
  const gAtN = preset.g(clampedN);

  const w = 520;
  const h = 190;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const { fPath, gPath, maxY, xAtN, yfAtN, ygAtN } = useMemo(() => {
    const samples = 40;
    let mY = 1;
    const fPts: Array<[number, number]> = [];
    const gPts: Array<[number, number]> = [];
    for (let i = 0; i <= samples; i++) {
      const nv = 1 + ((preset.maxN - 1) * i) / samples;
      const fv = preset.f(nv);
      const gv = preset.g(nv);
      if (fv > mY) mY = fv;
      if (gv > mY) mY = gv;
      fPts.push([nv, fv]);
      gPts.push([nv, gv]);
    }
    const sx = (nv: number) => padL + ((nv - 1) / Math.max(preset.maxN - 1, 1)) * plotW;
    const sy = (val: number) => padT + plotH - (val / mY) * plotH;
    const toD = (arr: Array<[number, number]>) =>
      arr.map((pt, i) => `${i === 0 ? "M" : "L"}${sx(pt[0]).toFixed(1)},${sy(pt[1]).toFixed(1)}`).join(" ");
    return {
      fPath: toD(fPts),
      gPath: toD(gPts),
      maxY: mY,
      xAtN: sx(clampedN),
      yfAtN: sy(preset.f(clampedN)),
      ygAtN: sy(preset.g(clampedN))
    };
  }, [preset, clampedN]);

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {ALG_GROWTH_PRESETS.map((pr) => (
          <button
            key={pr.id}
            type="button"
            className={`btn btn-sm ${pr.id === presetId ? "btn-primary" : ""}`}
            onClick={() => {
              setPresetId(pr.id);
              setNVal(Math.round(pr.maxN / 2));
            }}
          >
            {pr.label}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 12, background: "var(--sf2)", border: "1px solid var(--ln)", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
          <span style={{ fontSize: "0.88rem" }}>
            حجم المدخل: <b dir="ltr" style={{ color: "var(--acc)" }}>n = {clampedN}</b> (من 1 إلى {preset.maxN})
          </span>
          <span style={{ fontSize: "0.84rem", color: "var(--ink-m)" }}>
            نقطة التقاطع: <b dir="ltr">{preset.crossover}</b>
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={preset.maxN}
          value={clampedN}
          onChange={(e) => setNVal(Number(e.target.value))}
          style={{ width: "100%" }}
        />
      </div>

      <div className="card" style={{ padding: 10, background: "var(--sf2)", border: "1px solid var(--ln)", marginBottom: 12, overflowX: "auto" }}>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", maxWidth: 680, display: "block", margin: "0 auto" }} role="img" aria-label="Growth curve comparison">
          <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="var(--ln)" strokeWidth="1.5" />
          <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="var(--ln)" strokeWidth="1.5" />
          <line x1={xAtN} y1={padT} x2={xAtN} y2={h - padB} stroke="var(--acc)" strokeDasharray="4 3" strokeWidth="1.2" opacity="0.7" />
          <path d={fPath} fill="none" stroke="#14b8a6" strokeWidth="2.4" />
          <path d={gPath} fill="none" stroke="#f97316" strokeWidth="2.4" />
          <circle cx={xAtN} cy={yfAtN} r="4.5" fill="#14b8a6" />
          <circle cx={xAtN} cy={ygAtN} r="4.5" fill="#f97316" />
          <text x={padL - 6} y={padT + 4} textAnchor="end" fontSize="10" fill="var(--ink-m)">{formatCompact(maxY)}</text>
          <text x={padL - 6} y={h - padB + 3} textAnchor="end" fontSize="10" fill="var(--ink-m)">0</text>
          <text x={padL} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-m)">1</text>
          <text x={w - padR} y={h - 8} textAnchor="end" fontSize="10" fill="var(--ink-m)">{preset.maxN}</text>
          <text x={xAtN} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--acc)" fontWeight="700">{clampedN}</text>
        </svg>
      </div>

      <div className="studio-compare">
        <div className="studio-compare-col">
          <h4 style={{ color: "#14b8a6" }} dir="ltr">{preset.fLabel}</h4>
          <p dir="ltr" style={{ fontWeight: 700, fontSize: "1rem" }}>{formatCompact(fAtN)}</p>
        </div>
        <div className="studio-compare-col">
          <h4 style={{ color: "#f97316" }} dir="ltr">{preset.gLabel}</h4>
          <p dir="ltr" style={{ fontWeight: 700, fontSize: "1rem" }}>{formatCompact(gAtN)}</p>
        </div>
        <div className="studio-compare-col">
          <h4>الأسرع عند n = {clampedN}</h4>
          <p dir="ltr" style={{ fontWeight: 700 }}>
            {Math.abs(fAtN - gAtN) < 1e-6 ? "متساويان" : fAtN < gAtN ? preset.fLabel : preset.gLabel}
          </p>
        </div>
      </div>

      <div className="studio-note" style={{ marginTop: 12 }}>
        {preset.note}
      </div>
    </div>
  );
}

interface RecurrencePreset {
  id: string;
  formula: string;
  base: string;
  complexity: string;
  example: string;
  steps: string[];
  caveat?: string;
}

const ALG_RECURRENCES: RecurrencePreset[] = [
  {
    id: "fact",
    formula: "T(n) = T(n-1) + 1",
    base: "T(0) = 0",
    complexity: "O(n) / Theta(n)",
    example: "Factorial / Recursive Search (سبورة #3790)",
    steps: [
      "i = 1: T(n) = T(n - 1) + 1",
      "i = 2: [T(n - 2) + 1] + 1 = T(n - 2) + 2",
      "i = 3: [T(n - 3) + 1] + 2 = T(n - 3) + 3",
      "Pattern: T(n) = T(n - i) + i",
      "Base (n - i = 0 => i = n): T(n) = T(0) + n = n in Theta(n)"
    ]
  },
  {
    id: "hanoi",
    formula: "M(n) = 2M(n-1) + 1",
    base: "M(1) = 1",
    complexity: "Theta(2^n)",
    example: "Towers of Hanoi (L2-S023 · سبورة #3841)",
    steps: [
      "i = 1: M(n) = 2M(n - 1) + 1",
      "i = 2: 2[2M(n - 2) + 1] + 1 = 2^2 * M(n - 2) + 2 + 1",
      "i = 3: 2^3 * M(n - 3) + 2^2 + 2 + 1",
      "Pattern: 2^i * M(n - i) + Sum_{k=0}^{i-1} 2^k = 2^i * M(n - i) + (2^i - 1)",
      "Base (n - i = 1 => i = n - 1): 2^(n-1)*1 + (2^(n-1) - 1) = 2^n - 1 in Theta(2^n)"
    ],
    caveat: "انتبه: مجموع القوى Sum_{k=0}^{n-1} 2^k يساوي 2^n - 1 (وليس 2^(n-1)). تحقق لـ n=3: 2^3 - 1 = 7 نقلات."
  },
  {
    id: "fib",
    formula: "T(n) = T(n-1) + T(n-2) + c",
    base: "T(0) = T(1) = 1",
    complexity: "O(2^n)",
    example: "Naive Recursive Fibonacci (L2-S027..S028)",
    steps: [
      "Branch 1 is strictly larger: T(n - 1) > T(n - 2)",
      "Loose upper bound: T(n) <= 2 * T(n - 1) + c",
      "Expanding k times: T(n) <= 2^k * T(n - k) + (2^k - 1) * c",
      "Set k = n - 1: T(n) = O(2^n) exponential upper bound",
      "Iterative solution keeps last 2 values => O(n) time, O(1) space"
    ]
  },
  {
    id: "bin",
    formula: "T(n) = T(n/2) + 1",
    base: "T(1) = 1",
    complexity: "Theta(log n)",
    example: "Binary Search (#3857)",
    steps: [
      "i = 1: T(n) = T(n / 2) + 1",
      "i = 2: T(n / 4) + 2",
      "i = 3: T(n / 8) + 3",
      "Pattern: T(n) = T(n / 2^i) + i",
      "Base (n / 2^i = 1 => i = log2(n)): T(n) = 1 + log2(n) in Theta(log n)"
    ]
  },
  {
    id: "merge",
    formula: "T(n) = 2T(n/2) + n",
    base: "T(1) = 1",
    complexity: "Theta(n log n)",
    example: "Divide & Conquer / Merge Sort (#3857)",
    steps: [
      "i = 1: T(n) = 2T(n / 2) + n",
      "i = 2: 4T(n / 4) + 2n",
      "i = 3: 8T(n / 8) + 3n",
      "Pattern: 2^i * T(n / 2^i) + i * n",
      "Base (i = log2(n)): n * T(1) + n * log2(n) in Theta(n log n)"
    ]
  }
];

export function AlgRecurrenceStudio() {
  const [recId, setRecId] = useState(ALG_RECURRENCES[1].id);
  const [stepIdx, setStepIdx] = useState(4);
  const rec = ALG_RECURRENCES.find((r) => r.id === recId) || ALG_RECURRENCES[0];

  return (
    <div className="studio-body">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {ALG_RECURRENCES.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`btn btn-sm ${r.id === recId ? "btn-primary" : ""}`}
            dir="ltr"
            onClick={() => {
              setRecId(r.id);
              setStepIdx(0);
            }}
          >
            {r.formula}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 14, background: "var(--sf2)", border: "1px solid var(--ln)", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: "0.82rem", color: "var(--ink-m)" }}>{rec.example}</div>
            <div dir="ltr" style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: 4 }}>
              {rec.formula} , {rec.base}
            </div>
          </div>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--ink-m)" }}>الرتبة النهائية</div>
            <code dir="ltr" style={{ color: "var(--acc)", fontWeight: 800, fontSize: "0.98rem" }}>{rec.complexity}</code>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-sm"
          disabled={stepIdx <= 0}
          onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
        >
          خطوة سابقة
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={stepIdx >= rec.steps.length - 1}
          onClick={() => setStepIdx((s) => Math.min(rec.steps.length - 1, s + 1))}
        >
          الخطوة التالية ({stepIdx + 1}/{rec.steps.length})
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setStepIdx(rec.steps.length - 1)}
        >
          إظهار كل الخطوات
        </button>
      </div>

      <div style={{ display: "grid", gap: 8 }}>
        {rec.steps.slice(0, stepIdx + 1).map((line, i) => (
          <div
            key={line}
            className="card"
            dir="ltr"
            style={{
              padding: "10px 12px",
              textAlign: "left",
              background: i === stepIdx ? "var(--sf)" : "var(--sf2)",
              border: i === stepIdx ? "1px solid var(--acc)" : "1px solid var(--ln)",
              fontFamily: "monospace",
              fontSize: "0.86rem"
            }}
          >
            {line}
          </div>
        ))}
      </div>

      {rec.caveat && (
        <div className="studio-note" style={{ marginTop: 12 }}>
          {rec.caveat}
        </div>
      )}
    </div>
  );
}

interface SelStep {
  pass: string;
  arr: number[];
  minIdx: number;
  swapped: string;
  comps: number;
}

function buildSelectionTrace(initial: number[]): SelStep[] {
  const a = [...initial];
  const steps: SelStep[] = [{ pass: "البداية", arr: [...a], minIdx: -1, swapped: "لا يوجد", comps: 0 }];
  for (let i = 0; i < a.length - 1; i++) {
    let min = i;
    let comps = 0;
    for (let j = i + 1; j < a.length; j++) {
      comps++;
      if (a[j] < a[min]) min = j;
    }
    const swapped = min === i ? `بدون تغيير (A[${i}]=${a[i]})` : `تبديل A[${i}]=${a[i]} مع A[${min}]=${a[min]}`;
    const tmp = a[i];
    a[i] = a[min];
    a[min] = tmp;
    steps.push({ pass: `i = ${i}`, arr: [...a], minIdx: i, swapped, comps });
  }
  return steps;
}

const STRING_PRESETS = [
  { id: "notice", label: "NOBODY_NOTICE / NOT (سبورة #3862)", text: "NOBODY_NOTICE", pattern: "NOT" },
  { id: "bin", label: "ثنائي / 001011 (L3-S008)", text: "10010101101001100101111010", pattern: "001011" },
  { id: "worst", label: "أسوأ حالة aaa...ah / aaah", text: "aaaaaaaaah", pattern: "aaah" }
];

interface MatchShift {
  i: number;
  matched: number;
  comps: number;
  found: boolean;
}

function computeStringShifts(text: string, pat: string): { shifts: MatchShift[]; foundAt: number; totalComps: number } {
  const shifts: MatchShift[] = [];
  let totalComps = 0;
  let foundAt = -1;
  for (let i = 0; i <= text.length - pat.length; i++) {
    let j = 0;
    let comps = 0;
    while (j < pat.length) {
      comps++;
      if (text[i + j] === pat[j]) {
        j++;
      } else {
        break;
      }
    }
    totalComps += comps;
    const found = j === pat.length;
    shifts.push({ i, matched: j, comps, found });
    if (found) {
      foundAt = i;
      break;
    }
  }
  return { shifts, foundAt, totalComps };
}

export function AlgTraceStudio() {
  const [mode, setMode] = useState<"selection" | "string">("selection");
  const [selInput, setSelInput] = useState("7, 5, 4, 2");
  const [strPresetId, setStrPresetId] = useState(STRING_PRESETS[0].id);
  const [shiftIdx, setShiftIdx] = useState(0);

  const selNums = useMemo(() => {
    const parsed = selInput
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n))
      .slice(0, 8);
    return parsed.length >= 2 ? parsed : [7, 5, 4, 2];
  }, [selInput]);
  const selSteps = useMemo(() => buildSelectionTrace(selNums), [selNums]);
  const totalSelComps = selSteps.reduce((acc, s) => acc + s.comps, 0);

  const strPreset = STRING_PRESETS.find((p) => p.id === strPresetId) || STRING_PRESETS[0];
  const matchRes = useMemo(() => computeStringShifts(strPreset.text, strPreset.pattern), [strPreset]);
  const activeShift = matchRes.shifts[Math.min(shiftIdx, matchRes.shifts.length - 1)] || matchRes.shifts[0];

  return (
    <div className="studio-body">
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`btn btn-sm ${mode === "selection" ? "btn-primary" : ""}`}
          onClick={() => setMode("selection")}
        >
          Selection Sort ([7,5,4,2])
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mode === "string" ? "btn-primary" : ""}`}
          onClick={() => setMode("string")}
        >
          Brute-Force String Matching
        </button>
      </div>

      {mode === "selection" ? (
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
            <label style={{ fontSize: "0.86rem" }}>المصفوفة (حتى 8 أرقام):</label>
            <input
              type="text"
              dir="ltr"
              value={selInput}
              onChange={(e) => setSelInput(e.target.value)}
              style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--ln)", background: "var(--sf2)", color: "var(--ink)", width: 200 }}
            />
            <span style={{ fontSize: "0.84rem", color: "var(--ink-m)" }}>
              إجمالي المقارنات: <b dir="ltr" style={{ color: "var(--acc)" }}>{totalSelComps}</b> ({selNums.length}×{selNums.length - 1}/2)
            </span>
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {selSteps.map((st) => (
              <div key={st.pass} className="card" style={{ padding: "10px 12px", background: "var(--sf2)", border: "1px solid var(--ln)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <b dir="ltr" style={{ color: "var(--acc)", minWidth: 52 }}>{st.pass}</b>
                  <span dir="ltr" style={{ fontFamily: "monospace", fontWeight: 700 }}>[{st.arr.join(", ")}]</span>
                </div>
                <div style={{ fontSize: "0.82rem", color: "var(--ink-m)" }}>
                  {st.swapped} {st.comps > 0 ? `· ${st.comps} مقارنات` : ""}
                </div>
              </div>
            ))}
          </div>
          <div className="studio-note" style={{ marginTop: 10 }}>
            تنبيه: الشريحة L3-S005 كتبت Stability: yes، لكن Selection Sort المعتمد على Swap غير مستقر علمياً (مثال: [4a, 4b, 2] يصبح [2, 4b, 4a]).
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {STRING_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn-sm ${p.id === strPresetId ? "btn-primary" : ""}`}
                onClick={() => {
                  setStrPresetId(p.id);
                  setShiftIdx(0);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
            <button type="button" className="btn btn-sm" disabled={shiftIdx <= 0} onClick={() => setShiftIdx((s) => Math.max(0, s - 1))}>
              الإزاحة السابقة
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={shiftIdx >= matchRes.shifts.length - 1}
              onClick={() => setShiftIdx((s) => Math.min(matchRes.shifts.length - 1, s + 1))}
            >
              الإزاحة التالية ({activeShift.i}/{strPreset.text.length - strPreset.pattern.length})
            </button>
            <span style={{ fontSize: "0.84rem", color: "var(--ink-m)" }}>
              النتيجة: <b dir="ltr" style={{ color: "var(--acc)" }}>{matchRes.foundAt >= 0 ? `found at i=${matchRes.foundAt}` : "return -1"}</b> · إجمالي المقارنات: <b dir="ltr">{matchRes.totalComps}</b>
            </span>
          </div>

          <div className="card" dir="ltr" style={{ padding: 14, background: "var(--sf2)", border: "1px solid var(--ln)", fontFamily: "monospace", overflowX: "auto", textAlign: "left" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--ink-m)", marginBottom: 4 }}>Text T (n={strPreset.text.length}), Pattern P (m={strPreset.pattern.length})</div>
            <div style={{ display: "flex", gap: 2 }}>
              {strPreset.text.split("").map((ch, idx) => {
                const inWin = idx >= activeShift.i && idx < activeShift.i + strPreset.pattern.length;
                const rel = idx - activeShift.i;
                const isMatch = inWin && rel < activeShift.matched;
                const isFail = inWin && !activeShift.found && rel === activeShift.matched;
                return (
                  <span
                    key={idx}
                    style={{
                      display: "inline-flex",
                      flexDirection: "column",
                      alignItems: "center",
                      minWidth: 22,
                      padding: "3px 2px",
                      borderRadius: 4,
                      background: isMatch ? "rgba(20,184,166,0.28)" : isFail ? "rgba(244,63,94,0.28)" : "transparent",
                      border: inWin ? "1px solid var(--ln)" : "1px solid transparent"
                    }}
                  >
                    <b>{ch}</b>
                    <span style={{ fontSize: "0.62rem", color: "var(--ink-m)" }}>{idx}</span>
                  </span>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 2, marginTop: 6 }}>
              {Array.from({ length: activeShift.i }).map((_, k) => (
                <span key={k} style={{ display: "inline-block", minWidth: 22 }} />
              ))}
              {strPreset.pattern.split("").map((ch, k) => (
                <span
                  key={k}
                  style={{
                    display: "inline-flex",
                    justifyContent: "center",
                    minWidth: 22,
                    padding: "3px 2px",
                    borderRadius: 4,
                    fontWeight: 700,
                    background: k < activeShift.matched ? "rgba(20,184,166,0.35)" : k === activeShift.matched && !activeShift.found ? "rgba(244,63,94,0.35)" : "var(--sf)"
                  }}
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>

          <div className="studio-note" style={{ marginTop: 10 }}>
            في الإزاحة i={activeShift.i}: تطابقت {activeShift.matched} من {strPreset.pattern.length} أحرف، واستغرقت {activeShift.comps} مقارنات. تذكر: يزداد j عند التطابق، ويزداد i عند عدم التطابق!
          </div>
        </div>
      )}
    </div>
  );
}
