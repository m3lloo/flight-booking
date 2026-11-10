import type { Booking } from "../api/types";
import { day, money, plural, time } from "../lib/format";

/** A booking rendered as a boarding card: reference first, details ruled beneath. */
export function BookingCard({ booking }: { booking: Booking }) {
  const it = booking.item;
  const flight = booking.type === "flight";
  return (
    <article className="stock pass" aria-label={`Booking ${booking.reference}`}>
      <p className="muted">Booking reference</p>
      <p className="pass-ref num" aria-label={booking.reference.split("").join(" ")}>
        {booking.reference}
      </p>
      <p className="pass-status">{booking.status === "confirmed" ? "Confirmed" : booking.status}</p>

      <dl className="summary">
        {flight && it ? (
          <>
            <div>
              <dt>Route</dt>
              <dd>
                {it.originCity} to {it.destinationCity}
              </dd>
            </div>
            <div>
              <dt>Flight</dt>
              <dd>{it.flightNumber}</dd>
            </div>
            {it.departureTime ? (
              <div>
                <dt>Departs</dt>
                <dd>
                  {day(it.departureTime, true)}, {time(it.departureTime)}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Travellers</dt>
              <dd>{plural(booking.passengers, "traveller")}</dd>
            </div>
          </>
        ) : null}
        {!flight && it ? (
          <>
            <div>
              <dt>Hotel</dt>
              <dd>{it.name}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>{[it.city, it.country].filter(Boolean).join(", ")}</dd>
            </div>
            {booking.checkIn && booking.checkOut ? (
              <div>
                <dt>Stay</dt>
                <dd>
                  {day(booking.checkIn)} to {day(booking.checkOut)}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Guests</dt>
              <dd>{plural(booking.passengers, "guest")}</dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>Name</dt>
          <dd>{booking.guestName}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{booking.guestEmail}</dd>
        </div>
        <div className="summary-total">
          <dt>Total</dt>
          <dd className="num">{money(booking.totalPrice)}</dd>
        </div>
      </dl>
    </article>
  );
}
