import { forwardRef, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { checkPayment, emptyPayment, PaymentForm, toPaymentInput, type PaymentValue } from "../PaymentForm";
import { Button, Notice } from "../ui";
import { formatStamp, parseUtc } from "./helpers";

function useRemaining(due: string | null | undefined): number | null {
  const target = due ? parseUtc(due) : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (Number.isNaN(target)) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [target]);
  return Number.isNaN(target) ? null : Math.max(0, target - now);
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${z(Math.floor((s % 3600) / 60))}:${z(s % 60)}`;
}

/** The hold banner shown for a pending booking: the deadline, and a live countdown. */
export function HoldCountdown({ due, onExpired }: { due: string | null | undefined; onExpired: () => void }) {
  const left = useRemaining(due);
  const fired = useRef(false);
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      onExpired();
    }
  }, [left, onExpired]);
  if (!due || left === null) return null;
  return (
    <p className="ac-hold">
      Pay by {formatStamp(due)}.{" "}
      {left > 0 ? (
        <>
          Time left: <span className="num" role="timer" aria-live="off">{clock(left)}</span>
        </>
      ) : (
        "The hold has run out."
      )}
    </p>
  );
}

interface Props {
  b: Booking;
  proof: { email?: string };
  onPaid: (b: Booking) => void;
  onClose: () => void;
}

export const PayPanel = forwardRef<HTMLElement, Props>(function PayPanel({ b, proof, onPaid, onClose }, ref) {
  const money = useMoney();
  const [value, setValue] = useState<PaymentValue>(emptyPayment);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local = checkPayment(value);
    setErrors(local);
    if (Object.keys(local).length) {
      setError("Check the card details and try again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onPaid(await api.pay(b.reference, toPaymentInput(value), proof));
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setError(`${err.message}. You have not been charged twice. Check the details or try another method.`);
      } else setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={ref} tabIndex={-1} className="stock ac-section ac-pay" aria-labelledby="ac-pay-h">
      <h2 id="ac-pay-h" className="account-h">
        Pay for this booking
      </h2>
      <form className="ac-form" onSubmit={submit} noValidate>
        <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
        <PaymentForm value={value} onChange={setValue} allowLater={false} errors={errors} />
        <div className="actions">
          <Button type="submit" busy={busy}>
            Pay {money(b.totalPrice, b.currency)}
          </Button>
          <Button type="button" variant="quiet" onClick={onClose}>
            Not now
          </Button>
        </div>
      </form>
    </section>
  );
});
