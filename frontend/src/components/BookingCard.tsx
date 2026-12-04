import { useMoney } from "../context/Prefs";
import type { Booking } from "../api/types";
import { bookingTitle, bookingWhen, KIND_LABEL } from "./booking/helpers";
import { KindIcon, StatusChip } from "./booking/parts";

/** The compact summary of a booking: type, title, dates, status and total. */
export function BookingCard({ booking, headingLevel = 2 }: { booking: Booking; headingLevel?: 2 | 3 }) {
  const money = useMoney();
  const H = `h${headingLevel}` as "h2" | "h3";
  const when = bookingWhen(booking);
  const closed = booking.status === "cancelled" || booking.status === "expired";
  return (
    <article className="stock pass ac-card" aria-label={`Booking ${booking.reference}`}>
      <div className="ac-card-top">
        <span className="ac-card-kind">
          <KindIcon kind={booking.type} /> {KIND_LABEL[booking.type]}
        </span>
        <StatusChip status={booking.status} />
      </div>
      <p className="muted">Booking reference</p>
      <p className="pass-ref num ac-ref" aria-label={booking.reference.split("").join(" ")}>
        {booking.reference}
      </p>
      <H className="ac-card-title">{bookingTitle(booking)}</H>
      {when ? <p className="muted">{when}</p> : null}
      <dl className="summary">
        <div>
          <dt>Booked by</dt>
          <dd>{booking.guestName}</dd>
        </div>
        <div className="summary-total">
          <dt>{closed ? "Total, now closed" : "Total"}</dt>
          <dd className="num">{money(booking.totalPrice, booking.currency)}</dd>
        </div>
      </dl>
    </article>
  );
}
