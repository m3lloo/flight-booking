import { Download } from "@phosphor-icons/react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, saveBlob } from "../api/client";
import type { Booking, BoardingPassInfo, CheckInLeg } from "../api/types";
import { BoardingPass } from "../components/booking/BoardingPass";
import { localNowISO, wallStamp } from "../components/booking/helpers";
import { BookingSkeleton, ProofPrompt } from "../components/booking/ProofPrompt";
import { useBooking } from "../components/booking/useBooking";
import { Button, LinkButton, Notice, useTitle } from "../components/ui";

type LegState = "done" | "open" | "later" | "closed";

function legState(l: CheckInLeg): LegState {
  if (l.done) return "done";
  if (l.open) return "open";
  return l.opensAt.slice(0, 16) > localNowISO() ? "later" : "closed";
}

const LEG_NAME = { out: "Outbound flight", ret: "Return flight" } as const;

function LegSection({
  b,
  leg,
  passes,
  proof,
  onChecked,
}: {
  b: Booking;
  leg: CheckInLeg;
  passes: BoardingPassInfo[];
  proof: { email?: string };
  onChecked: (b: Booking) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = legState(leg);
  const named = b.checkInLegs && b.checkInLegs.length > 1 ? `${LEG_NAME[leg.leg]}, ` : "";
  const heading = `${named}${leg.flightNumber}, ${leg.origin} to ${leg.destination}`;
  const seat = (i: number) => (b.seats ?? []).find((s) => s.leg === leg.leg && s.passengerIndex === i)?.seat;
  const names = b.travellers?.length ? b.travellers : [{ position: 0, fullName: b.guestName }];

  async function go() {
    setBusy(true);
    setError(null);
    try {
      onChecked(await api.checkIn(b.reference, leg.leg, proof));
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === "checkin_closed"
          ? "Check-in is not open for this flight. It opens 24 hours before departure and closes 1 hour before."
          : e instanceof ApiError
            ? `${e.message}. Nothing was changed, so you can try again.`
            : "Could not reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const stateText =
    state === "done"
      ? "Checked in"
      : state === "open"
        ? `Open until ${wallStamp(leg.closesAt)}`
        : state === "later"
          ? `Opens ${wallStamp(leg.opensAt)}`
          : "Check-in has closed";

  return (
    <section className="stock ac-section" aria-labelledby={`ci-${leg.leg}`}>
      <div className="ac-section-head">
        <h2 id={`ci-${leg.leg}`} className="account-h">
          {heading}
        </h2>
        <span className={`ac-chip ac-chip-${state === "done" ? "confirmed" : state === "open" ? "pending" : "expired"}`}>{stateText}</span>
      </div>
      <p className="muted">Departs {wallStamp(leg.departureTime)}.</p>

      {state !== "done" ? (
        <>
          <ol className="ac-list">
            {names.map((t) => (
              <li key={t.position}>
                <span className="ac-list-main">{t.fullName}</span>
                <span className="muted ac-list-sub">{seat(t.position) ? `Seat ${seat(t.position)}` : "A seat is assigned when you check in"}</span>
              </li>
            ))}
          </ol>
          <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
          {state === "open" ? (
            <div className="actions">
              <Button busy={busy} onClick={go}>
                Check in {names.length > 1 ? `all ${names.length} travellers` : ""}
              </Button>
            </div>
          ) : state === "later" ? (
            <p className="muted">Come back then. Your booking page has a link here.</p>
          ) : (
            <p className="muted">It is too late to check in online. Please check in at the airport desk.</p>
          )}
        </>
      ) : (
        <div className="ac-passes">
          {passes.map((p) => (
            <BoardingPass key={`${p.leg}-${p.passengerIndex}`} pass={p} leg={leg} reference={b.reference} />
          ))}
        </div>
      )}
    </section>
  );
}

function CheckInView({ reference }: { reference: string }) {
  const { booking, setBooking, proof, phase, error, retry, prove } = useBooking(reference);
  const [busy, setBusy] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);
  useTitle(`Check in ${reference.toUpperCase()}`);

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

  const legs = booking.checkInLegs ?? [];
  const passes = booking.boardingPasses ?? [];
  const back = `/booking/${booking.reference}`;

  async function download() {
    setBusy(true);
    setDlError(null);
    try {
      saveBlob(await api.boardingPassPdf(booking!.reference, undefined, proof), `pasaje-boarding-${booking!.reference}.pdf`);
    } catch (e) {
      setDlError(e instanceof ApiError ? `${e.message}. Try again in a moment.` : "Could not download. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="ac-head">
        <h1 className="results-title ac-h1">Online check-in</h1>
        <p className="lead">
          Booking {booking.reference}. Check-in opens 24 hours before departure and closes 1 hour before.
        </p>
      </header>

      {booking.status !== "confirmed" ? (
        <div className="empty stock">
          <h2>Check-in is not available</h2>
          <p>Only paid, confirmed bookings can check in. This booking is {booking.status === "pending" ? "on hold until it is paid" : booking.status}.</p>
          <LinkButton to={back} state={{ booking, email: proof.email }}>
            Back to the booking
          </LinkButton>
        </div>
      ) : legs.length === 0 ? (
        <div className="empty stock">
          <h2>No flights to check in for</h2>
          <p>Only bookings with a flight have online check-in.</p>
          <LinkButton to={back} state={{ booking, email: proof.email }}>
            Back to the booking
          </LinkButton>
        </div>
      ) : (
        <>
          {legs.map((leg) => (
            <LegSection
              key={leg.leg}
              b={booking}
              leg={leg}
              passes={passes.filter((p) => p.leg === leg.leg)}
              proof={proof}
              onChecked={setBooking}
            />
          ))}
          {passes.length ? (
            <div className="ac-actions">
              <div className="actions">
                <Button busy={busy} onClick={download}>
                  <Download size={18} aria-hidden="true" /> Download boarding passes
                </Button>
              </div>
              <div aria-live="polite">{dlError ? <Notice tone="error">{dlError}</Notice> : null}</div>
            </div>
          ) : null}
          <p>
            <Link to={back} state={{ booking, email: proof.email }} className="alink">
              Back to the booking
            </Link>
          </p>
        </>
      )}
    </>
  );
}

export default function CheckIn() {
  const { reference = "" } = useParams();
  return (
    <div className="container page narrow ac-page">
      <CheckInView key={reference} reference={reference} />
    </div>
  );
}
