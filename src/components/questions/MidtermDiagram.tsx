import React from "react";
import type {
  MidtermDiagramSpec,
  CpmDiagramSpec,
  BurndownDiagramSpec
} from "../../types";

interface MidtermDiagramProps {
  spec: MidtermDiagramSpec;
  showSolution?: boolean;
}

const CpmNetworkSvg: React.FC<{ spec: CpmDiagramSpec; showSolution?: boolean }> = ({
  spec,
  showSolution = false
}) => {
  const nodeMap = new Map(spec.nodes.map((n) => [n.id, n]));
  const boxW = 92;
  const boxH = 54;
  const maxX = Math.max(...spec.nodes.map((n) => n.x)) + boxW + 30;
  const maxY = Math.max(...spec.nodes.map((n) => n.y)) + boxH + 30;
  const vbW = Math.max(660, maxX);
  const vbH = Math.max(290, maxY);

  const hasTiming = spec.nodes.some((n) => typeof n.es === "number");

  return (
    <div className="mid-diagram-card" dir="ltr">
      {spec.title && (
        <div className="mid-diagram-title" dir="rtl">
          {spec.title}
        </div>
      )}
      <div className="mid-diagram-scroll">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="mid-diagram-svg"
          role="img"
          aria-label={spec.title || "مخطط شبكة المسار الحرج CPM"}
        >
          <defs>
            <marker
              id="cpm-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--ink-m)" />
            </marker>
            <marker
              id="cpm-arrow-crit"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--acc)" />
            </marker>
          </defs>

          {spec.edges.map(([fromId, toId], idx) => {
            const from = nodeMap.get(fromId);
            const to = nodeMap.get(toId);
            if (!from || !to) return null;
            const x1 = from.x + boxW;
            const y1 = from.y + boxH / 2;
            const x2 = to.x - 2;
            const y2 = to.y + boxH / 2;
            const isCritEdge = Boolean(showSolution && from.critical && to.critical);
            return (
              <line
                key={`${fromId}-${toId}-${idx}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isCritEdge ? "var(--acc)" : "var(--ink-m)"}
                strokeWidth={isCritEdge ? 2.4 : 1.6}
                markerEnd={isCritEdge ? "url(#cpm-arrow-crit)" : "url(#cpm-arrow)"}
                opacity={isCritEdge ? 1 : 0.78}
              />
            );
          })}

          {spec.nodes.map((node) => {
            const isCrit = Boolean(showSolution && node.critical);
            return (
              <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                <rect
                  x={0}
                  y={0}
                  width={boxW}
                  height={boxH}
                  rx={8}
                  fill={isCrit ? "color-mix(in srgb, var(--acc) 14%, var(--card))" : "var(--card)"}
                  stroke={isCrit ? "var(--acc)" : "var(--bd-s)"}
                  strokeWidth={isCrit ? 2.2 : 1.5}
                />
                <text
                  x={boxW / 2}
                  y={21}
                  textAnchor="middle"
                  fill="var(--ink)"
                  fontSize="14"
                  fontWeight="800"
                >
                  {node.label || node.id}
                </text>
                <text
                  x={boxW / 2}
                  y={41}
                  textAnchor="middle"
                  fill={isCrit ? "var(--acc)" : "var(--ink-m)"}
                  fontSize="12.5"
                  fontWeight="700"
                >
                  {node.duration > 0 ? `${node.duration}` : "0"}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {showSolution && hasTiming && (
        <div className="mid-cpm-table-wrap" dir="rtl">
          <table className="mid-cpm-table">
            <thead>
              <tr>
                <th>النشاط</th>
                <th>المدة</th>
                <th>ES</th>
                <th>EF</th>
                <th>LS</th>
                <th>LF</th>
                <th>السماح (Float)</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {spec.nodes.map((n) => (
                <tr key={n.id} className={n.critical ? "is-crit" : ""}>
                  <td><strong>{n.label || n.id}</strong></td>
                  <td>{n.duration}</td>
                  <td>{n.es ?? "-"}</td>
                  <td>{n.ef ?? "-"}</td>
                  <td>{n.ls ?? "-"}</td>
                  <td>{n.lf ?? "-"}</td>
                  <td><strong>{n.float ?? "-"}</strong></td>
                  <td>{n.critical ? "حرج" : "غير حرج"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const LifecycleCurvesSvg: React.FC<{ title?: string; showSolution?: boolean }> = ({
  title,
  showSolution = false
}) => {
  return (
    <div className="mid-diagram-card" dir="rtl">
      {title && <div className="mid-diagram-title">{title}</div>}
      {!showSolution ? (
        <div className="mid-diagram-hint">
          حاول رسم المنحنيات الثلاثة على ورقة (محور المراحل الأربع: البدء، التنظيم والإعداد، التنفيذ، الإغلاق) ثم اضغط «اكشف الإجابة النموذجية» لمقارنة رسمك.
        </div>
      ) : (
        <div className="mid-diagram-scroll" dir="ltr">
          <svg
            viewBox="0 0 660 280"
            className="mid-diagram-svg"
            role="img"
            aria-label="منحنيات خصائص دورة حياة المشروع"
          >
            {/* Grid & phase dividers */}
            <line x1="60" y1="220" x2="620" y2="220" stroke="var(--bd-s)" strokeWidth="2" />
            <line x1="60" y1="25" x2="60" y2="220" stroke="var(--bd-s)" strokeWidth="2" />
            {[200, 340, 480].map((x) => (
              <line
                key={x}
                x1={x}
                y1="25"
                x2={x}
                y2="220"
                stroke="var(--bd)"
                strokeDasharray="4 4"
                strokeWidth="1.2"
              />
            ))}

            {/* Phase labels (RTL reading order or chronological L->R clearly labeled in Arabic) */}
            <text x="130" y="242" textAnchor="middle" fill="var(--ink-m)" fontSize="12" fontWeight="700">
              1. بداية المشروع
            </text>
            <text x="270" y="242" textAnchor="middle" fill="var(--ink-m)" fontSize="12" fontWeight="700">
              2. التنظيم والإعداد
            </text>
            <text x="410" y="242" textAnchor="middle" fill="var(--ink-m)" fontSize="12" fontWeight="700">
              3. تنفيذ العمل
            </text>
            <text x="550" y="242" textAnchor="middle" fill="var(--ink-m)" fontSize="12" fontWeight="700">
              4. إغلاق المشروع
            </text>

            {/* Curve 1: Cost & Staffing (peaks in Execution) */}
            <path
              d="M 65 212 C 180 205, 250 130, 390 48 C 470 40, 520 120, 610 212"
              fill="none"
              stroke="var(--acc)"
              strokeWidth="3"
            />
            <text x="385" y="36" textAnchor="middle" fill="var(--acc)" fontSize="12" fontWeight="800">
              التكلفة والموظفون (ذروة بالتنفيذ)
            </text>

            {/* Curve 2: Risk & Stakeholder influence (high at start, drops toward end) */}
            <path
              d="M 65 55 C 190 65, 340 140, 610 208"
              fill="none"
              stroke="var(--ok)"
              strokeWidth="2.8"
            />
            <text x="165" y="52" textAnchor="middle" fill="var(--ok)" fontSize="12" fontWeight="800">
              المخاطر وتأثير أصحاب المصلحة
            </text>

            {/* Curve 3: Cost of Changes (low at start, spikes sharply toward end) */}
            <path
              d="M 65 205 C 260 198, 430 165, 610 46"
              fill="none"
              stroke="var(--err)"
              strokeWidth="2.8"
              strokeDasharray="7 4"
            />
            <text x="530" y="42" textAnchor="middle" fill="var(--err)" fontSize="12" fontWeight="800">
              تكلفة التغيير (ذروة بالإغلاق)
            </text>

            {/* Y-axis label */}
            <text
              x="22"
              y="125"
              textAnchor="middle"
              fill="var(--ink-m)"
              fontSize="12"
              fontWeight="700"
              transform="rotate(-90 22 125)"
            >
              مستوى التأثير / التكلفة
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

const BurndownSvg: React.FC<{ spec: BurndownDiagramSpec }> = ({ spec }) => {
  const iters = spec.iterations || ["T0", "T1", "T2", "T3", "T4", "T5"];
  const ideal = spec.ideal || [100, 80, 60, 40, 20, 0];
  const actual = spec.actual || [100, 88, 72, 54, 36, 18];
  const maxVal = Math.max(100, ...ideal, ...actual);

  const mapX = (i: number) => 70 + (i * 520) / Math.max(1, iters.length - 1);
  const mapY = (v: number) => 210 - (v / maxVal) * 165;

  const idealPts = ideal.map((v, i) => `${mapX(i)},${mapY(v)}`).join(" ");
  const actualPts = actual.map((v, i) => `${mapX(i)},${mapY(v)}`).join(" ");

  return (
    <div className="mid-diagram-card" dir="rtl">
      {spec.title && <div className="mid-diagram-title">{spec.title}</div>}
      <div className="mid-diagram-scroll" dir="ltr">
        <svg viewBox="0 0 640 265" className="mid-diagram-svg" role="img" aria-label="مخطط الحرق Burndown">
          <line x1="70" y1="210" x2="595" y2="210" stroke="var(--bd-s)" strokeWidth="2" />
          <line x1="70" y1="35" x2="70" y2="210" stroke="var(--bd-s)" strokeWidth="2" />
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1="65" y1={mapY(v)} x2="595" y2={mapY(v)} stroke="var(--bd)" strokeDasharray="4 4" strokeWidth="1" />
              <text x="58" y={mapY(v) + 4} textAnchor="end" fill="var(--ink-m)" fontSize="11.5">
                {v}
              </text>
            </g>
          ))}
          {iters.map((lbl, i) => (
            <text key={lbl} x={mapX(i)} y="232" textAnchor="middle" fill="var(--ink-m)" fontSize="11.5" fontWeight="700">
              {lbl}
            </text>
          ))}

          <polyline fill="none" stroke="var(--ok)" strokeWidth="2.5" strokeDasharray="7 5" points={idealPts} />
          <polyline fill="none" stroke="var(--acc)" strokeWidth="3" points={actualPts} />
          {actual.map((v, i) => (
            <circle key={i} cx={mapX(i)} cy={mapY(v)} r="4.5" fill="var(--acc)" />
          ))}

          <line x1="160" y1="252" x2="190" y2="252" stroke="var(--ok)" strokeWidth="2.5" strokeDasharray="6 4" />
          <text x="196" y="256" fill="var(--ok)" fontSize="11.5" fontWeight="700">المخطط المثالي (Ideal)</text>
          <line x1="360" y1="252" x2="390" y2="252" stroke="var(--acc)" strokeWidth="3" />
          <text x="396" y="256" fill="var(--acc)" fontSize="11.5" fontWeight="700">العمل الفعلي المتبقي (Actual)</text>
        </svg>
      </div>
    </div>
  );
};

export const MidtermDiagram: React.FC<MidtermDiagramProps> = ({ spec, showSolution }) => {
  if (spec.kind === "cpm_network") {
    return <CpmNetworkSvg spec={spec} showSolution={showSolution} />;
  }
  if (spec.kind === "lifecycle_curves") {
    return <LifecycleCurvesSvg title={spec.title} showSolution={showSolution} />;
  }
  if (spec.kind === "burndown") {
    return <BurndownSvg spec={spec} />;
  }
  return null;
};
