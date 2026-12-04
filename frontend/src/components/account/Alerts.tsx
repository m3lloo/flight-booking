import { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { PriceAlert } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { formatStamp } from "../booking/helpers";
import { Button, Notice } from "../ui";
import { ConfirmDelete } from "./ConfirmDelete";
import { describeParams } from "./summary";

interface Props {
  items: PriceAlert[] | null;
  error: string | null;
  onRetry: () => void;
  onChange: (alert: PriceAlert) => void;
  onDeleted: (id: number) => void;
}

function status(a: PriceAlert): string {
  if (!a.active) return "Paused";
  return a.notifiedAt ? "Target reached" : "Watching";
}

export function Alerts({ items, error, onRetry, onChange, onDeleted }: Props) {
  const money = useMoney();
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [target, setTarget] = useState<PriceAlert | null>(null);

  async function check(a: PriceAlert) {
    setBusy(a.id);
    setMsg(null);
    try {
      const r = await api.checkAlert(a.id);
      onChange(r.alert);
      setMsg({
        tone: "info",
        text:
          r.price === null
            ? `No price found for ${a.label} right now. Try again later.`
            : r.notified
              ? `${a.label} is now ${money(r.price)}, at or under your target of ${money(a.targetPrice)}.`
              : `${a.label} is ${money(r.price)} now. Your target is ${money(a.targetPrice)}.`,
      });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof ApiError ? `${e.message}. Try again in a moment.` : "Could not check the price. Try again." });
    } finally {
      setBusy(null);
    }
  }

  async function toggle(a: PriceAlert) {
    setBusy(a.id);
    setMsg(null);
    try {
      onChange(await api.updateAlert(a.id, { active: !a.active }));
      setMsg({ tone: "info", text: a.active ? `Paused the alert for ${a.label}.` : `Watching ${a.label} again.` });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Could not update the alert. Try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="stock ac-panel" aria-labelledby="ac-alerts">
      <h2 id="ac-alerts" className="account-h">
        Price alerts
      </h2>
      <div aria-live="polite" className="ac-live">
        {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      </div>
      {error ? (
        <>
          <Notice tone="error">{error}</Notice>
          <Button variant="quiet" className="btn-small" onClick={onRetry}>
            Try again
          </Button>
        </>
      ) : items === null ? (
        <div aria-busy="true" aria-label="Loading price alerts">
          <span className="sk sk-l" />
        </div>
      ) : items.length === 0 ? (
        <p className="muted">No alerts yet. Set a target price on a flight or stay and we will watch it for you.</p>
      ) : (
        <ul className="ac-rows">
          {items.map((a) => (
            <li key={a.id}>
              <div className="ac-rows-main">
                <p className="ac-rows-title">
                  {a.label} <span className={`ac-chip ac-chip-alert-${!a.active ? "paused" : a.notifiedAt ? "hit" : "watch"}`}>{status(a)}</span>
                </p>
                <p className="muted">{describeParams(a.kind, a.params)}</p>
                <p className="muted">
                  Target <span className="num">{money(a.targetPrice)}</span>. Now{" "}
                  <span className="num">{a.lastPrice !== null ? money(a.lastPrice) : "not checked yet"}</span>.
                  {a.lastCheckedAt ? ` Checked ${formatStamp(a.lastCheckedAt)}.` : ""}
                  {a.notifiedAt ? ` Reached ${formatStamp(a.notifiedAt)}.` : ""}
                </p>
              </div>
              <div className="ac-rows-actions">
                <Button variant="quiet" className="btn-small" busy={busy === a.id} onClick={() => check(a)} aria-label={`Check the price now for ${a.label}`}>
                  Check now
                </Button>
                <Button variant="quiet" className="btn-small" disabled={busy === a.id} onClick={() => toggle(a)} aria-label={`${a.active ? "Pause" : "Resume"} the alert for ${a.label}`}>
                  {a.active ? "Pause" : "Resume"}
                </Button>
                <Button variant="quiet" className="btn-small" aria-label={`Delete the alert for ${a.label}`} onClick={() => setTarget(a)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDelete
        open={target !== null}
        title="Delete this price alert?"
        description={target ? `We will stop watching "${target.label}".` : ""}
        confirmLabel="Delete alert"
        onClose={() => setTarget(null)}
        onConfirm={async () => {
          if (!target) return;
          await api.deleteAlert(target.id);
          onDeleted(target.id);
          setMsg({ tone: "info", text: `Deleted the alert for ${target.label}.` });
        }}
      />
    </section>
  );
}
