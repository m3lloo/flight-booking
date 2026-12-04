import type { ReactNode } from "react";
import type { ApiError } from "../../api/client";
import { Button } from "../ui";

/** Placeholder rows while a search runs. `cards` lays them out like the stay grid. */
export function ResultsSkeleton({ cards = false, count = cards ? 3 : 4 }: { cards?: boolean; count?: number }) {
  return (
    <ul className={cards ? "stays" : "flights"} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${cards ? "stay stock" : "flight"} skeleton`}>
          <span className="sk sk-l" />
          <span className="sk sk-m" />
          <span className="sk sk-s" />
        </li>
      ))}
    </ul>
  );
}

export function ResultsError({ error, what, retry }: { error: ApiError; what: string; retry: () => void }) {
  return (
    <div className="empty stock" role="alert">
      <h2>{error.status === 429 ? "Slow down a moment" : `We could not load ${what}`}</h2>
      <p>{error.message}</p>
      {error.status === 400 ? null : <Button onClick={retry}>Try again</Button>}
    </div>
  );
}

export function ResultsEmpty({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty stock">
      <h2>{title}</h2>
      <p>{children}</p>
      {actions ? <div className="rs-actions">{actions}</div> : null}
    </div>
  );
}

/** The filter count, announced politely whenever it changes. */
export function ResultCount({ children }: { children: ReactNode }) {
  return (
    <p className="muted filter-count" role="status" aria-live="polite">
      {children}
    </p>
  );
}
