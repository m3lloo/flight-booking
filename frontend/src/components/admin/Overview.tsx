import { useState } from "react";
import { api } from "../../api/client";
import type { AdminStats } from "../../api/types";
import { money } from "../../lib/format";
import { ErrorState, SkeletonRows, titleCase, useLoad } from "./common";
import { RevenueChart } from "./RevenueChart";

const PERIODS = [7, 30, 90] as const;
const num = new Intl.NumberFormat("en-PH");

interface Kpi {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
  lead?: boolean;
}

function kpis(s: AdminStats): Kpi[] {
  return [
    { label: "Revenue, net of refunds", value: money(s.revenue), lead: true },
    { label: "Bookings", value: num.format(s.bookings) },
    { label: "Confirmed", value: num.format(s.confirmed) },
    { label: "Pending", value: num.format(s.pending) },
    { label: "Cancelled", value: num.format(s.cancelled) },
    { label: "Average order", value: money(s.averageOrder) },
    { label: "Refunded", value: money(s.refunded) },
    { label: "Bookings today", value: num.format(s.bookingsToday) },
    { label: "New users", value: num.format(s.newUsers) },
    { label: "Loyalty points outstanding", value: num.format(s.pointsOutstanding) },
    {
      label: "Failed emails",
      value: num.format(s.emailFailures),
      warn: s.emailFailures > 0,
      hint: s.emailFailures > 0 ? "Check the SMTP settings. Guests may not be getting confirmations." : undefined,
    },
  ];
}

interface RankRow {
  label: string;
  value: number;
  text: string;
}

function Rank({ title, rows, empty }: { title: string; rows: RankRow[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="ad-rank stock" aria-label={title}>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.label}>
              <span className="ad-rank-label">{r.label}</span>
              <span className="ad-rank-text">{r.text}</span>
              <span className="ad-rank-bar" aria-hidden="true">
                <i style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const bookingsText = (n: number) => `${n} booking${n === 1 ? "" : "s"}`;

function Body({ s }: { s: AdminStats }) {
  const top = (rows: Array<{ label: string; count: number }>): RankRow[] => rows.map((r) => ({ label: r.label, value: r.count, text: bookingsText(r.count) }));
  const types: RankRow[] = s.byType
    .slice()
    .sort((a, b) => b.revenue - a.revenue)
    .map((t) => ({ label: titleCase(t.type), value: t.revenue, text: `${bookingsText(t.count)}, ${money(t.revenue)}` }));
  return (
    <>
      <dl className="ad-kpis">
        {kpis(s).map((k) => (
          <div key={k.label} className={`ad-kpi ${k.lead ? "is-lead" : ""} ${k.warn ? "is-warn" : ""}`}>
            <dt>{k.label}</dt>
            <dd>{k.value}</dd>
            {k.hint ? <p className="ad-kpi-hint">{k.hint}</p> : null}
          </div>
        ))}
      </dl>
      <section className="ad-card stock" aria-label="Revenue and bookings chart">
        <h2 className="ad-h">Revenue and bookings</h2>
        <RevenueChart series={s.series} />
      </section>
      <div className="ad-ranks">
        <Rank title="Confirmed bookings by type" rows={types} empty="No confirmed bookings in this period." />
        <Rank title="Top routes" rows={top(s.topRoutes)} empty="No flight bookings in this period." />
        <Rank title="Top hotels" rows={top(s.topHotels)} empty="No hotel bookings in this period." />
        <Rank title="Top promo codes" rows={top(s.topPromos)} empty="No promo codes used in this period." />
      </div>
    </>
  );
}

export function Overview() {
  const [days, setDays] = useState<number>(30);
  const { data, error, loading, reload } = useLoad(() => api.admin.stats(days), [days]);
  return (
    <div className="ad-stack">
      <div className="ad-toolbar">
        <div className="ad-seg" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={days === p} className="ad-seg-btn" onClick={() => setDays(p)}>
              {p} days
            </button>
          ))}
        </div>
        <p className="muted" role="status" aria-live="polite">
          {loading ? "Loading" : `Last ${days} days`}
        </p>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {!data && !error ? <SkeletonRows rows={8} /> : null}
      {data && !error ? (
        <div className={loading ? "ad-dim" : ""} aria-busy={loading}>
          <Body s={data} />
        </div>
      ) : null}
    </div>
  );
}
