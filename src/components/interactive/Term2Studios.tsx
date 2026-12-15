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
