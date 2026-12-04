import type { LoyaltySummary } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { formatStamp } from "../booking/helpers";
import { Button, Notice } from "../ui";

interface Props {
  data: LoyaltySummary | null;
  error: string | null;
  onRetry: () => void;
}

export function LoyaltyCard({ data, error, onRetry }: Props) {
  const money = useMoney();
  if (error)
    return (
      <section className="stock ac-panel" aria-labelledby="ac-loy">
        <h2 id="ac-loy" className="account-h">
          Pasaje points
        </h2>
        <Notice tone="error">{error}</Notice>
        <Button variant="quiet" className="btn-small" onClick={onRetry}>
          Try again
        </Button>
      </section>
    );
  if (!data)
    return (
      <section className="stock ac-panel" aria-busy="true" aria-label="Loading points">
        <span className="sk sk-s" />
        <span className="sk sk-l" />
        <span className="sk sk-m" />
      </section>
    );

  const next = data.nextTier;
  const target = data.lifetime + (next?.pointsNeeded ?? 0);
  const pct = next && target > 0 ? Math.min(100, Math.round((data.lifetime / target) * 100)) : 100;
  return (
    <section className="stock ac-panel ac-loyalty" aria-labelledby="ac-loy">
      <div className="ac-section-head">
        <h2 id="ac-loy" className="account-h">
          Pasaje points
        </h2>
        <span className="ac-chip ac-chip-tier">{data.tier} tier</span>
      </div>
      <p className="ac-points">
        <span className="num">{data.balance.toLocaleString("en-PH")}</span> points
        <span className="muted"> worth {money(data.balanceValue)}</span>
      </p>
      <div
        className="ac-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={next ? `Progress to ${next.name} tier` : "Top tier reached"}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="muted">
        {next
          ? `${next.pointsNeeded.toLocaleString("en-PH")} more points to reach ${next.name}.`
          : "You are at the top tier."}
      </p>
      <p className="muted">
        Earn points on every booking (x{data.earnMultiplier} at your tier). Each point takes {money(data.pointValue)} off at checkout.
      </p>
      {data.history.length ? (
        <ul className="ac-history" aria-label="Recent points activity">
          {data.history.slice(0, 4).map((h, i) => (
            <li key={i}>
              <span>
                {h.note || h.kind}
                {h.createdAt ? <span className="muted"> {formatStamp(h.createdAt)}</span> : null}
              </span>
              <span className="num">
                {h.points > 0 ? "+" : ""}
                {h.points.toLocaleString("en-PH")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No points activity yet. Your first booking starts it.</p>
      )}
    </section>
  );
}
