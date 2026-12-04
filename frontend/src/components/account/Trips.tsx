import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { Booking } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { bookingTitle, bookingWhen, KIND_LABEL, startDate, tripBucket, type TripBucket } from "../booking/helpers";
import { KindIcon, StatusChip } from "../booking/parts";
import { Button, LinkButton, Notice } from "../ui";

const TABS: Array<{ key: TripBucket; label: string }> = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
  { key: "cancelled", label: "Cancelled" },
];

const EMPTY: Record<TripBucket, string> = {
  upcoming: "Nothing coming up. Search for your next trip above.",
  past: "Trips you have taken appear here.",
  cancelled: "Cancelled and expired bookings appear here.",
};

function TripRow({ b }: { b: Booking }) {
  const money = useMoney();
  const when = bookingWhen(b);
  return (
    <li className="trip ac-trip">
      <span className="trip-icon">
        <KindIcon kind={b.type} />
      </span>
      <div>
        <p className="trip-title">
          <Link to={`/booking/${b.reference}`} state={{ booking: b }} className="trip-link">
            {bookingTitle(b)}
          </Link>
        </p>
        <p className="muted">{[KIND_LABEL[b.type], when].filter(Boolean).join(", ")}</p>
        <p className="muted num">{b.reference}</p>
      </div>
      <div className="trip-side">
        <p className="trip-price num">{money(b.totalPrice, b.currency)}</p>
        <StatusChip status={b.status} />
      </div>
    </li>
  );
}

interface Props {
  trips: Booking[] | null;
  error: string | null;
  onRetry: () => void;
}

export function Trips({ trips, error, onRetry }: Props) {
  const [tab, setTab] = useState<TripBucket>("upcoming");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const groups = useMemo(() => {
    const g: Record<TripBucket, Booking[]> = { upcoming: [], past: [], cancelled: [] };
    for (const b of trips ?? []) g[tripBucket(b)].push(b);
    g.upcoming.sort((a, c) => startDate(a).localeCompare(startDate(c)));
    g.past.sort((a, c) => startDate(c).localeCompare(startDate(a)));
    g.cancelled.sort((a, c) => startDate(c).localeCompare(startDate(a)));
    return g;
  }, [trips]);

  function onKey(e: KeyboardEvent, i: number) {
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length];
    setTab(t.key);
    refs.current[t.key]?.focus();
  }

  const list = groups[tab];
  return (
    <section aria-labelledby="ac-trips-h">
      <h2 id="ac-trips-h" className="account-h">
        Your trips
      </h2>
      <div className="tabs ac-tabs" role="tablist" aria-label="Trips">
        {TABS.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[t.key] = el;
            }}
            type="button"
            role="tab"
            id={`ac-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="ac-trips-panel"
            tabIndex={tab === t.key ? 0 : -1}
            className="tab"
            onClick={() => setTab(t.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.label}
            {trips ? <span className="ac-count"> {groups[t.key].length}</span> : null}
          </button>
        ))}
      </div>
      <div id="ac-trips-panel" role="tabpanel" aria-labelledby={`ac-tab-${tab}`} className="ac-tabpanel">
        {error ? (
          <div className="empty stock">
            <Notice tone="error">{error}</Notice>
            <Button variant="quiet" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : trips === null ? (
          <div className="stock trips" aria-busy="true" aria-label="Loading trips">
            {[0, 1].map((i) => (
              <div key={i} className="trip skeleton">
                <span className="sk sk-m" />
                <span className="sk sk-s" />
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="empty stock">
            <h3>{trips.length === 0 ? "No trips yet" : `No ${tab} trips`}</h3>
            <p>{trips.length === 0 ? "Bookings you make while signed in appear here. Already have a reference? Look it up with your email and add it to your account." : EMPTY[tab]}</p>
            <div className="actions">
              <LinkButton to="/flights" variant="primary">
                Search flights
              </LinkButton>
              <LinkButton to="/lookup" variant="quiet">
                Find a booking
              </LinkButton>
            </div>
          </div>
        ) : (
          <ul className="stock trips">
            {list.map((b) => (
              <TripRow key={b.reference} b={b} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
