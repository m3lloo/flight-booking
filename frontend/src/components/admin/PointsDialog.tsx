import { useId, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { AdminRow, LoyaltySummary } from "../../api/types";
import { Dialog } from "../Dialog";
import { Button, Field, Notice } from "../ui";
import { errText } from "./common";

const num = new Intl.NumberFormat("en-PH");

export function PointsDialog({ user, onClose }: { user: AdminRow; onClose: () => void }) {
  const uid = useId();
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<LoyaltySummary | null>(null);
  const [lastDelta, setLastDelta] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(points);
    setError(null);
    setFieldError(null);
    if (points.trim() === "" || !Number.isInteger(n) || n === 0) {
      setFieldError("Enter a whole number, positive to add or negative to remove");
      document.getElementById(`${uid}-points`)?.focus();
      return;
    }
    setBusy(true);
    try {
      setResult(await api.admin.adjustPoints(user.id, n, note.trim() || undefined));
      setLastDelta(n);
      setPoints("");
      setNote("");
    } catch (err) {
      if (err instanceof ApiError && err.fields.points) {
        setFieldError(err.status === 409 ? "That is more than the user's balance" : "Enter a whole number, positive to add or negative to remove");
        document.getElementById(`${uid}-points`)?.focus();
      }
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const formId = `${uid}-form`;
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Adjust points"
      description={String(user._title)}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            {result ? "Done" : "Cancel"}
          </Button>
          <Button type="submit" form={formId} busy={busy}>
            Apply
          </Button>
        </>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {result ? (
        <Notice>
          {lastDelta > 0 ? "Added" : "Removed"} {num.format(Math.abs(lastDelta))} points. New balance: {num.format(result.balance)} points ({result.tier}).
        </Notice>
      ) : null}
      <form id={formId} className="ad-form ad-form-one" onSubmit={submit} noValidate>
        <Field id={`${uid}-points`} label="Points (required)" error={fieldError ?? undefined} hint="Use a negative number to remove points">
          {(a) => <input {...a} type="number" inputMode="numeric" step={1} value={points} onChange={(e) => setPoints(e.target.value)} data-autofocus />}
        </Field>
        <Field id={`${uid}-note`} label="Note" hint="Shown in the guest's points history">
          {(a) => <input {...a} type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}
