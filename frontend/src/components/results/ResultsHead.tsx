import type { ReactNode } from "react";
import { Button } from "../ui";

interface Props {
  title: string;
  summary?: ReactNode;
  editing: boolean;
  onToggleEdit: () => void;
  /** Save search and price alert buttons. */
  actions?: ReactNode;
}

export function ResultsHead({ title, summary, editing, onToggleEdit, actions }: Props) {
  return (
    <header className="results-head">
      <div>
        <h1 className="results-title">{title}</h1>
        {summary ? <p className="muted">{summary}</p> : null}
      </div>
      <div className="rs-head-actions">
        {actions}
        <Button variant="quiet" onClick={onToggleEdit} aria-expanded={editing}>
          {editing ? "Close" : "Change search"}
        </Button>
      </div>
    </header>
  );
}
