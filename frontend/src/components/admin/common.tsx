import { MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../ui";

export function errText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Your session has ended. Sign in again to continue.";
    if (e.status === 403) return "This account does not have admin access.";
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

interface LoadState<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
}

/** Runs `fn` whenever `deps` change; keeps the previous data on screen while reloading. */
export function useLoad<T>(fn: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<LoadState<T>>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fnRef.current().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error: unknown) => live && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const auth = error instanceof ApiError && (error.status === 401 || error.status === 403);
  return (
    <div className="ad-state" role="alert">
      <p className="ad-state-title">{auth ? "Access problem" : "This did not load"}</p>
      <p className="muted">{errText(error)}</p>
      <div className="ad-state-actions">
        {onRetry && !auth ? (
          <Button variant="quiet" className="btn-small" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
        {auth ? (
          <Link className="btn btn-quiet btn-small" to="/login">
            Sign in
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ad-state">
      <p className="ad-state-title">{title}</p>
      {children ? <div className="muted">{children}</div> : null}
    </div>
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="ad-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="ad-skeleton-row" />
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <div className="ad-search">
      <label className="visually-hidden" htmlFor="ad-search-input">
        {label}
      </label>
      <MagnifyingGlass size={18} aria-hidden="true" />
      <input id="ad-search-input" type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage, noun }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; noun: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="ad-pager" aria-label={`${noun} pages`}>
      <p className="muted" role="status" aria-live="polite">
        {total === 0 ? `No ${noun}` : `${from} to ${to} of ${total} ${noun}`}
      </p>
      <div className="ad-pager-btns">
        <Button variant="quiet" className="btn-small" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <span className="muted">
          Page {page} of {pages}
        </span>
        <Button variant="quiet" className="btn-small" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

export function titleCase(s: string): string {
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Wall-clock text for "YYYY-MM-DDTHH:MM" values, never shifted by the browser zone. */
export function dateTimeText(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const date = d.toLocaleDateString("en-PH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  if (iso.length < 16) return date;
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  return `${date}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
}

/** Server timestamps are UTC ISO strings; show them in the viewer's zone. */
export function stampText(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PH", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}
