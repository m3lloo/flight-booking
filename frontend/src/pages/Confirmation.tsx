import { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { api } from "../api/client";
import type { Booking } from "../api/types";
import { BookingCard } from "../components/BookingCard";
import { Button, LinkButton, Notice, useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { saveTrip } from "../lib/trips";
import { useSearch } from "../lib/useSearch";

export default function Confirmation() {
  const { reference = "" } = useParams();
  const passed = (useLocation().state as { booking?: Booking } | null)?.booking;
  useTitle(`Booking ${reference.toUpperCase()}`);

  // After a fresh booking the card is already in hand; a reload falls back to the session.
  const fetched = useSearch(passed ? null : reference, () => api.booking(reference));
  const booking = passed ?? (fetched.status === "done" ? fetched.data : null);
  const { user } = useAuth();

  // A signed-in traveller keeps the booking under "My trips".
  useEffect(() => {
    if (user && booking) saveTrip(user.id, { reference: booking.reference, email: booking.guestEmail });
  }, [user, booking]);

  return (
    <div className="container page narrow">
      {booking ? (
        <>
          <h1 className="results-title">You are booked.</h1>
          <p className="lead">Keep your reference. With your email it brings this booking back whenever you need it.</p>
          <BookingCard booking={booking} />
          <div className="actions">
            <Button variant="quiet" onClick={() => window.print()}>
              Print this page
            </Button>
            <LinkButton to={user ? "/account" : "/"} variant="quiet">
              {user ? "Back to my trips" : "Back to start"}
            </LinkButton>
          </div>
        </>
      ) : fetched.status === "error" ? (
        <div className="empty stock">
          <h2>We could not open that booking</h2>
          <Notice tone="error">{fetched.error.status === 404 ? "It was not made in this browser. Look it up with your email instead." : fetched.error.message}</Notice>
          <LinkButton to="/lookup">Find a booking</LinkButton>
        </div>
      ) : (
        <div className="stock pass skeleton" aria-busy="true">
          <span className="sk sk-m" />
          <span className="sk sk-l" />
        </div>
      )}
    </div>
  );
}
