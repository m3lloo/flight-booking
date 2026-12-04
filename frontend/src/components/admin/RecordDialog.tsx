import { useEffect, useId, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { AdminField, AdminResourceSpec, AdminRow } from "../../api/types";
import { Dialog } from "../Dialog";
import { RatingStars } from "../RatingStars";
import { Button, Field, Notice } from "../ui";
import { errText } from "./common";
import { formatValue } from "./format";

type Values = Record<string, string | boolean>;

function initial(spec: AdminResourceSpec, row: AdminRow | null): Values {
  const v: Values = {};
  for (const f of spec.fields) {
    const raw = row ? row[f.name] : undefined;
    if (f.type === "bool") v[f.name] = row ? Boolean(raw) : f.name === "active";
    else v[f.name] = raw === null || raw === undefined ? (row ? "" : (f.default ?? "")) : String(raw);
  }
  return v;
}

function payload(spec: AdminResourceSpec, values: Values): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of spec.fields) {
    if (f.readonly) continue;
    const v = values[f.name];
    if (f.type === "bool") out[f.name] = Boolean(v);
    else if (f.type === "int" || f.type === "float") out[f.name] = String(v).trim() === "" ? null : Number(v);
    else if (f.type === "date" || f.type === "datetime") out[f.name] = String(v) === "" ? null : String(v);
    else out[f.name] = String(v);
  }
  return out;
}

function limits(f: AdminField): string {
  const bits: string[] = [];
  if (f.hint) bits.push(f.hint);
  if (f.min !== undefined && f.max !== undefined) bits.push(`${f.min} to ${f.max}`);
  else if (f.min !== undefined) bits.push(`At least ${f.min}`);
  else if (f.max !== undefined) bits.push(`At most ${f.max}`);
  if (f.maxLen && f.type !== "select") bits.push(`Up to ${f.maxLen} characters`);
  return bits.join(". ");
}

function problem(f: AdminField, code: string): string {
  if (code === "required") return `${f.label} is required`;
  if (code === "duplicate") return "That value is already in use";
  const range = limits({ ...f, hint: undefined });
  return range ? `Check this value. ${range}` : "Check this value";
}

const FULL = new Set(["textarea"]);

interface Props {
  resource: string;
  spec: AdminResourceSpec;
  row: AdminRow | null;
  onClose: () => void;
  onSaved: (row: AdminRow, created: boolean) => void;
}

export function RecordDialog({ resource, spec, row, onClose, onSaved }: Props) {
  const uid = useId();
  const formId = `${uid}-form`;
  const [values, setValues] = useState<Values>(() => initial(spec, row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const noun = spec.label.replace(/s$/, "").toLowerCase();
  const editable = spec.fields.some((f) => !f.readonly);

  useEffect(() => {
    if (!focusTick) return;
    const first = spec.fields.find((f) => errors[f.name]);
    if (first) document.getElementById(`${uid}-${first.name}`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick]);

  const set = (name: string, v: string | boolean) => {
    setValues((s) => ({ ...s, [name]: v }));
    setErrors((e) => (e[name] ? { ...e, [name]: "" } : e));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const data = payload(spec, values);
      const saved = row ? await api.admin.update(resource, row.id, data) : await api.admin.create(resource, data);
      onSaved(saved, !row);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) {
        setErrors(err.fields);
        setFocusTick((t) => t + 1);
      }
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  function control(f: AdminField, a: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
    const v = values[f.name];
    if (f.type === "textarea") {
      return <textarea {...a} rows={4} maxLength={f.maxLen} required={f.required} value={String(v)} onChange={(e) => set(f.name, e.target.value)} />;
    }
    if (f.type === "select") {
      return (
        <select {...a} required={f.required} value={String(v)} onChange={(e) => set(f.name, e.target.value)}>
          {!f.required || v === "" ? <option value="">{f.required ? "Choose" : "None"}</option> : null}
          {(f.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    }
    if (f.type === "int" || f.type === "float") {
      return (
        <input {...a} type="number" inputMode={f.type === "int" ? "numeric" : "decimal"} min={f.min} max={f.max} step={f.type === "int" ? 1 : "any"} required={f.required} value={String(v)} onChange={(e) => set(f.name, e.target.value)} />
      );
    }
    if (f.type === "datetime" || f.type === "date") {
      return <input {...a} type={f.type === "date" ? "date" : "datetime-local"} required={f.required} value={String(v)} onChange={(e) => set(f.name, e.target.value)} />;
    }
    return <input {...a} type="text" maxLength={f.maxLen} required={f.required} value={String(v)} onChange={(e) => set(f.name, e.target.value)} />;
  }

  function render(f: AdminField) {
    const id = `${uid}-${f.name}`;
    const cls = FULL.has(f.type) ? "ad-full" : "";
    if (f.readonly) {
      const raw = row ? row[f.name] : null;
      return (
        <div key={f.name} className={`ad-ro ${f.type === "textarea" ? "ad-full" : ""}`}>
          <span className="ad-ro-label">{f.label}</span>
          {resource === "reviews" && f.name === "rating" && typeof raw === "number" ? (
            <RatingStars value={raw} size={16} />
          ) : (
            <p className={f.type === "textarea" ? "ad-ro-long" : ""}>{formatValue(f, raw) || "None"}</p>
          )}
        </div>
      );
    }
    if (f.type === "bool") {
      const note = errors[f.name] ? problem(f, errors[f.name]) : f.hint;
      return (
        <div key={f.name} className={`ad-check ${cls}`}>
          <label>
            <input id={id} type="checkbox" checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} aria-describedby={note ? `${id}-note` : undefined} />
            <span>{f.label}</span>
          </label>
          {note ? (
            <span id={`${id}-note`} className="field-note">
              {note}
            </span>
          ) : null}
        </div>
      );
    }
    return (
      <div key={f.name} className={cls}>
        <Field id={id} label={f.required ? `${f.label} (required)` : f.label} error={errors[f.name] ? problem(f, errors[f.name]) : undefined} hint={limits(f) || undefined}>
          {(a) => control(f, a)}
        </Field>
      </div>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={row ? `Edit ${noun}` : `Add ${noun}`}
      description={row ? row._title : undefined}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {editable ? (
            <Button type="submit" form={formId} busy={busy}>
              {row ? "Save changes" : `Add ${noun}`}
            </Button>
          ) : null}
        </>
      }
    >
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <form id={formId} className="ad-form" onSubmit={submit} noValidate>
        {spec.fields.map(render)}
      </form>
    </Dialog>
  );
}
