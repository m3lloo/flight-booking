import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { ReviewSummary } from "../api/types";
import { day } from "../lib/format";
import { Dialog } from "./Dialog";
import { RatingStars } from "./RatingStars";
import { Button, Notice } from "./ui";

interface Props {
  hotelId: number | null;
  name: string;
  onClose: () => void;
}

type State = { status: "loading" } | { status: "error"; message: string } | { status: "done"; data: ReviewSummary };

/** Guest reviews for one stay: the average, a 5-to-1 breakdown, then each review. */
export function ReviewsDialog({ hotelId, name, onClose }: Props) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (hotelId === null) return;
    let live = true;
    setState({ status: "loading" });
    api
      .hotelReviews(hotelId)
      .then((data) => live && setState({ status: "done", data }))
      .catch((err: unknown) => live && setState({ status: "error", message: err instanceof ApiError ? err.message : "Something went wrong." }));
    return () => {
      live = false;
    };
  }, [hotelId, attempt]);

  return (
    <Dialog open={hotelId !== null} onClose={onClose} size="md" title={`Reviews of ${name}`}>
      <div aria-live="polite">
        {state.status === "loading" ? (
          <div aria-hidden="true" className="rs-review-skel">
            <span className="sk sk-m" />
            <span className="sk sk-l" />
            <span className="sk sk-s" />
          </div>
        ) : null}
        {state.status === "error" ? (
          <>
            <Notice tone="error">{state.message}</Notice>
            <Button variant="quiet" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </>
        ) : null}
        {state.status === "done" ? <Body data={state.data} /> : null}
      </div>
    </Dialog>
  );
}

function Body({ data }: { data: ReviewSummary }) {
  if (data.count === 0 || data.rating === null) {
    return <p className="muted">No reviews yet. Guests can review a stay after they have travelled.</p>;
  }
  return (
    <>
      <div className="rs-review-summary">
        <div className="rs-review-score">
          <p className="rs-review-avg num">{data.rating.toFixed(1)}</p>
          <RatingStars value={data.rating} size={16} />
          <p className="muted">{data.count === 1 ? "1 review" : `${data.count} reviews`}</p>
        </div>
        <ul className="rs-dist" aria-label="Reviews by rating">
          {(["5", "4", "3", "2", "1"] as const).map((n) => {
            const count = data.distribution[n] ?? 0;
            const pct = data.count ? Math.round((count / data.count) * 100) : 0;
            return (
              <li key={n}>
                <span className="num">
                  {n} star{n === "1" ? "" : "s"}
                </span>
                <span className="rs-dist-bar" aria-hidden="true">
                  <span style={{ width: `${pct}%` }} />
                </span>
                <span className="num muted">{count}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ul className="rs-reviews ruled">
        {data.reviews.map((r) => (
          <li key={r.id} className="rs-review">
            <div className="rs-review-head">
              <RatingStars value={r.rating} size={13} />
              {r.title ? <h3 className="rs-review-title">{r.title}</h3> : null}
            </div>
            {r.body ? <p>{r.body}</p> : null}
            <p className="muted">
              {r.author}
              {r.createdAt ? `, ${day(r.createdAt)}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
