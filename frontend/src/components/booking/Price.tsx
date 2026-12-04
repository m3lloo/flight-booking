import type { Booking } from "../../api/types";
import { useMoney } from "../../context/Prefs";

export function paymentNote(b: Booking): string | null {
  const paid = (b.payments ?? []).filter((p) => p.status === "paid" || p.status === "refunded" || p.status === "partially_refunded");
  const p = paid[paid.length - 1];
  if (!p) return b.status === "pending" ? "Not paid yet" : null;
  switch (p.method) {
    case "legacy":
      return "Paid before payments were recorded";
    case "card":
      return `Paid with ${p.cardBrand ?? "card"}${p.cardLast4 ? ` ending ${p.cardLast4}` : ""}`;
    case "gcash":
      return "Paid with GCash";
    case "maya":
      return "Paid with Maya";
    default:
      return "Paid";
  }
}

export function Price({ b }: { b: Booking }) {
  const money = useMoney();
  const show = (n: number) => (n < 0 ? `-${money(-n, b.currency)}` : money(n, b.currency));
  const note = paymentNote(b);
  const failed = b.status === "pending" && (b.payments ?? []).some((p) => p.status === "failed");
  return (
    <section className="stock ac-section" aria-labelledby="ac-price">
      <h2 id="ac-price" className="account-h">
        Price
      </h2>
      <dl className="summary">
        {(b.lines ?? []).map((l) => (
          <div key={l.key}>
            <dt>
              {l.label}
              {l.quantity > 1 && l.kind !== "discount" && l.kind !== "points" ? <span className="muted"> x {l.quantity}</span> : null}
            </dt>
            <dd className="num">{show(l.amount)}</dd>
          </div>
        ))}
        <div className="summary-total">
          <dt>Total</dt>
          <dd className="num">{money(b.totalPrice, b.currency)}</dd>
        </div>
      </dl>
      <ul className="ac-notes">
        {b.promoCode ? <li>Promo code {b.promoCode} applied.</li> : null}
        {b.pointsRedeemed ? <li>{b.pointsRedeemed.toLocaleString("en-PH")} points used.</li> : null}
        {note ? <li>{note}.</li> : null}
        {failed ? <li>The last payment attempt did not go through. You can try again.</li> : null}
        {b.refundAmount ? <li className="ac-refund">Refunded: {money(b.refundAmount, b.currency)}</li> : null}
      </ul>
    </section>
  );
}
