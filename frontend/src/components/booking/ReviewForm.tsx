import { useId, useState, type FormEvent } from "react";
import { api, ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { StarInput } from "../RatingStars";
import { Button, Field, Notice } from "../ui";

export function ReviewSection({ b, proof, onDone }: { b: Booking; proof: { email?: string }; onDone: (b: Booking) => void }) {
  const uid = useId();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hotel = b.type === "bundle" ? b.hotel?.name : b.item?.name;

  if (b.actions?.hasReview) {
    return (
      <section className="stock ac-section" aria-labelledby="ac-review">
        <h2 id="ac-review" className="account-h">
          Your review
        </h2>
        <p>Thanks for your review{hotel ? ` of ${hotel}` : ""}. It helps other travellers choose.</p>
      </section>
    );
  }
  if (!b.actions?.canReview) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (rating < 1) {
      setError("Choose a rating from 1 to 5 stars.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.review(b.reference, { rating, title: title.trim(), body: body.trim() }, proof);
      onDone(r.booking);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send your review. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stock ac-section" aria-labelledby="ac-review">
      <h2 id="ac-review" className="account-h">
        Review your stay
      </h2>
      <form className="ac-form" onSubmit={submit} noValidate>
        <div aria-live="polite">{error ? <Notice tone="error">{error}</Notice> : null}</div>
        <StarInput value={rating} onChange={setRating} label={`How was ${hotel ?? "your stay"}?`} />
        <Field id={`${uid}-t`} label="Title (optional)">
          {(a) => <input {...a} type="text" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field id={`${uid}-b`} label="Your review (optional)">
          {(a) => <textarea {...a} className="ac-textarea" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />}
        </Field>
        <div className="actions">
          <Button type="submit" busy={busy}>
            Send review
          </Button>
        </div>
      </form>
    </section>
  );
}
