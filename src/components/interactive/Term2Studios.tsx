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
