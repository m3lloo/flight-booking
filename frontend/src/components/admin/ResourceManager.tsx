import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { AdminResourceSpec, AdminRow } from "../../api/types";
import { Dialog } from "../Dialog";
import { RatingStars } from "../RatingStars";
import { Button, Notice } from "../ui";
import { EmptyState, ErrorState, Pager, SearchBox, SkeletonRows, errText, useDebounced, useLoad } from "./common";
import { formatValue, isNumeric } from "./format";
import { PointsDialog } from "./PointsDialog";
import { RecordDialog } from "./RecordDialog";

const PAGE_SIZE = 20;

type Modal = { kind: "edit"; row: AdminRow | null } | { kind: "delete"; row: AdminRow } | { kind: "points"; row: AdminRow } | null;

function DeleteDialog({ resource, noun, row, onClose, onDone }: { resource: string; noun: string; row: AdminRow; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api.admin.remove(resource, row.id);
      onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={`Delete ${noun}`}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Keep it
          </Button>
          <Button className="ad-danger-solid" busy={busy} onClick={run}>
            Delete {noun}
          </Button>
        </>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        Delete <strong>{row._title}</strong>? This cannot be undone.
      </p>
    </Dialog>
  );
}

export function ResourceManager({ resource, spec }: { resource: string; spec: AdminResourceSpec }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<Modal>(null);
  const [message, setMessage] = useState("");
  const dq = useDebounced(q.trim());
  const noun = spec.label.replace(/s$/, "").toLowerCase();
  const cols = spec.fields.filter((f) => f.list);

  const { data, error, loading, reload } = useLoad(() => api.admin.list(resource, { q: dq || undefined, page, pageSize: PAGE_SIZE }), [resource, dq, page]);

  // After deleting the last row of a page, step back.
  useEffect(() => {
    if (data && data.items.length === 0 && page > 1) setPage(page - 1);
  }, [data, page]);

  const close = () => setModal(null);
  const canEdit = spec.fields.some((f) => !f.readonly);
  const hasActions = canEdit || spec.canDelete || resource === "users";

  return (
    <div className="ad-stack">
      <div className="ad-toolbar">
        <SearchBox
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          label={`Search ${spec.label.toLowerCase()}`}
          placeholder={`Search ${spec.label.toLowerCase()}`}
        />
        {spec.canCreate ? <Button className="btn-small" onClick={() => setModal({ kind: "edit", row: null })}>Add {noun}</Button> : null}
      </div>
      {message ? <Notice>{message}</Notice> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {!data && !error ? <SkeletonRows /> : null}
      {data && !error ? (
        data.items.length === 0 ? (
          <EmptyState title={q ? `No ${spec.label.toLowerCase()} match` : `No ${spec.label.toLowerCase()} yet`}>
            {q ? "Try a different search." : spec.canCreate ? `Use Add ${noun} to create the first one.` : "Nothing to show here yet."}
          </EmptyState>
        ) : (
          <div className={`ad-scroll ${loading ? "ad-dim" : ""}`} role="region" aria-label={`${spec.label} table`} tabIndex={0} aria-busy={loading}>
            <table className="ad-table">
              <caption className="visually-hidden">{spec.label}</caption>
              <thead>
                <tr>
                  {cols.map((f) => (
                    <th key={f.name} scope="col" className={isNumeric(f) ? "ad-num" : undefined}>
                      {f.label}
                    </th>
                  ))}
                  {hasActions ? (
                    <th scope="col" className="ad-actions-col">
                      Actions
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id}>
                    {cols.map((f, i) => {
                      const v = row[f.name];
                      const body =
                        resource === "reviews" && f.name === "rating" && typeof v === "number" ? <RatingStars value={v} /> : formatValue(f, v) || <span className="muted">None</span>;
                      return i === 0 ? (
                        <th key={f.name} scope="row">
                          {body}
                        </th>
                      ) : (
                        <td key={f.name} className={isNumeric(f) ? "ad-num" : undefined}>
                          {body}
                        </td>
                      );
                    })}
                    {hasActions ? (
                      <td className="ad-actions-col">
                        <div className="ad-actions">
                          {canEdit ? (
                            <Button variant="quiet" className="btn-small" aria-label={`Edit ${row._title}`} onClick={() => setModal({ kind: "edit", row })}>
                              Edit
                            </Button>
                          ) : null}
                          {resource === "users" ? (
                            <Button variant="quiet" className="btn-small" aria-label={`Adjust points for ${row._title}`} onClick={() => setModal({ kind: "points", row })}>
                              Points
                            </Button>
                          ) : null}
                          {spec.canDelete ? (
                            <Button variant="quiet" className="btn-small ad-danger" aria-label={`Delete ${row._title}`} onClick={() => setModal({ kind: "delete", row })}>
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
      {data ? <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} noun={spec.label.toLowerCase()} /> : null}

      {modal?.kind === "edit" ? (
        <RecordDialog
          key={modal.row?.id ?? "new"}
          resource={resource}
          spec={spec}
          row={modal.row}
          onClose={close}
          onSaved={(saved, created) => {
            close();
            setMessage(`${created ? "Added" : "Saved"} ${saved._title}.`);
            reload();
          }}
        />
      ) : null}
      {modal?.kind === "delete" ? (
        <DeleteDialog
          resource={resource}
          noun={noun}
          row={modal.row}
          onClose={close}
          onDone={() => {
            setMessage(`Deleted ${modal.row._title}.`);
            close();
            reload();
          }}
        />
      ) : null}
      {modal?.kind === "points" ? <PointsDialog user={modal.row} onClose={close} /> : null}
    </div>
  );
}
