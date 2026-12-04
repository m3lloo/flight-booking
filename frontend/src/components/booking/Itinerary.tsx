import { ArrowRight } from "@phosphor-icons/react";
import type { Booking, FlightItem } from "../../api/types";
import { cabinLabel, day, nightsBetween, plural, time } from "../../lib/format";

const ROOM: Record<string, string> = { standard: "Standard room", deluxe: "Deluxe room", suite: "Suite" };

function FlightLeg({ label, f }: { label: string; f: Partial<FlightItem> }) {
  return (
    <li className="ac-leg">
      <p className="ac-eyebrow">{label}</p>
      <div className="ac-route">
        <div>
          <p className="ac-time num">{f.departureTime ? time(f.departureTime) : ""}</p>
          <p className="ac-code">{f.origin}</p>
          <p className="muted">{f.originCity}</p>
        </div>
        <ArrowRight size={20} aria-label="to" />
        <div>
          <p className="ac-time num">{f.arrivalTime ? time(f.arrivalTime) : ""}</p>
          <p className="ac-code">{f.destination}</p>
          <p className="muted">{f.destinationCity}</p>
        </div>
      </div>
      <p className="muted">
        {f.departureTime ? `${day(f.departureTime, true)}. ` : ""}
        {[f.airline, f.flightNumber, f.cabin ? (cabinLabel[f.cabin] ?? f.cabin) : ""].filter(Boolean).join(", ")}
      </p>
    </li>
  );
}

function Stay({ b }: { b: Booking }) {
  const h = b.type === "bundle" ? b.hotel : b.item;
  if (!h || !b.checkIn || !b.checkOut) return null;
  const nights = nightsBetween(b.checkIn, b.checkOut);
  return (
    <div className="ac-leg">
      <p className="ac-eyebrow">Your stay</p>
      <h3 className="ac-leg-title">{h.name}</h3>
      <p className="muted">{[h.city, h.country].filter(Boolean).join(", ")}</p>
      <dl className="summary">
        <div>
          <dt>Check-in</dt>
          <dd>{day(b.checkIn, true)}</dd>
        </div>
        <div>
          <dt>Check-out</dt>
          <dd>{day(b.checkOut, true)}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{plural(nights, "night")}</dd>
        </div>
        <div>
          <dt>Room</dt>
          <dd>
            {plural(b.rooms || 1, "room")}
            {b.roomType ? `, ${ROOM[b.roomType] ?? b.roomType}` : ""}
          </dd>
        </div>
        <div>
          <dt>Guests</dt>
          <dd>{b.passengers}</dd>
        </div>
      </dl>
    </div>
  );
}

export function Itinerary({ b }: { b: Booking }) {
  const it = b.item;
  return (
    <section className="stock ac-section" aria-labelledby="ac-itin">
      <h2 id="ac-itin" className="account-h">
        {b.type === "flight" || b.type === "bundle" ? "Itinerary" : b.type === "hotel" ? "Your stay" : b.type === "car" ? "Your car" : "Your tour"}
      </h2>
      {(b.type === "flight" || b.type === "bundle") && it ? (
        <ul className="ac-legs">
          <FlightLeg label={b.returnItem ? "Outbound" : "Flight"} f={it} />
          {b.returnItem ? <FlightLeg label="Return" f={b.returnItem} /> : null}
        </ul>
      ) : null}
      {b.type === "bundle" || b.type === "hotel" ? <Stay b={b} /> : null}
      {b.type === "car" && it ? (
        <div className="ac-leg">
          <h3 className="ac-leg-title">{it.name}</h3>
          <p className="muted">
            {[it.category, it.transmission, it.fuel, it.seats ? `${it.seats} seats` : "", it.bags ? plural(it.bags, "bag") : ""].filter(Boolean).join(", ")}
          </p>
          <dl className="summary">
            <div>
              <dt>Pick-up</dt>
              <dd>{[b.checkIn ? day(b.checkIn, true) : "", it.city].filter(Boolean).join(", ")}</dd>
            </div>
            <div>
              <dt>Drop-off</dt>
              <dd>{[b.checkOut ? day(b.checkOut, true) : "", it.city].filter(Boolean).join(", ")}</dd>
            </div>
            {b.checkIn && b.checkOut ? (
              <div>
                <dt>Length</dt>
                <dd>{plural(Math.max(1, nightsBetween(b.checkIn, b.checkOut)), "day")}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
      {b.type === "tour" && it ? (
        <div className="ac-leg">
          <h3 className="ac-leg-title">{it.name}</h3>
          <p className="muted">{[it.category, it.durationHours ? `${it.durationHours} hours` : "", it.city].filter(Boolean).join(", ")}</p>
          <dl className="summary">
            <div>
              <dt>Date</dt>
              <dd>{b.checkIn ? day(b.checkIn, true) : ""}</dd>
            </div>
            <div>
              <dt>Meeting point</dt>
              <dd>{it.meetingPoint ?? "Sent with your confirmation"}</dd>
            </div>
            <div>
              <dt>Participants</dt>
              <dd>{b.passengers}</dd>
            </div>
          </dl>
        </div>
      ) : null}
    </section>
  );
}
