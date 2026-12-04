import type { ReactNode } from "react";
import type { CarOffer, CarQuery, FlightOffer, HotelOffer, HotelQuery, TourOffer, TourQuery } from "../../api/types";
import { cabinLabel, day, duration, plural, time } from "../../lib/format";

const place = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(", ");

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One flight leg, laid out like a ticket stub. */
export function ItineraryCard({ offer, leg, passengers }: { offer: FlightOffer; leg: "Outbound" | "Return"; passengers: number }) {
  const stops = offer.stops === 0 ? "Nonstop" : plural(offer.stops, "stop");
  return (
    <section className="stock ck-section ck-itinerary" aria-label={`${leg} flight`}>
      <div className="ck-itin-head">
        <h2 className="ck-h">{leg}</h2>
        <p className="muted">{day(offer.departureTime, true)}</p>
      </div>
      <div className="ck-route">
        <p>
          <span className="ck-time num">{time(offer.departureTime)}</span>
          <span className="ck-city">{offer.originCity}</span>
          <span className="muted">{offer.origin}</span>
        </p>
        <p className="ck-route-mid" aria-hidden="true">
          <span className="muted">{duration(offer.durationMinutes)}</span>
          <span className="ck-route-line" />
        </p>
        <p className="ck-route-end">
          <span className="ck-time num">{time(offer.arrivalTime)}</span>
          <span className="ck-city">{offer.destinationCity}</span>
          <span className="muted">{offer.destination}</span>
        </p>
      </div>
      <p className="muted">
        {[offer.airline, offer.flightNumber, stops, cabinLabel[offer.cabin] ?? offer.cabin, plural(passengers, "traveller")].join(" · ")}
      </p>
    </section>
  );
}

export function StayCard({ offer, query }: { offer: HotelOffer; query: HotelQuery }) {
  return (
    <section className="stock ck-section" aria-label="Your stay">
      <h2 className="ck-h">{offer.name}</h2>
      <p className="muted">{place(offer.city, offer.country)}</p>
      <dl className="summary">
        <Row label="Check in">{day(query.checkIn, true)}</Row>
        <Row label="Check out">{day(query.checkOut, true)}</Row>
        <Row label="Stay">
          {plural(query.nights, "night")}, {plural(query.guests, "guest")}
        </Row>
      </dl>
    </section>
  );
}

export function CarCard({ offer, query }: { offer: CarOffer; query: CarQuery }) {
  return (
    <section className="stock ck-section" aria-label="Your car">
      <h2 className="ck-h">{offer.name}</h2>
      <p className="muted">
        {offer.category} in {place(offer.city, offer.country)}
      </p>
      <dl className="summary">
        <Row label="Pick-up">{day(query.pickupDate, true)}</Row>
        <Row label="Drop-off">{day(query.dropoffDate, true)}</Row>
        <Row label="Rental">{plural(query.days, "day")}</Row>
        <Row label="Car">
          {plural(offer.seats, "seat")}, {plural(offer.bags, "bag")}, {offer.transmission.toLowerCase()}, {offer.fuel.toLowerCase()}
        </Row>
      </dl>
      {offer.features.length ? (
        <ul className="chips" aria-label="Features">
          {offer.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function TourCard({ offer, query }: { offer: TourOffer; query: TourQuery }) {
  return (
    <section className="stock ck-section" aria-label="Your tour">
      <h2 className="ck-h">{offer.name}</h2>
      <p className="muted">
        {offer.category} in {place(offer.city, offer.country)}
      </p>
      <dl className="summary">
        <Row label="Date">{day(query.date, true)}</Row>
        <Row label="Participants">{query.participants}</Row>
        <Row label="Duration">{offer.durationHours === 1 ? "1 hour" : `${offer.durationHours} hours`}</Row>
        {offer.meetingPoint ? <Row label="Meeting point">{offer.meetingPoint}</Row> : null}
        {offer.languages.length ? <Row label="Languages">{offer.languages.join(", ")}</Row> : null}
      </dl>
    </section>
  );
}
