import { useId, useState, type FormEvent } from "react";
import { api, ApiError } from "../../api/client";
import type { User } from "../../api/types";
import { Button, Field, Notice } from "../ui";

export function Profile({ user, onUpdated }: { user: User; onUpdated: (u: User) => void }) {
  const uid = useId();
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFields({});
    setError(null);
    setSaved(null);
    const newName = name.trim();
    const changes: { name?: string; currentPassword?: string; newPassword?: string } = {};
    if (newName !== user.name) changes.name = newName;
    if (next) {
      if (!current) {
        setFields({ currentPassword: "Enter your current password to set a new one" });
        return;
      }
      changes.currentPassword = current;
      changes.newPassword = next;
    }
    if (!Object.keys(changes).length) {
      setSaved("Nothing to change.");
      return;
    }
    setBusy(true);
    try {
      const r = await api.updateProfile(changes);
      onUpdated(r.user);
      setCurrent("");
      setNext("");
      setSaved(changes.newPassword ? "Saved. Your password is changed." : "Saved.");
    } catch (err) {
      if (err instanceof ApiError) {
        const f = { ...err.fields };
        if (f.currentPassword === "wrong") f.currentPassword = "That is not your current password";
        setFields(f);
        setError(`${err.message}.`);
      } else setError("Could not save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stock ac-panel" aria-labelledby="ac-profile">
      <h2 id="ac-profile" className="account-h">
        Profile
      </h2>
      <form className="ac-form" onSubmit={submit} noValidate>
        <div aria-live="polite">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {saved ? <Notice>{saved}</Notice> : null}
        </div>
        <p className="muted">Signed in as {user.email}</p>
        <Field id={`${uid}-name`} label="Display name" error={fields.name}>
          {(a) => <input {...a} type="text" autoComplete="name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field id={`${uid}-cur`} label="Current password" error={fields.currentPassword}>
          {(a) => <input {...a} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <Field id={`${uid}-new`} label="New password" hint="At least 8 characters. Leave blank to keep the current one." error={fields.newPassword}>
          {(a) => <input {...a} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <div className="actions">
          <Button type="submit" busy={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </section>
  );
}
