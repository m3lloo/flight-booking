import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import type { GuestInput } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { Button, Field, Notice } from "./ui";

interface Props {
  submitLabel: string;
  /** Called with validated guest details; throw ApiError to show server messages. */
  onSubmit: (guest: GuestInput) => Promise<void>;
}

export function GuestForm({ submitLabel, onSubmit }: Props) {
  const { user } = useAuth();
  const uid = useId();
  const [v, setV] = useState<GuestInput>({ name: user?.name ?? "", email: user?.email ?? "", phone: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (v.name.trim().length < 2) local.name = "Enter the full name of the traveller";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) local.email = "Enter a valid email address";
    setFields(local);
    setError(null);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      await onSubmit({ name: v.name.trim(), email: v.email.trim(), phone: v.phone.trim() });
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setFields(apiErr?.fields ?? {});
      setError(apiErr?.message ?? "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form className="stock guest-form" onSubmit={submit} noValidate>
      <h2>Traveller details</h2>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Field id={`${uid}-name`} label="Full name" error={fields.name}>
        {(a) => <input {...a} type="text" autoComplete="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}
      </Field>
      <Field id={`${uid}-email`} label="Email" error={fields.email} hint="Your confirmation and lookup use this address.">
        {(a) => <input {...a} type="email" autoComplete="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />}
      </Field>
      <Field id={`${uid}-phone`} label="Phone (optional)" error={fields.phone}>
        {(a) => <input {...a} type="tel" autoComplete="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />}
      </Field>
      <Button type="submit" busy={busy} className="guest-submit">
        {submitLabel}
      </Button>
    </form>
  );
}
