import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { AdminStats } from "../../api/types";
import { money } from "../../lib/format";
import { EmptyState } from "./common";

type Day = AdminStats["series"][number];

const W = 760;
const H = 280;
const PAD = { l: 58, r: 40, t: 14, b: 30 };
const IW = W - PAD.l - PAD.r;
const IH = H - PAD.t - PAD.b;
const TICKS = 4;

function niceMax(max: number): number {
  if (max <= 0) return TICKS;
  const raw = max / TICKS;
  const e = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * e).find((s) => s >= raw) ?? 10 * e;
  return step * TICKS;
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(+n.toFixed(1));
}

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", day: "numeric", month: "short" });
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function RevenueChart({ series }: { series: Day[] }) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);
  const n = series.length;
  const empty = n === 0 || series.every((d) => d.revenue === 0 && d.bookings === 0);

  if (empty) {
    return <EmptyState title="No data yet">Revenue and bookings will chart here once guests start booking in this period.</EmptyState>;
  }

  const rMax = niceMax(Math.max(...series.map((d) => d.revenue)));
  const bMax = Math.max(TICKS, Math.ceil(Math.max(...series.map((d) => d.bookings)) / TICKS) * TICKS);
  const band = IW / n;
  const x = (i: number) => PAD.l + band * (i + 0.5);
  const yr = (v: number) => PAD.t + IH - (v / rMax) * IH;
  const yb = (v: number) => PAD.t + IH - (v / bMax) * IH;
  const line = series.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${yr(d.revenue).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)} ${PAD.t + IH} L${x(0).toFixed(1)} ${PAD.t + IH} Z`;
  const every = Math.ceil(n / 6);
  const barW = Math.max(1.5, Math.min(band * 0.62, 28));
  const day = active === null ? null : series[active];

  const total = series.reduce((s, d) => s + d.revenue, 0);
  const count = series.reduce((s, d) => s + d.bookings, 0);

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setActive(Math.max(0, Math.min(n - 1, Math.floor((px - PAD.l) / band))));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    const cur = active ?? n - 1;
    let next = cur;
    if (e.key === "ArrowRight") next = Math.min(n - 1, cur + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, cur - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else return;
    e.preventDefault();
    setActive(next);
  }

  const left = active === null ? 0 : Math.max(14, Math.min(86, (x(active) / W) * 100));

  return (
    <figure className="ad-chart">
      <figcaption id={titleId} className="ad-chart-cap">
        <span className="ad-key">
          <i className="ad-key-line" aria-hidden="true" /> Revenue (left axis)
        </span>
        <span className="ad-key">
          <i className="ad-key-bar" aria-hidden="true" /> Bookings per day (right axis)
        </span>
      </figcaption>
      <div className="ad-chart-box">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="ad-chart-svg"
          role="group"
          aria-labelledby={titleId}
          aria-roledescription="chart"
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? n - 1)}
          onBlur={() => setActive(null)}
        >
          {Array.from({ length: TICKS + 1 }, (_, i) => {
            const y = PAD.t + IH - (IH / TICKS) * i;
            return (
              <g key={i}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} className="ad-grid" />
                <text x={PAD.l - 8} y={y + 4} textAnchor="end" className="ad-axis">
                  {`₱${compact((rMax / TICKS) * i)}`}
                </text>
                <text x={W - PAD.r + 8} y={y + 4} className="ad-axis">
                  {(bMax / TICKS) * i}
                </text>
              </g>
            );
          })}
          {series.map((d, i) => (
            <rect
              key={d.date}
              x={x(i) - barW / 2}
              y={yb(d.bookings)}
              width={barW}
              height={PAD.t + IH - yb(d.bookings)}
              className={`ad-bar ${i === active ? "is-on" : ""}`}
            />
          ))}
          <path d={area} className="ad-area" />
          <path d={line} className="ad-line" />
          {series.map((d, i) =>
            i % every === 0 || i === n - 1 ? (
              <text key={d.date} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="ad-axis">
                {shortDate(d.date)}
              </text>
            ) : null,
          )}
          {active !== null ? (
            <g>
              <line x1={x(active)} x2={x(active)} y1={PAD.t} y2={PAD.t + IH} className="ad-cursor" />
              <circle cx={x(active)} cy={yr(series[active].revenue)} r={4} className="ad-dot" />
            </g>
          ) : null}
        </svg>
        {day ? (
          <div className="ad-tip" style={{ left: `${left}%` }} aria-hidden="true">
            <strong>{longDate(day.date)}</strong>
            <span>Revenue {money(day.revenue)}</span>
            <span>
              {day.bookings} booking{day.bookings === 1 ? "" : "s"}
            </span>
          </div>
        ) : null}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {day ? `${longDate(day.date)}: ${money(day.revenue)} revenue, ${day.bookings} bookings.` : ""}
      </p>
      <p className="visually-hidden">
        Over {n} days: {money(total)} revenue and {count} bookings. Focus the chart and use the arrow keys to read each day.
      </p>
      <table className="visually-hidden">
        <caption>Revenue and bookings per day</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Revenue</th>
            <th scope="col">Bookings</th>
          </tr>
        </thead>
        <tbody>
          {series.map((d) => (
            <tr key={d.date}>
              <th scope="row">{d.date}</th>
              <td>{money(d.revenue)}</td>
              <td>{d.bookings}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
