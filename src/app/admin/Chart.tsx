// Simple line chart drawn as SVG (no chart library, no browser JavaScript). Used by the Catalogue growth
// graph and the Traffic graph. Hovering a point shows its day and value.

export interface ChartSeries {
  name: string;
  color: string;
  data: number[];
  /** Soften the area under the line (for single-series charts). */
  fill?: boolean;
}

interface Props {
  labels: string[];
  series: ChartSeries[];
  /** Accessible description of the chart. */
  label: string;
  format?: (n: number) => string;
}

const W = 720;
const H = 240;
const PAD = { left: 54, right: 12, top: 14, bottom: 28 };

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export default function Chart({ labels, series, label, format = fmt }: Props) {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="none">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="chart-grid" />
          <text x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="chart-axis">
            {format(t)}
          </text>
        </g>
      ))}
      {series.map((s) =>
        s.fill && n > 0 ? (
          <polygon
            key={`${s.name}-area`}
            className="chart-area"
            fill={s.color}
            points={`${x(0)},${y(0)} ${s.data.map((v, i) => `${x(i)},${y(v)}`).join(" ")} ${x(n - 1)},${y(0)}`}
          />
        ) : null,
      )}
      {series.map((s) => (
        <g key={s.name}>
          {n > 1 && (
            <polyline
              className="chart-line"
              fill="none"
              stroke={s.color}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.data.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            />
          )}
          {s.data.map((v, i) => (
            <circle key={i} cx={x(i)} cy={y(v)} r={3} fill={s.color}>
              <title>{`${labels[i]}: ${s.name} ${format(v)}`}</title>
            </circle>
          ))}
        </g>
      ))}
      {n > 0 && (
        <>
          <text x={PAD.left} y={H - 8} className="chart-axis">
            {labels[0]}
          </text>
          <text x={W - PAD.right} y={H - 8} textAnchor="end" className="chart-axis">
            {labels[n - 1]}
          </text>
        </>
      )}
    </svg>
  );
}
