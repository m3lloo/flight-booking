import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Cabin, FlightOffer, FlightQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { cityFor } from "../lib/airports";
import { cabinLabel, day, duration, money, plural, time } from "../lib/format";
import { CountUp } from "../lib/anim";
import { saveSelection } from "../lib/selection";
import { useSearch } from "../lib/useSearch";

type Sort = "price" | "depart" | "duration";
type Part = "any" | "morning" | "afternoon" | "evening";

const SORT_OPTIONS: Option[] = [
  { value: "price", label: "Lowest price" },
  { value: "depart", label: "Earliest departure" },
  { value: "duration", label: "Shortest trip" },
];
const PART_OPTIONS: Option[] = [
  { value: "any", label: "Any time" },
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
];

const hourOf = (iso: string) => Number(iso.slice(11, 13));
const inPart = (iso: string, p: Part) => {
  const h = hourOf(iso);
  return p === "any" || (p === "morning" && h < 12) || (p === "afternoon" && h >= 12 && h < 18) || (p === "evening" && h >= 18);
};

function readQuery(p: URLSearchParams): FlightQuery | null {
  const origin = p.get("origin")?.toUpperCase() ?? "";
  const destination = p.get("destination")?.toUpperCase() ?? "";
  const date = p.get("date") ?? "";
  if (!origin || !destination || !date) return null;
  return {
    origin,
    destination,
    date,
    passengers: Math.min(9, Math.max(1, Number(p.get("passengers")) || 1)),
    cabin: (p.get("cabin")?.toUpperCase() as Cabin) || "ECONOMY",
  };
}

function Row({ offer, passengers, onSelect, index }: { offer: FlightOffer; passengers: number; onSelect: () => void; index: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      className="flight"
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flight-times">
        <p className="flight-time num">
          {time(offer.departureTime)}
          <span className="flight-code">{offer.origin}</span>
        </p>
        <p className="flight-line" aria-hidden="true" />
        <p className="flight-time num">
          {time(offer.arrivalTime)}
          <span className="flight-code">{offer.destination}</span>
        </p>
      </div>
      <div className="flight-meta">
        <p className="flight-name">
          {offer.airline} {offer.flightNumber.replace(offer.airline, "").trim() || offer.flightNumber}
        </p>
        <p className="muted">
          {[duration(offer.durationMinutes), offer.stops === 0 ? "Nonstop" : plural(offer.stops, "stop"), offer.cabin].filter(Boolean).join(", ")}
        </p>
        {offer.seatsAvailable != null && offer.seatsAvailable <= 6 ? <p className="flight-low">Only {offer.seatsAvailable} seats left</p> : null}
      </div>
      <div className="flight-buy">
        <p className="flight-price num">
          <CountUp value={offer.price} currency={offer.currency} delay={index * 60} />
        </p>
        <p className="muted">{passengers > 1 ? `each, ${money(offer.price * passengers, offer.currency)} total` : "per traveller"}</p>
        <Button onClick={onSelect} variant="quiet" aria-label={`Select ${offer.flightNumber} departing ${time(offer.departureTime)}`}>
          Select
        </Button>
      </div>
    </motion.li>
  );
}

function Skeleton() {
  return (
    <ul className="flights" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flight skeleton">
          <span className="sk sk-l" />
          <span className="sk sk-m" />
          <span className="sk sk-s" />
        </li>
      ))}
    </ul>
  );
}

export default function FlightResults() {
  const [params] = useSearchParams();
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>("price");
  const [nonstop, setNonstop] = useState(false);
  const [part, setPart] = useState<Part>("any");
  const [editing, setEditing] = useState(false);

  const title = query ? `${cityFor(query.origin)} to ${cityFor(query.destination)}` : "Flights";
  useTitle(title);

  const key = query ? params.toString() : null;
  const result = useSearch(key, (signal) => api.searchFlights(query!, signal));

  const offers = useMemo(() => {
    if (result.status !== "done") return [];
    const list = result.data.offers.filter((o) => (!nonstop || o.stops === 0) && inPart(o.departureTime, part));
    const by: Record<Sort, (a: FlightOffer, b: FlightOffer) => number> = {
      price: (a, b) => a.price - b.price,
      depart: (a, b) => a.departureTime.localeCompare(b.departureTime),
      duration: (a, b) => (a.durationMinutes ?? 1e9) - (b.durationMinutes ?? 1e9),
    };
    return [...list].sort(by[sort]);
  }, [result, sort, nonstop, part]);

  function select(offer: FlightOffer) {
    if (result.status !== "done" || !query) return;
    saveSelection({ kind: "flight", offer, searchId: result.data.searchId, query });
    navigate("/flights/book");
  }

  return (
    <div className="container page">
      <header className="results-head">
        <div>
          <h1 className="results-title">{title}</h1>
          {query ? (
            <p className="muted">
              {day(query.date, true)}, {plural(query.passengers, "traveller")}, {cabinLabel[query.cabin] ?? query.cabin}
            </p>
          ) : null}
        </div>
        <Button variant="quiet" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          {editing ? "Close" : "Change search"}
        </Button>
      </header>

      {editing || !query ? <SearchPanel mode="flights" lockMode flight={query ?? undefined} className="results-search" /> : null}

      {!query ? (
        <Notice>Choose where you are flying and when to see fares.</Notice>
      ) : (
        <>
          {result.status === "done" && result.data.notice ? <Notice>{result.data.notice}</Notice> : null}

          <div className="filters" role="group" aria-label="Filter and sort">
            <div className="filter">
              <label htmlFor="sort-by">Sort by</label>
              <Select id="sort-by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORT_OPTIONS} />
            </div>
            <div className="filter">
              <label htmlFor="leaving">Leaving</label>
              <Select id="leaving" value={part} onChange={(v) => setPart(v as Part)} options={PART_OPTIONS} />
            </div>
            <label className="check">
              <input type="checkbox" checked={nonstop} onChange={(e) => setNonstop(e.target.checked)} />
              <span>Nonstop only</span>
            </label>
            {result.status === "done" ? (
              <p className="muted filter-count" aria-live="polite">
                {plural(offers.length, "flight")}
              </p>
            ) : null}
          </div>

          {result.status === "loading" ? <Skeleton /> : null}

          {result.status === "error" ? (
            <div className="empty stock">
              <h2>{result.error.status === 429 ? "Slow down a moment" : "We could not load flights"}</h2>
              <p>{result.error.message}</p>
              {result.error.status === 400 ? null : <Button onClick={result.retry}>Try again</Button>}
            </div>
          ) : null}

          {result.status === "done" && offers.length === 0 ? (
            <div className="empty stock">
              <h2>No flights match</h2>
              <p>
                {result.data.offers.length
                  ? "Try loosening the filters above."
                  : "Nothing is scheduled for this route and date. Try another day or a nearby airport."}
              </p>
              {result.data.offers.length ? (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setNonstop(false);
                    setPart("any");
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button variant="quiet" onClick={() => setEditing(true)}>
                  Change search
                </Button>
              )}
            </div>
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="flights stock ruled">
              {offers.map((o, i) => (
                <Row key={o.id} offer={o} index={i} passengers={query.passengers} onSelect={() => select(o)} />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
