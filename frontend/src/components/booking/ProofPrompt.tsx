import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { Button, Field, LinkButton, Notice } from "../ui";

/** Asked when a booking was not made in this browser or account. */
export function ProofPrompt({ reference, onProve }: { reference: string; onProve: (email: string) => Promise<void> }) {
  const uid = useId();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onProve(email);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? "That email does not match this booking. Use the address you booked with."
          : err instanceof ApiError
            ? err.message
            : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stock guest-form ac-proof" onSubmit={submit} noValidate>
      <h1 className="ac-h1">Open booking {reference.toUpperCase()}</h1>
      <p className="muted">This booking was not made in this browser or account. Enter the email you booked with to open it.</p>
      <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
      <Field id={`${uid}-email`} label="Email">
        {(a) => <input {...a} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <div className="actions">
        <Button type="submit" busy={busy} disabled={!email.trim()}>
          Open booking
        </Button>
        <LinkButton to="/lookup" variant="quiet">
          Use the lookup page
        </LinkButton>
      </div>
    </form>
  );
}

export function BookingSkeleton() {
  return (
    <div className="stock pass skeleton" aria-busy="true" aria-label="Loading booking">
      <span className="sk sk-m" />
      <span className="sk sk-l" />
      <span className="sk sk-s" />
    </div>
  );
}
