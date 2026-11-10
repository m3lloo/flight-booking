import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { GuestForm } from "../components/GuestForm";
import { useTitle } from "../components/ui";
import { day, money, plural } from "../lib/format";
import { loadSelection } from "../lib/selection";

export default function BookHotel() {
  useTitle("Book your stay");
  const navigate = useNavigate();
  const sel = loadSelection("hotel");
  if (!sel) return <Navigate to="/hotels" replace />;

  const { offer, query, searchId } = sel;
  const total = offer.pricePerNight * query.nights;

  return (
    <div className="container page">
      <h1 className="results-title">Book your stay</h1>
      <div className="book-grid">
        <GuestForm
          submitLabel={`Confirm booking, ${money(total, offer.currency)}`}
          onSubmit={async (guest) => {
            const booking = await api.bookHotel({
              ...guest,
              searchId,
              offerId: offer.id,
              guests: query.guests,
              checkIn: query.checkIn,
              checkOut: query.checkOut,
            });
            navigate(`/booking/${booking.reference}`, { replace: true, state: { booking } });
          }}
        />
        <aside className="stock ticket" aria-label="Your stay">
          <h2 className="ticket-city">{offer.name}</h2>
          <p className="muted">{[offer.city, offer.country].filter(Boolean).join(", ")}</p>
          <dl className="summary">
            <div>
              <dt>Check in</dt>
              <dd>{day(query.checkIn, true)}</dd>
            </div>
            <div>
              <dt>Check out</dt>
              <dd>{day(query.checkOut, true)}</dd>
            </div>
            <div>
              <dt>Stay</dt>
              <dd>
                {plural(query.nights, "night")}, {plural(query.guests, "guest")}
              </dd>
            </div>
            <div>
              <dt>Rate</dt>
              <dd className="num">{money(offer.pricePerNight, offer.currency)} a night</dd>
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
