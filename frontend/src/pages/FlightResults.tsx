import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Cabin, FlightOffer, FlightQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { priceCaps, tally } from "../components/results/filters";
import { ResultCount, ResultsEmpty, ResultsError, ResultsSkeleton } from "../components/results/States";
import { ResultsHead } from "../components/results/ResultsHead";
import { SaveSearch } from "../components/SaveSearch";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { useMoney } from "../context/Prefs";
import { cityFor } from "../lib/airports";
import { CountUp } from "../lib/anim";
import { cabinLabel, day, duration, plural, time } from "../lib/format";
import { checkoutPath, saveSelection } from "../lib/selection";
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
  const returnDate = p.get("returnDate") ?? "";
  return {
    origin,
    destination,
    date,
    ...(returnDate ? { returnDate } : {}),
    passengers: Math.min(9, Math.max(1, Number(p.get("passengers")) || 1)),
    cabin: (p.get("cabin")?.toUpperCase() as Cabin) || "ECONOMY",
  };
}

interface RowProps {
  offer: FlightOffer;
  passengers: number;
  index: number;
  action: string;
  onSelect: () => void;
  /** For the return leg: the fare of the outbound flight already chosen. */
  outboundPrice?: number;
}

function Row({ offer, passengers, index, action, onSelect, outboundPrice }: RowProps) {
  const reduce = useReducedMotion();
  const money = useMoney();
  const roundTrip = outboundPrice !== undefined ? outboundPrice + offer.price : null;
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
        <p className="muted">{[duration(offer.durationMinutes), offer.stops === 0 ? "Nonstop" : plural(offer.stops, "stop"), offer.cabin].filter(Boolean).join(", ")}</p>
        {offer.seatsAvailable != null && offer.seatsAvailable <= 6 ? <p className="flight-low">Only {offer.seatsAvailable} seats left</p> : null}
      </div>
      <div className="flight-buy">
        <p className="flight-price num">
          <CountUp value={offer.price} currency={offer.currency} delay={index * 60} />
        </p>
        <p className="muted">{roundTrip === null ? (passengers > 1 ? `each, ${money(offer.price * passengers)} total` : "per traveller") : "this flight, per traveller"}</p>
        {roundTrip !== null ? (
          <p className="rs-roundtrip num">
            Round trip {money(roundTrip)} each{passengers > 1 ? `, ${money(roundTrip * passengers)} for ${passengers}` : ""}
          </p>
        ) : null}
        <Button onClick={onSelect} variant="quiet" aria-label={`${action}: ${offer.flightNumber} departing ${time(offer.departureTime)}`}>
          {action}
        </Button>
      </div>
    </motion.li>
  );
}

function Steps({ step }: { step: 1 | 2 }) {
  return (
    <ol className="rs-steps" aria-label="Booking steps">
      <li aria-current={step === 1 ? "step" : undefined} className={step === 1 ? "is-on" : "is-done"}>
        <span className="rs-step-n num">1</span>
        <span>Outbound flight</span>
      </li>
      <li aria-current={step === 2 ? "step" : undefined} className={step === 2 ? "is-on" : ""}>
        <span className="rs-step-n num">2</span>
        <span>Return flight</span>
      </li>
    </ol>
  );
}

export default function FlightResults() {
  const [params] = useSearchParams();
  // A new search remounts the page body, which clears filters, the chosen outbound flight and the editor.
  return <FlightResultsBody key={params.toString()} params={params} />;
}

function FlightResultsBody({ params }: { params: URLSearchParams }) {
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const money = useMoney();
  const [sort, setSort] = useState<Sort>("price");
  const [nonstop, setNonstop] = useState(false);
  const [part, setPart] = useState<Part>("any");
  const [airline, setAirline] = useState("any");
  const [cap, setCap] = useState("any");
  const [editing, setEditing] = useState(false);
  const [outbound, setOutbound] = useState<FlightOffer | null>(null);

  const round = Boolean(query?.returnDate);
  const step: 1 | 2 = round && outbound ? 2 : 1;
  const title = query ? `${cityFor(query.origin)} to ${cityFor(query.destination)}` : "Flights";
  useTitle(title);

  const result = useSearch(query ? params.toString() : null, (signal) => api.searchFlights(query!, signal));
  const data = result.status === "done" ? result.data : null;

  const legOffers = useMemo<FlightOffer[]>(() => {
    if (!data) return [];
    if (step === 1) return data.offers;
    // The return flight must leave after the outbound one lands.
    return (data.returnOffers ?? []).filter((o) => !outbound || o.departureTime > outbound.arrivalTime);
  }, [data, step, outbound]);

  const airlines = useMemo(() => tally(legOffers.map((o) => o.airline)), [legOffers]);
  const caps = useMemo(() => priceCaps(legOffers.map((o) => o.price)), [legOffers]);
  const capOptions: Option[] = [{ value: "any", label: "Any price" }, ...caps.map((c) => ({ value: String(c), label: `Under ${money(c)}` }))];
  const airlineOptions: Option[] = [{ value: "any", label: "Any airline" }, ...airlines.map((a) => ({ value: a, label: a }))];

  const offers = useMemo(() => {
    const limit = cap === "any" ? Infinity : Number(cap);
    const list = legOffers.filter(
      (o) => (!nonstop || o.stops === 0) && inPart(o.departureTime, part) && (airline === "any" || o.airline === airline) && o.price <= limit,
    );
    const by: Record<Sort, (a: FlightOffer, b: FlightOffer) => number> = {
      price: (a, b) => a.price - b.price,
      depart: (a, b) => a.departureTime.localeCompare(b.departureTime),
      duration: (a, b) => (a.durationMinutes ?? 1e9) - (b.durationMinutes ?? 1e9),
    };
    return [...list].sort(by[sort]);
  }, [legOffers, sort, nonstop, part, airline, cap]);

  const filtered = nonstop || part !== "any" || airline !== "any" || cap !== "any";
  function clearFilters() {
    setNonstop(false);
    setPart("any");
    setAirline("any");
    setCap("any");
  }

  function chooseOutbound(offer: FlightOffer) {
    clearFilters();
    setOutbound(offer);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function backToOutbound() {
    clearFilters();
    setOutbound(null);
  }

  function choose(offer: FlightOffer) {
    if (!data || !query) return;
    if (!round) {
      saveSelection({ kind: "flight", offer, searchId: data.searchId, query });
      navigate(checkoutPath.flight);
    } else if (step === 1) {
      chooseOutbound(offer);
    } else if (outbound) {
      saveSelection({ kind: "flight", offer: outbound, returnOffer: offer, searchId: data.searchId, query });
      navigate(checkoutPath.flight);
    }
  }

  const saveParams = useMemo(() => {
    if (!query) return {};
    const p: Record<string, string> = {
      origin: query.origin,
      destination: query.destination,
      date: query.date,
      passengers: String(query.passengers),
      cabin: query.cabin,
    };
    if (query.returnDate) p.returnDate = query.returnDate;
    return p;
  }, [query]);

  const cheapestFare = useMemo(() => {
    if (!data || data.offers.length === 0) return null;
    const out = Math.min(...data.offers.map((o) => o.price));
    if (!round) return out;
    const back = data.returnOffers?.length ? Math.min(...data.returnOffers.map((o) => o.price)) : null;
    return back === null ? null : out + back;
  }, [data, round]);

  const summary = query ? (
    <>
      {day(query.date, true)}
      {query.returnDate ? ` to ${day(query.returnDate, true)}` : ""}, {plural(query.passengers, "traveller")}, {cabinLabel[query.cabin] ?? query.cabin}
      {round ? ", round trip" : ""}
    </>
  ) : null;

  const noReturn = round && data !== null && (data.returnOffers?.length ?? 0) === 0;
  const stepTitle =
    step === 1
      ? round
        ? "Choose your outbound flight"
        : null
      : "Choose your return flight";

  return (
    <div className="container page">
      <ResultsHead
        title={title}
        summary={summary}
        editing={editing}
        onToggleEdit={() => setEditing((e) => !e)}
        actions={
          query ? (
            <SaveSearch
              kind="flight"
              label={`${cityFor(query.origin)} to ${cityFor(query.destination)}${round ? " (round trip)" : ""}`}
              params={saveParams}
              alert={{ unit: "traveller", cheapest: cheapestFare }}
            />
          ) : null
        }
      />

      {editing || !query ? <SearchPanel mode="flights" lockMode flight={query ?? undefined} className="results-search" /> : null}

      {!query ? (
        <Notice>Choose where you are flying and when to see fares.</Notice>
      ) : (
        <>
          {data?.notice ? <Notice>{data.notice}</Notice> : null}

          {round ? <Steps step={step} /> : null}

          {stepTitle ? (
            <h2 className="rs-step-title">
              {stepTitle}
              {step === 2 ? <span className="muted rs-step-route"> {cityFor(query.destination)} to {cityFor(query.origin)}, {day(query.returnDate ?? "", true)}</span> : null}
            </h2>
          ) : null}

          {step === 2 && outbound ? (
            <div className="rs-chosen stock">
              <div>
                <p className="rs-chosen-label">Your outbound flight</p>
                <p className="rs-chosen-line num">
                  {day(outbound.departureTime, true)}, {time(outbound.departureTime)} {outbound.origin} to {time(outbound.arrivalTime)} {outbound.destination}
                </p>
                <p className="muted">
                  {outbound.airline} {outbound.flightNumber}, {money(outbound.price)} per traveller
                </p>
              </div>
              <Button variant="quiet" onClick={backToOutbound}>
                Change
              </Button>
            </div>
          ) : null}

          {step === 1 && noReturn && result.status === "done" ? (
            <Notice>There are no return flights on {day(query.returnDate ?? "", true)}. You can still pick an outbound flight, or change your dates.</Notice>
          ) : null}

          <div className="filters rs-filters" role="group" aria-label="Filter and sort">
            <div className="filter">
              <label htmlFor="sort-by">Sort by</label>
              <Select id="sort-by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORT_OPTIONS} />
            </div>
            <div className="filter">
              <label htmlFor="leaving">Leaving</label>
              <Select id="leaving" value={part} onChange={(v) => setPart(v as Part)} options={PART_OPTIONS} />
            </div>
            {airlines.length > 1 ? (
              <div className="filter">
                <label htmlFor="airline">Airline</label>
                <Select id="airline" value={airline} onChange={setAirline} options={airlineOptions} />
              </div>
            ) : null}
            {caps.length ? (
              <div className="filter">
                <label htmlFor="max-price">Price</label>
                <Select id="max-price" value={cap} onChange={setCap} options={capOptions} />
              </div>
            ) : null}
            <label className="check">
              <input type="checkbox" checked={nonstop} onChange={(e) => setNonstop(e.target.checked)} />
              <span>Nonstop only</span>
            </label>
            {filtered ? (
              <Button variant="quiet" className="btn-small" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
            {result.status === "done" ? <ResultCount>{plural(offers.length, "flight")}</ResultCount> : null}
          </div>

          {result.status === "loading" ? <ResultsSkeleton /> : null}
          {result.status === "error" ? <ResultsError error={result.error} what="flights" retry={result.retry} /> : null}

          {result.status === "done" && offers.length === 0 ? (
            step === 2 && legOffers.length === 0 ? (
              <ResultsEmpty
                title="No return flights that day"
                actions={
                  <>
                    <Button onClick={() => setEditing(true)}>Change dates</Button>
                    <Button variant="quiet" onClick={backToOutbound}>
                      Change outbound flight
                    </Button>
                  </>
                }
              >
                Nothing flies back on {day(query.returnDate ?? "", true)} after your outbound flight lands. Try another return day.
              </ResultsEmpty>
            ) : legOffers.length ? (
              <ResultsEmpty
                title="No flights match"
                actions={
                  <Button variant="quiet" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              >
                Try loosening the filters above.
              </ResultsEmpty>
            ) : (
              <ResultsEmpty
                title="No flights match"
                actions={
                  <Button variant="quiet" onClick={() => setEditing(true)}>
                    Change search
                  </Button>
                }
              >
                Nothing is scheduled for this route and date. Try another day or a nearby airport.
              </ResultsEmpty>
            )
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="flights stock ruled">
              {offers.map((o, i) => (
                <Row
                  key={o.id}
                  offer={o}
                  index={i}
                  passengers={query.passengers}
                  action={round ? (step === 1 ? "Choose outbound" : "Select return") : "Select"}
                  outboundPrice={step === 2 && outbound ? outbound.price : undefined}
                  onSelect={() => choose(o)}
                />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
