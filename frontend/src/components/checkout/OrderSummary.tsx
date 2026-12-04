import type { PaymentMethod, Quote, QuoteLine } from "../../api/types";
import { useMoney, usePrefs } from "../../context/Prefs";
import { money as phpMoney } from "../../lib/format";
import type { QuoteState } from "../../lib/useQuote";
import { Button } from "../ui";

interface Props {
  state: QuoteState;
  /** The id of the checkout form; the submit button here belongs to it. */
  formId: string;
  method: PaymentMethod;
  busy: boolean;
  /** Blocks the button, for example when the offer has expired. */
  blocked?: boolean;
  signedIn: boolean;
}

const GROUPS: Array<{ title: string; match: (l: QuoteLine) => boolean }> = [
  { title: "Flights", match: (l) => l.kind === "flight" },
  { title: "Stay", match: (l) => l.kind === "hotel" },
  { title: "Car", match: (l) => l.kind === "car" },
  { title: "Tour", match: (l) => l.kind === "tour" },
  { title: "Seats", match: (l) => l.kind === "seat" },
  { title: "Extras", match: (l) => l.kind === "extra" },
  { title: "Discounts", match: (l) => l.kind === "discount" || l.kind === "points" },
];

function whose(l: QuoteLine): string {
  const parts: string[] = [];
  if (l.passengerIndex !== null && l.passengerIndex !== undefined) parts.push(`Traveller ${l.passengerIndex + 1}`);
  if (l.leg) parts.push(l.leg === "out" ? "outbound" : "return");
  return parts.join(", ");
}

function Line({ line }: { line: QuoteLine }) {
  const money = useMoney();
  const who = whose(line);
  const detail = line.details?.direction ? `${line.details.direction}` : "";
  const sub = [who, detail, line.quantity > 1 && line.kind !== "discount" && line.kind !== "points" ? `${line.quantity} x ${money(line.unitPrice)}` : ""].filter(Boolean).join(", ");
  return (
    <li className="ck-line">
      <span className="ck-line-label">
        {line.label}
        {sub ? <span className="ck-line-sub">{sub}</span> : null}
      </span>
      <span className="ck-line-amount num">{line.kind === "seat" && line.amount === 0 ? "Free" : money(line.amount)}</span>
    </li>
  );
}

function Lines({ quote }: { quote: Quote }) {
  return (
    <>
      {GROUPS.map((g) => {
        const lines = quote.lines.filter(g.match);
        if (!lines.length) return null;
        return (
          <section key={g.title} className="ck-group" aria-label={g.title}>
            <h3>{g.title}</h3>
            <ul>
              {lines.map((l) => (
                <Line key={l.key} line={l} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** The priced order beside the form. It always keeps the last good quote on screen while a new one loads. */
export function OrderSummary({ state, formId, method, busy, blocked, signedIn }: Props) {
  const money = useMoney();
  const { currency } = usePrefs();
  const { quote, error, loading } = state;
  const later = method === "later";
  const hasDiscount = !!quote && quote.lines.some((l) => l.kind === "discount" || l.kind === "points");
  // Promo and points problems are shown next to their inputs.
  const general = error && !error.fields.promoCode && !error.fields.redeemPoints ? error : null;

  return (
    <aside className="stock ck-summary" aria-label="Order summary" aria-busy={loading}>
      <h2 className="ck-summary-title">Your order</h2>
      <div className="ck-summary-body">
        {quote ? (
          <Lines quote={quote} />
        ) : (
          <div className="ck-skeleton" aria-hidden="true">
            <span className="sk sk-l" />
            <span className="sk sk-m" />
            <span className="sk sk-l" />
            <span className="sk sk-s" />
          </div>
        )}
      </div>

      {hasDiscount && quote ? (
        <p className="ck-subtotal">
          <span>Before discounts</span>
          <span className="num">{money(quote.subtotal)}</span>
        </p>
      ) : null}

      <div className="ck-total" aria-live="polite" aria-atomic="true">
        <span>Total</span>
        <span className="num ck-total-amount">{quote ? money(quote.total) : "..."}</span>
      </div>
      <p className="ck-updating" aria-hidden="true" style={{ visibility: loading ? "visible" : "hidden" }}>
        Updating the price
      </p>
      {quote && currency !== "PHP" ? <p className="muted">Charged in PHP: {phpMoney(quote.total)}</p> : null}
      {quote && signedIn && quote.earnPoints > 0 ? <p className="muted">You will earn {quote.earnPoints.toLocaleString("en-PH")} points.</p> : null}
      {general ? (
        <p className="notice notice-error ck-summary-error" role="alert">
          {general.message}
          {quote ? " The price above may be out of date." : ""}
        </p>
      ) : null}

      <Button type="submit" form={formId} busy={busy} disabled={!quote || blocked} className="ck-submit">
        {later ? "Hold booking" : quote ? `Pay ${money(quote.total)}` : "Pay"}
      </Button>
      <p className="muted ck-fine">
        {later ? "Nothing is charged now. Pay before the hold ends or it is released." : "Prices are set by us and checked again when you pay."}
      </p>
    </aside>
  );
}
