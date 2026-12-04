import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Booking } from "../api/types";
import { BookingCard } from "../components/BookingCard";
import { Button, Field, Notice, PageHead, useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";

type Claim = "idle" | "busy" | "done" | "failed";

export default function Lookup() {
  useTitle("Find a booking");
  const uid = useId();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<Booking | null>(null);
  const [claim, setClaim] = useState<Claim>("idle");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = (booking: Booking) => navigate(`/booking/${booking.reference}`, { state: { booking, email: email.trim() } });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFound(null);
    setBusy(true);
    try {
      const booking = await api.lookup(reference.trim(), email.trim());
      if (!user) {
        navigate(`/booking/${booking.reference}`, { state: { booking, email: email.trim() } });
        return;
      }
      setFound(booking);
      setClaim("idle");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? "No booking matches that reference and email. Check both against your confirmation email."
          : err instanceof ApiError
            ? err.message
            : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addToAccount() {
    if (!found) return;
    setClaim("busy");
    try {
      await api.claim(found.reference, email.trim());
      setClaim("done");
    } catch {
      setClaim("failed");
    }
  }

  return (
    <div className="container page narrow">
      <PageHead title="Find a booking" lead="Enter the reference from your confirmation and the email you booked with." />
      <form className="stock guest-form" onSubmit={submit} noValidate>
        <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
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
      {found ? (
        <div className="ac-found">
          <BookingCard booking={found} />
          <div className="actions">
            <Button onClick={() => open(found)}>Open booking</Button>
            <Button variant="quiet" busy={claim === "busy"} disabled={claim === "done"} onClick={addToAccount}>
              {claim === "done" ? "Added to my account" : "Add this booking to my account"}
            </Button>
          </div>
          <div aria-live="polite">
            {claim === "done" ? <Notice>It now appears under your trips.</Notice> : null}
            {claim === "failed" ? <Notice tone="error">We could not add it to your account. Open the booking and try again later.</Notice> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
