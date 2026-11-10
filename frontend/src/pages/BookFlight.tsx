import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { GuestForm } from "../components/GuestForm";
import { useTitle } from "../components/ui";
import { cabinLabel, day, duration, money, plural, time } from "../lib/format";
import { loadSelection } from "../lib/selection";

export default function BookFlight() {
  useTitle("Book your flight");
  const navigate = useNavigate();
  const sel = loadSelection("flight");
  if (!sel) return <Navigate to="/flights" replace />;

  const { offer, query, searchId } = sel;
  const total = offer.price * query.passengers;

  return (
    <div className="container page">
      <h1 className="results-title">Book your flight</h1>
      <div className="book-grid">
        <GuestForm
          submitLabel={`Confirm booking, ${money(total, offer.currency)}`}
          onSubmit={async (guest) => {
            const booking = await api.bookFlight({ ...guest, searchId, offerId: offer.id, passengers: query.passengers });
            navigate(`/booking/${booking.reference}`, { replace: true, state: { booking } });
          }}
        />
        <aside className="stock ticket" aria-label="Your flight">
          <p className="muted">{day(offer.departureTime, true)}</p>
          <div className="ticket-route">
            <p>
              <span className="ticket-time num">{time(offer.departureTime)}</span>
              <span className="ticket-city">{offer.originCity}</span>
              <span className="muted">{offer.origin}</span>
            </p>
            <p aria-hidden="true" className="ticket-arrow">
              <svg width="28" height="12" viewBox="0 0 28 12" fill="none" stroke="currentColor" strokeWidth="1.2">
                <path d="M0 6h26M21 1l5 5-5 5" />
              </svg>
            </p>
            <p>
              <span className="ticket-time num">{time(offer.arrivalTime)}</span>
              <span className="ticket-city">{offer.destinationCity}</span>
              <span className="muted">{offer.destination}</span>
            </p>
          </div>
          <dl className="summary">
            <div>
              <dt>Flight</dt>
              <dd>{offer.flightNumber}</dd>
            </div>
            <div>
              <dt>Cabin</dt>
              <dd>{cabinLabel[offer.cabin.toUpperCase().replace(" ", "_")] ?? offer.cabin}</dd>
            </div>
            {offer.durationMinutes ? (
              <div>
                <dt>Duration</dt>
                <dd>{duration(offer.durationMinutes)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Travellers</dt>
              <dd>{plural(query.passengers, "traveller")}</dd>
            </div>
            <div>
              <dt>Fare each</dt>
              <dd className="num">{money(offer.price, offer.currency)}</dd>
            </div>
            <div className="summary-total">
              <dt>Total</dt>
              <dd className="num">{money(total, offer.currency)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
