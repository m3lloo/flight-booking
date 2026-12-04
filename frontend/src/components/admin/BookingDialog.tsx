import { useEffect, useId, useState, type ReactNode } from "react";
import { api } from "../../api/client";
import type { Booking, BookingPayment } from "../../api/types";
import { money } from "../../lib/format";
import { Dialog } from "../Dialog";
import { Button, Notice } from "../ui";
import { Chip } from "./Chip";
import { ErrorState, SkeletonRows, dateTimeText, errText, stampText, titleCase, useLoad } from "./common";

function itinerary(b: Booking): string[] {
  const out: string[] = [];
  const it = b.item;
  const flight = (f: { flightNumber?: string; airline?: string; origin?: string; destination?: string; departureTime?: string; cabin?: string }, tag: string) =>
    `${tag}: ${f.airline ?? ""} ${f.flightNumber ?? ""}, ${f.origin ?? ""} to ${f.destination ?? ""}, ${f.departureTime ? dateTimeText(f.departureTime) : ""}${f.cabin ? `, ${titleCase(f.cabin)}` : ""}`;
  if ((b.type === "flight" || b.type === "bundle") && it) out.push(flight(it, "Outbound"));
  if (b.returnItem) out.push(flight(b.returnItem, "Return"));
  const stay = b.type === "bundle" ? b.hotel : b.type === "hotel" ? it : null;
  if (stay) {
    const rooms = `${b.rooms} room${b.rooms === 1 ? "" : "s"}${b.roomType ? `, ${titleCase(b.roomType)}` : ""}`;
    const when = b.checkIn && b.checkOut ? `${dateTimeText(b.checkIn)} to ${dateTimeText(b.checkOut)}` : "";
    out.push(`Stay: ${stay.name ?? ""}, ${stay.city ?? ""}. ${when}. ${rooms}`);
  }
  if (b.type === "car" && it) out.push(`Car: ${it.name ?? ""}, ${it.city ?? ""}. ${b.checkIn ? dateTimeText(b.checkIn) : ""} to ${b.checkOut ? dateTimeText(b.checkOut) : ""}`);
  if (b.type === "tour" && it) out.push(`Tour: ${it.name ?? ""}, ${it.city ?? ""}. ${b.checkIn ? dateTimeText(b.checkIn) : ""}. ${b.passengers} participant${b.passengers === 1 ? "" : "s"}`);
  return out;
}

/** Money the guest has actually paid and not had back. */
function heldAmount(payments: BookingPayment[] | undefined): number {
  return (payments ?? []).filter((p) => p.status === "paid" || p.status === "partially_refunded").reduce((s, p) => s + p.amount - p.refundedAmount, 0);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ad-sec">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function CancelPanel({ b, onCancelled }: { b: Booking; onCancelled: (b: Booking, refund: number) => void }) {
  const id = useId();
  const [percent, setPercent] = useState("100");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const held = heldAmount(b.payments);
  const n = Number(percent);
  const valid = percent.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100;
  const refund = valid ? Math.round(((held * n) / 100) * 100) / 100 : 0;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.admin.cancelBooking(b.reference, n);
      onCancelled(r.booking, r.refund);
    } catch (e) {
      setError(errText(e));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ad-cancel" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`}>Cancel this booking</h3>
      <p className="muted">
        {held > 0 ? `The guest has paid ${money(held, b.currency)}.` : "No payment has been taken, so there is nothing to refund."} Cancelling releases the stock and emails the guest.
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {held > 0 ? (
        <div className="field ad-pct">
          <label htmlFor={`${id}-pct`}>Refund percent (0 to 100)</label>
          <input
            id={`${id}-pct`}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={1}
            value={percent}
            aria-invalid={!valid || undefined}
            aria-describedby={`${id}-amt`}
            onChange={(e) => {
              setPercent(e.target.value);
              setConfirm(false);
            }}
          />
          <span id={`${id}-amt`} className="field-note" aria-live="polite">
            {valid ? `Refund ${money(refund, b.currency)}, keep ${money(held - refund, b.currency)}` : "Enter a whole number from 0 to 100"}
          </span>
        </div>
      ) : null}
      {!confirm ? (
        <Button variant="quiet" className="ad-danger" disabled={held > 0 && !valid} onClick={() => setConfirm(true)}>
          Cancel booking
        </Button>
      ) : (
        <div className="ad-confirm" role="group" aria-label="Confirm cancellation">
          <p>
            Cancel {b.reference}
            {held > 0 ? ` and refund ${money(refund, b.currency)}` : ""}? This cannot be undone.
          </p>
          <div className="ad-actions">
            <Button className="ad-danger-solid" busy={busy} onClick={run} data-autofocus>
              Yes, cancel booking
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => setConfirm(false)}>
              Keep booking
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function Detail({ b, onCancelled }: { b: Booking; onCancelled: (b: Booking, refund: number) => void }) {
  const cancellable = b.status === "pending" || b.status === "confirmed";
  return (
    <div className="ad-detail">
      <div className="ad-detail-head">
        <Chip value={b.status} />
        <Chip value={b.paymentStatus} />
        <span className="muted">
          {titleCase(b.type)} booked {stampText(b.createdAt)}
        </span>
      </div>
      <div className="ad-detail-grid">
        <Section title="Guest">
          <p>
            {b.guestName}
            <span className="ad-sub">{b.guestEmail}</span>
            {b.guestPhone ? <span className="ad-sub">{b.guestPhone}</span> : null}
          </p>
        </Section>
        <Section title="Itinerary">
          <ul className="ad-plain">
            {itinerary(b).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Section>
      </div>

      {b.travellers && b.travellers.length > 0 ? (
        <Section title="Travellers">
          <ol className="ad-plain">
            {b.travellers.map((t) => (
              <li key={t.position}>
                {t.fullName}
                {t.nationality ? <span className="ad-sub">{t.nationality}</span> : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {b.extras && b.extras.length > 0 ? (
        <Section title="Extras">
          <ul className="ad-plain">
            {b.extras.map((x, i) => (
              <li key={`${x.code}-${i}`} className="ad-split">
                <span>
                  {x.name}
                  {x.quantity > 1 ? ` x ${x.quantity}` : ""}
                </span>
                <span>{money(x.totalPrice, b.currency)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Price">
        <table className="ad-mini">
          <caption className="visually-hidden">Price lines</caption>
          <tbody>
            {(b.lines ?? []).map((l) => (
              <tr key={l.key}>
                <th scope="row">
                  {l.label}
                  {l.quantity > 1 ? ` x ${l.quantity}` : ""}
                </th>
                <td className="ad-num">{money(l.amount, b.currency)}</td>
              </tr>
            ))}
            {b.promoCode && !(b.lines ?? []).some((l) => l.kind === "discount") && b.discountTotal ? (
              <tr>
                <th scope="row">Promo {b.promoCode}</th>
                <td className="ad-num">{money(-b.discountTotal, b.currency)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="ad-num">{money(b.totalPrice, b.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </Section>

      <Section title="Payments">
        {b.payments && b.payments.length > 0 ? (
          <ul className="ad-plain">
            {b.payments.map((p, i) => (
              <li key={i} className="ad-split">
                <span>
                  {p.method === "card" && p.cardBrand ? `${p.cardBrand} ending ${p.cardLast4 ?? ""}` : titleCase(p.method)}
                  <span className="ad-sub">
                    {titleCase(p.status)}
                    {p.paidAt ? `, ${stampText(p.paidAt)}` : ""}
                    {p.refundedAmount > 0 ? `, refunded ${money(p.refundedAmount, p.currency)}` : ""}
                  </span>
                </span>
                <span>{money(p.amount, p.currency)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No payments recorded.</p>
        )}
      </Section>

      {b.status === "cancelled" ? (
        <Notice>
          Cancelled{b.cancelledAt ? ` ${stampText(b.cancelledAt)}` : ""}
          {b.cancelReason ? `. ${b.cancelReason}` : ""}
          {b.refundAmount ? `. Refunded ${money(b.refundAmount, b.currency)}.` : "."}
        </Notice>
      ) : null}
      {cancellable ? <CancelPanel b={b} onCancelled={onCancelled} /> : null}
    </div>
  );
}

export function BookingDialog({ reference, onClose, onChanged }: { reference: string; onClose: () => void; onChanged: () => void }) {
  const { data, error, reload } = useLoad(() => api.admin.booking(reference), [reference]);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setBooking(data);
  }, [data]);

  function cancelled(b: Booking, refund: number) {
    setBooking(b);
    setMessage(`Booking cancelled. Refunded ${money(refund, b.currency)}.`);
    onChanged();
  }

  return (
    <Dialog open onClose={onClose} size="lg" title={`Booking ${reference}`} description="Full details and staff actions." footer={<Button variant="quiet" onClick={onClose}>Close</Button>}>
      {message ? <Notice>{message}</Notice> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {!booking && !error ? <SkeletonRows rows={5} /> : null}
      {booking ? <Detail b={booking} onCancelled={cancelled} /> : null}
    </Dialog>
  );
}
