import { BellRinging, BookmarkSimple } from "@phosphor-icons/react";
import { useId, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { SearchKind } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { useMoney } from "../context/Prefs";
import { Dialog } from "./Dialog";
import { Button, Field, Notice } from "./ui";

interface Props {
  kind: SearchKind;
  /** A readable name for the search, e.g. "Manila to Tokyo". */
  label: string;
  /** The query-string fields of the results page. */
  params: Record<string, string>;
  /** Flights and stays can also raise a price alert. `cheapest` is the lowest current price in PHP. */
  alert?: { unit: "traveller" | "night"; cheapest: number | null };
}

type Which = "search" | "alert";

/** Save this search and Price alert. Signed-out visitors get a link to sign in instead. */
export function SaveSearch({ kind, label, params, alert }: Props) {
  const { user, ready } = useAuth();
  const [open, setOpen] = useState<Which | null>(null);
  const [saved, setSaved] = useState<Record<Which, boolean>>({ search: false, alert: false });

  if (!ready) return null;
  if (!user) {
    return (
      <Link to="/login" className="btn btn-quiet btn-small">
        Sign in to save
      </Link>
    );
  }
  return (
    <>
      <Button variant="quiet" className="btn-small" onClick={() => setOpen("search")}>
        <BookmarkSimple size={16} aria-hidden="true" />
        {saved.search ? "Search saved" : "Save this search"}
      </Button>
      {alert ? (
        <Button variant="quiet" className="btn-small" onClick={() => setOpen("alert")}>
          <BellRinging size={16} aria-hidden="true" />
          {saved.alert ? "Alert set" : "Price alert"}
        </Button>
      ) : null}
      {open ? (
        <SaveDialog
          key={`${open}:${JSON.stringify(params)}`}
          which={open}
          kind={kind}
          label={label}
          params={params}
          alert={alert}
          onClose={() => setOpen(null)}
          onSaved={(w) => setSaved((s) => ({ ...s, [w]: true }))}
        />
      ) : null}
    </>
  );
}

function SaveDialog({
  which,
  kind,
  label,
  params,
  alert,
  onClose,
  onSaved,
}: Props & { which: Which; onClose: () => void; onSaved: (w: Which) => void }) {
  const uid = useId();
  const money = useMoney();
  const cheapest = alert?.cheapest ?? null;
  const [name, setName] = useState(label);
  const [target, setTarget] = useState(cheapest ? String(Math.max(1, Math.floor((cheapest * 0.95) / 10) * 10)) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const isAlert = which === "alert";
  const unit = alert?.unit === "night" ? "night" : "traveller";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldError(null);
    const title = name.trim() || "Saved search";
    let price = 0;
    if (isAlert) {
      price = Number(target);
      if (!Number.isFinite(price) || price <= 0) {
        setFieldError(`Enter a price per ${unit}`);
        return;
      }
    }
    setBusy(true);
    try {
      if (isAlert) await api.createAlert(kind === "hotel" ? "hotel" : "flight", title, price, params);
      else await api.saveSearch(kind, title, params);
      setDone(true);
      onSaved(which);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError(apiErr?.fields.targetPrice ?? apiErr?.message ?? "Something went wrong. Try again.");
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
      title={isAlert ? "Price alert" : "Save this search"}
      description={
        isAlert
          ? "We email you when the price drops to your target. Prices are checked every day."
          : "Find it again under your account, and run it with one click."
      }
      footer={
        done ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="quiet" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form={formId} busy={busy}>
              {isAlert ? "Set alert" : "Save search"}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <Notice>{isAlert ? "Alert set. Manage it from your account." : "Saved. You can find it in your account."}</Notice>
      ) : (
        <form id={formId} onSubmit={submit} noValidate className="rs-form">
          <Field id={`${uid}-name`} label="Name">
            {(a) => <input {...a} data-autofocus type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
          </Field>
          {isAlert ? (
            <Field
              id={`${uid}-target`}
              label={`Target price per ${unit} (PHP)`}
              error={fieldError ?? undefined}
              hint={cheapest ? `Cheapest now: ${money(cheapest)} per ${unit}. Alerts are set in pesos.` : "Alerts are set in pesos."}
            >
              {(a) => <input {...a} type="number" inputMode="numeric" min={1} step={1} value={target} onChange={(e) => setTarget(e.target.value)} />}
            </Field>
          ) : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
        </form>
      )}
    </Dialog>
  );
}
