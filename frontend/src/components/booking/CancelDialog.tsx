import { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { Booking, CancellationQuote } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { Dialog } from "../Dialog";
import { Button, Notice } from "../ui";

interface Props {
  open: boolean;
  onClose: () => void;
  b: Booking;
  proof: { email?: string };
  onCancelled: (booking: Booking) => void;
}

type Quote = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; quote: CancellationQuote };

export function CancelDialog({ open, onClose, b, proof, onCancelled }: Props) {
  const money = useMoney();
  const [quote, setQuote] = useState<Quote>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ refund: number } | null>(null);
  const email = proof.email;

  useEffect(() => {
    if (!open) return;
    let live = true;
    setQuote({ status: "loading" });
    setError(null);
    setDone(null);
    api
      .cancelQuote(b.reference, email ? { email } : {})
      .then((q) => live && setQuote({ status: "ready", quote: q }))
      .catch((e: unknown) => live && setQuote({ status: "error", message: e instanceof ApiError ? e.message : "Could not check the refund. Try again." }));
    return () => {
      live = false;
    };
  }, [open, b.reference, email]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.cancel(b.reference, email ? { email } : {});
      setDone({ refund: r.refund });
      onCancelled(r.booking);
    } catch (e) {
      setError(e instanceof ApiError ? `${e.message}. Nothing was cancelled.` : "Could not cancel. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const q = quote.status === "ready" ? quote.quote : null;
  const paid = b.paymentStatus === "paid" || b.paymentStatus === "partially_refunded";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={done ? "Booking cancelled" : "Cancel this booking?"}
      description={done ? undefined : `${b.reference}. Cancelling cannot be undone.`}
      footer={
        done ? (
          <Button onClick={onClose} data-autofocus>
            Close
          </Button>
        ) : (
          <>
            <Button variant="quiet" onClick={onClose} data-autofocus>
              Keep booking
            </Button>
            <Button className="ac-danger" busy={busy} disabled={!q?.allowed} onClick={confirm}>
              Cancel booking
            </Button>
          </>
        )
      }
    >
      <div aria-live="polite" aria-busy={quote.status === "loading"}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {done ? (
          <p>
            {done.refund > 0
              ? `Your booking is cancelled. ${money(done.refund, b.currency)} goes back to your original payment method.`
              : "Your booking is cancelled. No money is due back under the fare rules."}
          </p>
        ) : quote.status === "loading" ? (
          <p className="muted">Checking what you would get back...</p>
        ) : quote.status === "error" ? (
          <Notice tone="error">{quote.message}</Notice>
        ) : q ? (
          <>
            {q.allowed ? (
              <dl className="summary">
                <div>
                  <dt>Refunded to you</dt>
                  <dd className="num">{money(q.amount, b.currency)}</dd>
                </div>
                <div>
                  <dt>Kept as a cancellation charge</dt>
                  <dd className="num">{money(q.fee, b.currency)}</dd>
                </div>
              </dl>
            ) : null}
            <p className={q.allowed ? "ac-reason" : ""}>{q.allowed ? q.reason : `This booking cannot be cancelled online. ${q.reason}`}</p>
            {q.allowed && !paid ? <p className="muted">This booking is unpaid, so no money moves.</p> : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
