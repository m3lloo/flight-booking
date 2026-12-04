import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import type { SavedSearch } from "../../api/types";
import { Button, Notice } from "../ui";
import { ConfirmDelete } from "./ConfirmDelete";
import { describeParams, resultsPath } from "./summary";

const KIND = { flight: "Flights", hotel: "Stays", car: "Cars", tour: "Tours" } as const;

interface Props {
  items: SavedSearch[] | null;
  error: string | null;
  onRetry: () => void;
  onDeleted: (id: number) => void;
}

export function SavedSearches({ items, error, onRetry, onDeleted }: Props) {
  const navigate = useNavigate();
  const [target, setTarget] = useState<SavedSearch | null>(null);
  const [note, setNote] = useState("");

  return (
    <section className="stock ac-panel" aria-labelledby="ac-saved">
      <h2 id="ac-saved" className="account-h">
        Saved searches
      </h2>
      {error ? (
        <>
          <Notice tone="error">{error}</Notice>
          <Button variant="quiet" className="btn-small" onClick={onRetry}>
            Try again
          </Button>
        </>
      ) : items === null ? (
        <div aria-busy="true" aria-label="Loading saved searches">
          <span className="sk sk-l" />
        </div>
      ) : items.length === 0 ? (
        <p className="muted">Nothing saved yet. Use "Save this search" on a results page to keep it here.</p>
      ) : (
        <ul className="ac-rows">
          {items.map((s) => (
            <li key={s.id}>
              <div className="ac-rows-main">
                <p className="ac-rows-title">{s.label}</p>
                <p className="muted">
                  {KIND[s.kind]}
                  {describeParams(s.kind, s.params) ? `: ${describeParams(s.kind, s.params)}` : ""}
                </p>
              </div>
              <div className="ac-rows-actions">
                <Button className="btn-small" onClick={() => navigate(resultsPath(s.kind, s.params))}>
                  Run
                </Button>
                <Button variant="quiet" className="btn-small" aria-label={`Delete saved search ${s.label}`} onClick={() => setTarget(s)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite" className="ac-live">
        {note ? <p className="muted">{note}</p> : null}
      </div>
      <ConfirmDelete
        open={target !== null}
        title="Delete this saved search?"
        description={target ? `"${target.label}" will be removed. You can always save it again.` : ""}
        confirmLabel="Delete search"
        onClose={() => setTarget(null)}
        onConfirm={async () => {
          if (!target) return;
          await api.deleteSearch(target.id);
          onDeleted(target.id);
          setNote(`Deleted "${target.label}".`);
        }}
      />
    </section>
  );
}
