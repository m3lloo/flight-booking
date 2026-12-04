import { Download, EnvelopeSimple, Printer, AirplaneTilt, CreditCard, Prohibit } from "@phosphor-icons/react";
import { useState } from "react";
import { api, ApiError, saveBlob } from "../../api/client";
import type { Booking } from "../../api/types";
import { Button, LinkButton, Notice } from "../ui";
import { localNowISO, wallStamp } from "./helpers";

interface Props {
  b: Booking;
  proof: { email?: string };
  onPay: () => void;
  onCancel: () => void;
}

type Msg = { tone: "info" | "error"; text: string } | null;

/** The check-in line: open, done, not yet open or closed. Flights and bundles only. */
export function checkInState(b: Booking): { kind: "open" | "done" | "later" | "closed"; text: string } | null {
  const legs = b.checkInLegs ?? [];
  if (!legs.length || b.status !== "confirmed") return null;
  if (legs.some((l) => l.open && !l.done)) return { kind: "open", text: "Check-in is open" };
  if (legs.every((l) => l.done)) return { kind: "done", text: "You are checked in" };
  const now = localNowISO();
  const next = legs.filter((l) => !l.done && l.opensAt.slice(0, 16) > now).sort((a, c) => a.opensAt.localeCompare(c.opensAt))[0];
  if (next) return { kind: "later", text: `Check-in opens ${wallStamp(next.opensAt)}` };
  return { kind: "closed", text: "Check-in has closed" };
}

export function Actions({ b, proof, onPay, onCancel }: Props) {
  const [busy, setBusy] = useState<"ticket" | "email" | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const a = b.actions;
  const ci = checkInState(b);
  const ticketOk = b.status === "confirmed" || b.status === "pending";

  const fail = (e: unknown, fallback: string) =>
    setMsg({ tone: "error", text: e instanceof ApiError ? `${e.message}. Try again in a moment.` : fallback });

  async function ticket() {
    setBusy("ticket");
    setMsg(null);
    try {
      saveBlob(await api.ticketPdf(b.reference, proof), `pasaje-${b.reference}.pdf`);
      setMsg({ tone: "info", text: "Your e-ticket was downloaded." });
    } catch (e) {
      fail(e, "Could not download the ticket. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function resend() {
    setBusy("email");
    setMsg(null);
    try {
      const { status } = await api.resendEmail(b.reference, proof);
      setMsg(
        status === "sent"
          ? { tone: "info", text: `We sent your confirmation to ${b.guestEmail}.` }
          : status === "skipped"
            ? { tone: "info", text: "Email is disabled: this is a sample project still in development, so no email was sent. You can download the e-ticket instead." }
            : { tone: "error", text: "The email could not be sent. Try again, or download the e-ticket." },
      );
    } catch (e) {
      fail(e, "Could not send the email. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="ac-actions" aria-label="Actions">
      <div className="actions">
        {a?.canPay ? (
          <Button onClick={onPay}>
            <CreditCard size={18} aria-hidden="true" /> Pay now
          </Button>
        ) : null}
        {ci?.kind === "open" || ci?.kind === "done" ? (
          <LinkButton to={`/checkin/${b.reference}`} state={{ booking: b, email: proof.email }} variant={ci.kind === "open" ? "primary" : "quiet"}>
            <AirplaneTilt size={18} aria-hidden="true" /> {ci.kind === "open" ? "Check in" : "Boarding passes"}
          </LinkButton>
        ) : null}
        {ticketOk ? (
          <Button variant="quiet" busy={busy === "ticket"} onClick={ticket}>
            <Download size={18} aria-hidden="true" /> Download e-ticket
          </Button>
        ) : null}
        {ticketOk ? (
          <Button variant="quiet" busy={busy === "email"} onClick={resend}>
            <EnvelopeSimple size={18} aria-hidden="true" /> Email it again
          </Button>
        ) : null}
        <Button variant="quiet" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> Print
        </Button>
        {a?.canCancel ? (
          <Button variant="quiet" className="ac-danger" onClick={onCancel}>
            <Prohibit size={18} aria-hidden="true" /> Cancel booking
          </Button>
        ) : null}
      </div>
      {ci && ci.kind !== "open" && ci.kind !== "done" ? <p className="muted ac-checkin-line">{ci.text}.</p> : null}
      <div aria-live="polite">{msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}</div>
    </section>
  );
}
