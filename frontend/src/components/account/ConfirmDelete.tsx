import { useState } from "react";
import { Dialog } from "../Dialog";
import { Button, Notice } from "../ui";

interface Props {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

/** Explicit confirmation for a destructive action. Stays open with the error if it fails. */
export function ConfirmDelete({ open, title, description, confirmLabel, onClose, onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch {
      setError("Could not delete it. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="quiet" onClick={onClose} data-autofocus>
            Keep it
          </Button>
          <Button className="ac-danger" busy={busy} onClick={go}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
    </Dialog>
  );
}
