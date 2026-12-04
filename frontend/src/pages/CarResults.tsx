import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { CarOffer, CarQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { ChipGroup } from "../components/results/ChipGroup";
import { tally, toggle } from "../components/results/filters";
import { ResultsHead } from "../components/results/ResultsHead";
import { ResultCount, ResultsEmpty, ResultsError, ResultsSkeleton } from "../components/results/States";
import { SaveSearch } from "../components/SaveSearch";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { useMoney } from "../context/Prefs";
import { CountUp } from "../lib/anim";
import { day, nightsBetween, plural } from "../lib/format";
import { checkoutPath, saveSelection } from "../lib/selection";
import { useSearch } from "../lib/useSearch";

type Sort = "price" | "seats" | "category";
type Query = Omit<CarQuery, "days">;

const SORT_OPTIONS: Option[] = [
  { value: "price", label: "Lowest price" },
  { value: "seats", label: "Most seats" },
  { value: "category", label: "Category" },
];

function readQuery(p: URLSearchParams): Query | null {
  const city = p.get("city")?.trim() ?? "";
  const pickupDate = p.get("pickupDate") ?? "";
  const dropoffDate = p.get("dropoffDate") ?? "";
  if (!city || !pickupDate || !dropoffDate) return null;
  return { city, pickupDate, dropoffDate };
}

const stains = ["--stain-1", "--stain-2", "--stain-3", "--stain-4"];

function Card({ car, index, onSelect }: { car: CarOffer; index: number; onSelect: () => void }) {
  const reduce = useReducedMotion();
  const money = useMoney();
  return (
    <motion.li
      className="stay stock"
      style={{ ["--tint" as string]: `var(${stains[index % stains.length]})` }}
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(index, 8) * 0.05, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="stay-strip" aria-hidden="true" />
      <p className="rs-kicker">{car.category}</p>
      <h2 className="stay-name">{car.name}</h2>
      <p className="muted">
        {plural(car.seats, "seat")}, {plural(car.bags, "bag")}, {car.transmission}, {car.fuel}
      </p>
      {car.features.length ? (
        <ul className="chips">
          {car.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
      {car.unitsLeft <= 2 ? <p className="flight-low">Only {car.unitsLeft} left</p> : null}
      <div className="stay-foot">
        <p>
          <span className="stay-price num">
            <CountUp value={car.pricePerDay} currency={car.currency} />
          </span>
          <span className="muted"> a day</span>
        </p>
        <p className="muted num">
          {money(car.total)} for {plural(car.days, "day")}
        </p>
        <Button onClick={onSelect} variant="quiet" aria-label={`Select ${car.name}`}>
          Select
        </Button>
      </div>
    </motion.li>
  );
}

export default function CarResults() {
  const [params] = useSearchParams();
  return <CarResultsBody key={params.toString()} params={params} />;
}

function CarResultsBody({ params }: { params: URLSearchParams }) {
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>("price");
  const [categories, setCategories] = useState<ReadonlySet<string>>(new Set());
  const [transmission, setTransmission] = useState("any");
  const [seats, setSeats] = useState("0");
  const [editing, setEditing] = useState(false);

  useTitle(query ? `Cars in ${query.city}` : "Cars");
  const result = useSearch(query ? params.toString() : null, (signal) => api.searchCars(query!, signal));
  const all = useMemo(() => (result.status === "done" ? result.data.offers : []), [result]);

  const categoryOptions = useMemo(() => tally(all.map((c) => c.category)).map((c) => ({ value: c, label: c })), [all]);
  const transmissions = useMemo(() => tally(all.map((c) => c.transmission)), [all]);
  const maxSeats = all.reduce((m, c) => Math.max(m, c.seats), 0);
  const seatOptions: Option[] = [{ value: "0", label: "Any size" }, ...[4, 5, 7].filter((n) => n <= maxSeats).map((n) => ({ value: String(n), label: `${n}+ seats` }))];
  const transOptions: Option[] = [{ value: "any", label: "Any" }, ...transmissions.map((t) => ({ value: t, label: t }))];

  const offers = useMemo(() => {
    const list = all.filter((c) => (categories.size === 0 || categories.has(c.category)) && (transmission === "any" || c.transmission === transmission) && c.seats >= Number(seats));
    const by: Record<Sort, (a: CarOffer, b: CarOffer) => number> = {
      price: (a, b) => a.pricePerDay - b.pricePerDay,
      seats: (a, b) => b.seats - a.seats || a.pricePerDay - b.pricePerDay,
      category: (a, b) => a.category.localeCompare(b.category) || a.pricePerDay - b.pricePerDay,
    };
    return [...list].sort(by[sort]);
  }, [all, categories, transmission, seats, sort]);

  const filtered = categories.size > 0 || transmission !== "any" || seats !== "0";
  function clearFilters() {
    setCategories(new Set());
    setTransmission("any");
    setSeats("0");
  }

  function select(offer: CarOffer) {
    if (result.status !== "done" || !query) return;
    const days = result.data.query?.days ?? Math.max(1, nightsBetween(query.pickupDate, query.dropoffDate));
    saveSelection({ kind: "car", offer, searchId: result.data.searchId, query: { ...query, days } });
    navigate(checkoutPath.car);
  }

  const days = query ? Math.max(1, nightsBetween(query.pickupDate, query.dropoffDate)) : 0;

  return (
    <div className="container page">
      <ResultsHead
        title={query ? `Cars in ${query.city}` : "Find a car"}
        summary={query ? <>Pick up {day(query.pickupDate)}, drop off {day(query.dropoffDate)}, {plural(days, "day")}</> : null}
        editing={editing}
        onToggleEdit={() => setEditing((e) => !e)}
        actions={query ? <SaveSearch kind="car" label={`Cars in ${query.city}`} params={{ ...query }} /> : null}
      />

      {editing || !query ? <SearchPanel mode="cars" lockMode car={query ?? undefined} className="results-search" /> : null}

      {query ? (
        <>
          {result.status === "done" && result.data.notice ? <Notice>{result.data.notice}</Notice> : null}

          <div className="rs-filterpanel" role="group" aria-label="Filter and sort">
            <div className="filters rs-filters">
              <div className="filter">
                <label htmlFor="sort-by">Sort by</label>
                <Select id="sort-by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORT_OPTIONS} />
              </div>
              {transmissions.length > 1 ? (
                <div className="filter">
                  <label htmlFor="transmission">Transmission</label>
                  <Select id="transmission" value={transmission} onChange={setTransmission} options={transOptions} />
                </div>
              ) : null}
              {seatOptions.length > 1 ? (
                <div className="filter">
                  <label htmlFor="seats">Seats</label>
                  <Select id="seats" value={seats} onChange={setSeats} options={seatOptions} />
                </div>
              ) : null}
              {filtered ? (
                <Button variant="quiet" className="btn-small" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
              {result.status === "done" ? <ResultCount>{plural(offers.length, "car")}</ResultCount> : null}
            </div>
            <ChipGroup label="Category" options={categoryOptions} selected={categories} onToggle={(v) => setCategories(toggle(categories, v))} />
          </div>

          {result.status === "loading" ? <ResultsSkeleton cards /> : null}
          {result.status === "error" ? <ResultsError error={result.error} what="cars" retry={result.retry} /> : null}

          {result.status === "done" && offers.length === 0 ? (
            all.length ? (
              <ResultsEmpty
                title="No cars match"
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
                title="No cars available"
                actions={
                  <Button variant="quiet" onClick={() => setEditing(true)}>
                    Change search
                  </Button>
                }
              >
                Nothing is free in {query.city} for those dates. Try other dates or a nearby city.
              </ResultsEmpty>
            )
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="stays">
              {offers.map((c, i) => (
                <Card key={c.id} car={c} index={i} onSelect={() => select(c)} />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
