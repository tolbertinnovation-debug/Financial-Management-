import { ReactNode, useEffect, useRef, useState } from 'react';

/** Track an element's content width so SVG charts can be drawn at true pixel size. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round an axis max up to a "nice" number and return ~4 ticks. */
function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** Rounded-top column path: 4px radius at the data end, square at the baseline. */
function columnPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

function Tooltip({ tip, width }: { tip: TooltipState | null; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width - 180;
  return (
    <div className="chart-tooltip" style={{ left: flip ? undefined : tip.x + 12, right: flip ? width - tip.x + 12 : undefined, top: tip.y }}>
      {tip.content}
    </div>
  );
}

export function TableView({ caption, headers, rows }: { caption: string; headers: string[]; rows: (string | number)[][] }) {
  return (
    <details className="table-view">
      <summary>Show as table</summary>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const M = { top: 12, right: 16, bottom: 28, left: 56 };

export interface ColumnSeries {
  key: string;
  label: string;
  color: string; // CSS var
}

/** Grouped column chart (e.g. income vs spending per month). */
export function GroupedColumns<T extends Record<string, number | string>>(props: {
  data: T[];
  xKey: keyof T;
  xLabel: (v: string) => string;
  series: ColumnSeries[];
  format: (v: number) => string;
  formatAxis: (v: number) => string;
  height?: number;
  ariaLabel: string;
}) {
  const { data, xKey, xLabel, series, format, formatAxis, height = 240, ariaLabel } = props;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const values = data.flatMap((d) => series.map((s) => Number(d[s.key])));
  const ticks = niceTicks(0, Math.max(1, ...values));
  const yMax = ticks[ticks.length - 1];
  const innerW = width - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const band = innerW / data.length;
  const barW = Math.min(24, (band * 0.7 - 2 * (series.length - 1)) / series.length);
  const groupW = barW * series.length + 2 * (series.length - 1);
  const y = (v: number) => M.top + innerH - (v / yMax) * innerH;

  const tip: TooltipState | null =
    hover === null
      ? null
      : {
          x: M.left + band * hover + band / 2,
          y: M.top,
          content: (
            <>
              <div className="tt-title">{xLabel(String(data[hover][xKey]))}</div>
              {series.map((s) => (
                <div key={s.key} className="tt-row">
                  <span className="swatch" style={{ background: s.color }} />
                  <span>{s.label}</span>
                  <strong>{format(Number(data[hover][s.key]))}</strong>
                </div>
              ))}
            </>
          ),
        };

  return (
    <div className="chart" ref={ref}>
      <div className="legend">
        {series.map((s) => (
          <span key={s.key} className="legend-item">
            <span className="swatch" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="chart-plot">
        <svg width={width} height={height} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={M.left - 8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {formatAxis(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const gx = M.left + band * i + (band - groupW) / 2;
            return (
              <g key={i}>
                {hover === i && <rect x={M.left + band * i} y={M.top} width={band} height={innerH} className="hover-band" />}
                {series.map((s, j) => {
                  const v = Number(d[s.key]);
                  return <path key={s.key} d={columnPath(gx + j * (barW + 2), y(v), barW, y(0) - y(v))} fill={s.color} />;
                })}
                <text x={M.left + band * i + band / 2} y={height - 8} className="axis" textAnchor="middle">
                  {xLabel(String(d[xKey]))}
                </text>
                <rect
                  x={M.left + band * i}
                  y={M.top}
                  width={band}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onTouchStart={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
        <Tooltip tip={tip} width={width} />
      </div>
    </div>
  );
}

/** Single-series line + area wash with crosshair tooltip and end-value label. */
export function LineArea<T extends Record<string, number | string>>(props: {
  data: T[];
  xKey: keyof T;
  yKey: keyof T;
  xLabel: (v: string) => string;
  format: (v: number) => string;
  formatAxis: (v: number) => string;
  tooltipExtra?: (d: T) => ReactNode;
  height?: number;
  ariaLabel: string;
}) {
  const { data, xKey, yKey, xLabel, format, formatAxis, tooltipExtra, height = 240, ariaLabel } = props;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const vals = data.map((d) => Number(d[yKey]));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1;
  const ticks = niceTicks(lo - pad, hi + pad);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const right = 72; // room for end label
  const innerW = width - M.left - right;
  const innerH = height - M.top - M.bottom;
  const x = (i: number) => M.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => M.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
  const area = `${line}L${x(vals.length - 1)},${y(yMin)}L${x(0)},${y(yMin)}Z`;
  const last = vals.length - 1;
  // ~56px per x label so they never collide, always keeping the last one.
  const labelStep = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 56))));

  function onMove(e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const px = clientX - rect.left;
    const i = Math.round(((px - M.left) / innerW) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  const tip: TooltipState | null =
    hover === null
      ? null
      : {
          x: x(hover),
          y: M.top,
          content: (
            <>
              <div className="tt-title">{xLabel(String(data[hover][xKey]))}</div>
              <div className="tt-row">
                <strong>{format(vals[hover])}</strong>
              </div>
              {tooltipExtra?.(data[hover])}
            </>
          ),
        };

  return (
    <div className="chart" ref={ref}>
      <div className="chart-plot">
        <svg width={width} height={height} role="img" aria-label={ariaLabel} onMouseMove={onMove} onTouchStart={onMove} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={M.left - 8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {formatAxis(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i === last || (i % labelStep === 0 && last - i >= labelStep) ? (
              <text key={i} x={x(i)} y={height - 8} className="axis" textAnchor="middle">
                {xLabel(String(d[xKey]))}
              </text>
            ) : null,
          )}
          <path d={area} fill="var(--series-1)" opacity={0.1} />
          <path d={line} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(last)} cy={y(vals[last])} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
          <text x={x(last) + 10} y={y(vals[last])} className="end-label" dominantBaseline="middle">
            {formatAxis(vals[last])}
          </text>
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + innerH} className="crosshair" />
              <circle cx={x(hover)} cy={y(vals[hover])} r={5} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
            </>
          )}
        </svg>
        <Tooltip tip={tip} width={width} />
      </div>
    </div>
  );
}

/** Horizontal bars for ranked magnitudes (e.g. spending by category). Single series, value at the tip. */
export function HBars({ rows, format, max }: { rows: { label: string; value: number }[]; format: (v: number) => string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <span className="hbar-label">{r.label}</span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `calc((100% - 88px) * ${Math.max(0.01, r.value / top)})` }} />
            <span className="hbar-value">{format(r.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
