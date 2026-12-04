import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api/client";
import type { Booking } from "../api/types";
import { BookingCard } from "../components/BookingCard";
import { Actions } from "../components/booking/Actions";
import { AddToTrip } from "../components/booking/AddToTrip";
import { CancelDialog } from "../components/booking/CancelDialog";
import { Extras } from "../components/booking/Extras";
import { Itinerary } from "../components/booking/Itinerary";
import { People, type PeopleChanges } from "../components/booking/People";
import { HoldCountdown, PayPanel } from "../components/booking/PayPanel";
import { Price } from "../components/booking/Price";
import { BookingSkeleton, ProofPrompt } from "../components/booking/ProofPrompt";
import { ReviewSection } from "../components/booking/ReviewForm";
import { useBooking } from "../components/booking/useBooking";
import { formatStamp } from "../components/booking/helpers";
import { Button, LinkButton, Notice, useTitle } from "../components/ui";
import { useMoney } from "../context/Prefs";
import { useAuth } from "../context/AuthContext";

function Heading({ b, fresh, refresh }: { b: Booking; fresh: boolean; refresh: () => void }) {
  const money = useMoney();
  const ref = useRef<HTMLHeadingElement>(null);
  // Move focus to the heading when the status changes after an action (paid, cancelled).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.focus();
  }, [b.status]);

  let title = "Your booking";
  let lead: string | null = null;
  if (b.status === "pending") {
    title = "Your booking is on hold";
    lead = "Nothing is charged until you pay. Pay before the hold runs out or the booking is released.";
  } else if (b.status === "confirmed" && fresh) {
    title = "You are booked.";
    lead = "Keep your reference. With your email it brings this booking back whenever you need it.";
  } else if (b.status === "cancelled") {
    title = "This booking is cancelled";
    lead = b.cancelledAt ? `Cancelled on ${formatStamp(b.cancelledAt)}.` : null;
  } else if (b.status === "expired") {
    title = "This hold has expired";
    lead = "The booking was not paid in time and has been released. Search again to book it.";
  }
  return (
    <header className="ac-head">
      <h1 ref={ref} tabIndex={-1} className="results-title ac-h1">
        {title}
      </h1>
      {lead ? <p className="lead">{lead}</p> : null}
      {b.status === "pending" ? <HoldCountdown due={b.paymentDue} onExpired={refresh} /> : null}
      {b.status === "cancelled" ? (
        <p className="ac-closed" role="status">
          {b.refundAmount ? `Refunded: ${money(b.refundAmount, b.currency)}.` : "No money was refunded."}
          {b.cancelReason ? ` ${b.cancelReason}` : ""}
        </p>
      ) : null}
    </header>
  );
}

function BookingView({ reference }: { reference: string }) {
  const { user } = useAuth();
  const { booking, setBooking, proof, phase, error, retry, refresh, prove, fresh } = useBooking(reference);
  const [payOpen, setPayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const payRef = useRef<HTMLElement>(null);
  useTitle(`Booking ${reference.toUpperCase()}`);

  useEffect(() => {
    if (payOpen) {
      payRef.current?.scrollIntoView({ block: "center" });
      payRef.current?.focus();
    }
  }, [payOpen]);

  const save = useCallback(
    async (changes: PeopleChanges) => {
      setBooking(await api.updateBooking(reference, changes, proof));
    },
    [reference, proof, setBooking],
  );

  if (!booking) {
    if (phase === "proof") return <ProofPrompt reference={reference} onProve={prove} />;
    if (phase === "error")
      return (
        <div className="empty stock">
          <h1 className="ac-h1">We could not open that booking</h1>
          <Notice tone="error">{error?.message ?? "Something went wrong."} Try again, or look it up with your email.</Notice>
          <div className="actions">
            <Button onClick={retry}>Try again</Button>
            <LinkButton to="/lookup" variant="quiet">
              Find a booking
            </LinkButton>
          </div>
        </div>
      );
    return <BookingSkeleton />;
  }

  const live = booking.status === "pending" || booking.status === "confirmed";
  return (
    <>
      <Heading b={booking} fresh={fresh} refresh={refresh} />
      <BookingCard booking={booking} />
      <Actions b={booking} proof={proof} onPay={() => setPayOpen(true)} onCancel={() => setCancelOpen(true)} />
      {payOpen && booking.actions?.canPay ? (
        <PayPanel
          ref={payRef}
          b={booking}
          proof={proof}
          onClose={() => setPayOpen(false)}
          onPaid={(b) => {
            setBooking(b);
            setPayOpen(false);
          }}
        />
      ) : null}
      <Itinerary b={booking} />
      <People b={booking} canEdit={live} onSave={save} />
      <Extras b={booking} />
      <Price b={booking} />
      <ReviewSection b={booking} proof={proof} onDone={setBooking} />
      <AddToTrip b={booking} />
      <div className="actions ac-foot">
        <LinkButton to={user ? "/account" : "/"} variant="quiet">
          {user ? "Back to my trips" : "Back to start"}
        </LinkButton>
      </div>
      <CancelDialog open={cancelOpen} onClose={() => setCancelOpen(false)} b={booking} proof={proof} onCancelled={setBooking} />
    </>
  );
}

export default function Confirmation() {
  const { reference = "" } = useParams();
  return (
    <div className="container page narrow ac-page">
      <BookingView key={reference} reference={reference} />
    </div>
  );
}
