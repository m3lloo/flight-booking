import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { Booking, BookingTraveller } from "../../api/types";
import { Button, Field, Notice } from "../ui";

export type PeopleChanges = {
  phone?: string;
  travellers?: Array<{ position: number; fullName: string; passportNo: string; nationality: string }>;
};

type Row = { position: number; fullName: string; passportNo: string; nationality: string };

const toRow = (t: BookingTraveller): Row => ({
  position: t.position,
  fullName: t.fullName,
  passportNo: t.passportNo ?? "",
  nationality: t.nationality ?? "",
});

const seatsFor = (b: Booking, t: BookingTraveller) =>
  (b.seats ?? [])
    .filter((s) => s.passengerIndex === t.position)
    .map((s) => `${s.leg === "ret" ? "return" : b.returnItem ? "outbound" : "flight"} ${s.seat}`)
    .join(", ");

interface Props {
  b: Booking;
  canEdit: boolean;
  onSave: (changes: PeopleChanges) => Promise<void>;
}

export function People({ b, canEdit, onSave }: Props) {
  const uid = useId();
  const travellers = b.travellers ?? [];
  const flight = b.type === "flight" || b.type === "bundle";
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(b.guestPhone ?? "");
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  function open() {
    setPhone(b.guestPhone ?? "");
    setRows(travellers.map(toRow));
    setError(null);
    setFields({});
    setSaved(false);
    setEditing(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSave({ phone, ...(rows.length ? { travellers: rows } : {}) });
      setEditing(false);
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(err.message);
      } else setError("Could not save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const setRow = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  return (
    <section className="stock ac-section" aria-labelledby="ac-people">
      <div className="ac-section-head">
        <h2 id="ac-people" className="account-h">
          {flight ? "Travellers" : b.type === "hotel" ? "Guests and contact" : "Contact"}
        </h2>
        {canEdit && !editing ? (
          <Button variant="quiet" className="btn-small" onClick={open}>
            Edit details
          </Button>
        ) : null}
      </div>
      <div aria-live="polite">{saved ? <Notice>Details saved.</Notice> : null}</div>

      {editing ? (
        <form className="ac-form" onSubmit={submit} noValidate>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {rows.map((r, i) => (
            <fieldset key={r.position} className="ac-fieldset">
              <legend>Traveller {i + 1}</legend>
              <Field id={`${uid}-n${i}`} label="Full name, as on the passport" error={fields[`traveller${r.position}.fullName`]}>
                {(a) => <input {...a} type="text" autoComplete="name" value={r.fullName} onChange={(e) => setRow(i, { fullName: e.target.value })} />}
              </Field>
              <div className="ac-pair">
                <Field id={`${uid}-p${i}`} label="Passport number (optional)">
                  {(a) => <input {...a} type="text" autoComplete="off" value={r.passportNo} onChange={(e) => setRow(i, { passportNo: e.target.value })} />}
                </Field>
                <Field id={`${uid}-c${i}`} label="Nationality (optional)">
                  {(a) => <input {...a} type="text" autoComplete="country-name" value={r.nationality} onChange={(e) => setRow(i, { nationality: e.target.value })} />}
                </Field>
              </div>
            </fieldset>
          ))}
          <Field id={`${uid}-phone`} label="Phone" error={fields.phone}>
            {(a) => <input {...a} type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}
          </Field>
          <div className="actions">
            <Button type="submit" busy={busy}>
              Save changes
            </Button>
            <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          {travellers.length ? (
            <ol className="ac-list">
              {travellers.map((t, i) => {
                const seat = seatsFor(b, t);
                const extra = [seat ? `Seat: ${seat}` : "", t.passportNo ? `Passport ${t.passportNo}` : "", t.nationality ?? ""].filter(Boolean).join(". ");
                return (
                  <li key={t.position}>
                    <span className="ac-list-main">
                      {t.fullName}
                      {i === 0 ? <span className="muted"> (lead)</span> : null}
                    </span>
                    {extra ? <span className="muted ac-list-sub">{extra}</span> : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
          <dl className="summary">
            <div>
              <dt>Booked by</dt>
              <dd>{b.guestName}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{b.guestEmail}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{b.guestPhone || "Not given"}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
