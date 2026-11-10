import { useId, useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { loadTrips, saveTrip } from "../lib/trips";
import { api, ApiError } from "../api/client";
import type { Booking } from "../api/types";
import { BookingCard } from "../components/BookingCard";
import { Button, Field, Notice, PageHead, useTitle } from "../components/ui";

export default function Lookup() {
  useTitle("Find a booking");
  const uid = useId();
  const { user } = useAuth();
  const [kept, setKept] = useState(false);
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBooking(null);
    setKept(false);
    setBusy(true);
    try {
      setBooking(await api.lookup(reference.trim(), email.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page narrow">
      <PageHead title="Find a booking" lead="Enter the reference from your confirmation and the email you booked with." />
      <form className="stock guest-form" onSubmit={submit} noValidate>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field id={`${uid}-ref`} label="Booking reference">
          {(a) => (
            <input
              {...a}
              type="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={10}
              required
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
            />
          )}
        </Field>
        <Field id={`${uid}-email`} label="Email">
          {(a) => <input {...a} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Button type="submit" busy={busy} disabled={!reference.trim() || !email.trim()}>
          Find booking
        </Button>
      </form>
      {booking ? <BookingCard booking={booking} /> : null}
      {booking && user ? (
        <Button
          variant="quiet"
          disabled={kept || loadTrips(user.id).some((t) => t.reference === booking.reference)}
          onClick={() => {
            saveTrip(user.id, { reference: booking.reference, email: booking.guestEmail });
            setKept(true);
          }}
        >
          {kept || loadTrips(user.id).some((t) => t.reference === booking.reference) ? "Saved to my trips" : "Save to my trips"}
        </Button>
      ) : null}
    </div>
  );
}
