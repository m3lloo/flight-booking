import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { Quote } from "../../api/types";
import { useAuth } from "../../context/AuthContext";
import { useMoney } from "../../context/Prefs";
import { Field } from "../ui";

export interface PromoState {
  input: string;
  /** The code sent with the cart; empty until the traveller presses Apply. */
  applied: string;
  error?: string;
}

interface Props {
  promo: PromoState;
  onPromo: (next: PromoState) => void;
  points: number;
  onPoints: (n: number) => void;
  pointsError?: string;
  quote: Quote | null;
  checking: boolean;
}

/** Promo code and loyalty points. Both are validated by the server through the quote. */
export function PromoPoints({ promo, onPromo, points, onPoints, pointsError, quote, checking }: Props) {
  const uid = useId();
  const money = useMoney();
  const { user } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);
  const [draft, setDraft] = useState(points ? String(points) : "");

  useEffect(() => {
    if (!user) {
      setBalance(null);
      return;
    }
    let live = true;
    api
      .loyalty()
      .then((l) => live && setBalance(l.balance))
      .catch(() => live && setBalance(null));
    return () => {
      live = false;
    };
  }, [user]);

  useEffect(() => {
    if (points === 0 && draft !== "" && Number(draft) !== 0) setDraft("");
    // The page resets points when the server refuses them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  const max = quote?.maxRedeemablePoints ?? 0;
  const apply = () => {
    const code = promo.input.trim().toUpperCase();
    onPromo({ input: code, applied: code });
  };
  const confirmed = quote?.promo && quote.promo.code === promo.applied ? quote.promo : null;

  return (
    <section className="stock ck-section" aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} className="ck-h">
        Promo and points
      </h2>

      <div className="ck-inline">
        <Field id={`${uid}-promo`} label="Promo code" error={promo.error}>
          {(a) => (
            <input
              {...a}
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              value={promo.input}
              onChange={(e) => onPromo({ ...promo, input: e.target.value, error: undefined })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  apply();
                }
              }}
            />
          )}
        </Field>
        {promo.applied ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => onPromo({ input: "", applied: "" })}>
            Remove
          </button>
        ) : (
          <button type="button" className="btn btn-quiet btn-small" onClick={apply} disabled={!promo.input.trim()}>
            Apply
          </button>
        )}
      </div>
      <p className="ck-status" role="status">
        {promo.applied && !promo.error
          ? confirmed
            ? `${confirmed.code} applied: ${confirmed.description} You save ${money(confirmed.discount)}.`
            : checking
              ? "Checking the code"
              : ""
          : ""}
      </p>

      {user ? (
        balance === null || balance > 0 ? (
          <div className="ck-points">
            <div className="ck-inline">
              <Field
                id={`${uid}-points`}
                label={balance === null ? "Points to use" : `Points to use (you have ${balance.toLocaleString("en-PH")})`}
                error={pointsError}
                hint={max ? `Up to ${max.toLocaleString("en-PH")} on this booking.` : undefined}
              >
                {(a) => (
                  <input
                    {...a}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={max || undefined}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      onPoints(Math.max(0, Math.floor(Number(e.target.value) || 0)));
                    }}
                  />
                )}
              </Field>
              <button
                type="button"
                className="btn btn-quiet btn-small"
                disabled={!max}
                onClick={() => {
                  setDraft(String(max));
                  onPoints(max);
                }}
              >
                Use the most
              </button>
            </div>
            <p className="ck-status" role="status">
              {quote && quote.pointsRedeemed > 0 ? `${quote.pointsRedeemed.toLocaleString("en-PH")} points take ${money(quote.pointsValue)} off.` : ""}
            </p>
          </div>
        ) : (
          <p className="muted">You have no points to use yet. This booking earns some.</p>
        )
      ) : (
        <p className="muted">
          <Link to="/login">Sign in</Link> to earn points on this booking and to spend the ones you have.
        </p>
      )}
    </section>
  );
}
