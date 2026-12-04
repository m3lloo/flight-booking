import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { TourOffer, TourQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { ChipGroup } from "../components/results/ChipGroup";
import { hoursLabel, tally, toggle } from "../components/results/filters";
import { ResultsHead } from "../components/results/ResultsHead";
import { ResultCount, ResultsEmpty, ResultsError, ResultsSkeleton } from "../components/results/States";
import { SaveSearch } from "../components/SaveSearch";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { useMoney } from "../context/Prefs";
import { CountUp } from "../lib/anim";
import { day, plural } from "../lib/format";
import { checkoutPath, saveSelection } from "../lib/selection";
import { useSearch } from "../lib/useSearch";

type Sort = "price" | "duration" | "name";
type Length = "any" | "short" | "half" | "full";

const SORT_OPTIONS: Option[] = [
  { value: "price", label: "Lowest price" },
  { value: "duration", label: "Shortest first" },
  { value: "name", label: "Name" },
];
const LENGTH_OPTIONS: Option[] = [
  { value: "any", label: "Any length" },
  { value: "short", label: "Up to 3 hours" },
  { value: "half", label: "Half day" },
  { value: "full", label: "Full day" },
];
const inLength = (h: number, l: Length) => l === "any" || (l === "short" && h <= 3) || (l === "half" && h > 3 && h <= 6) || (l === "full" && h > 6);

function readQuery(p: URLSearchParams): TourQuery | null {
  const city = p.get("city")?.trim() ?? "";
  const date = p.get("date") ?? "";
  if (!city || !date) return null;
  return { city, date, participants: Math.min(20, Math.max(1, Number(p.get("participants")) || 1)) };
}

const stains = ["--stain-1", "--stain-2", "--stain-3", "--stain-4"];

function Card({ tour, index, onSelect }: { tour: TourOffer; index: number; onSelect: () => void }) {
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
      <p className="rs-kicker">
        {tour.category}, {hoursLabel(tour.durationHours)}
      </p>
      <h2 className="stay-name">{tour.name}</h2>
      {tour.languages.length ? <p className="muted">In {tour.languages.join(", ")}</p> : null}
      {tour.description ? <p className="stay-desc">{tour.description}</p> : null}
      {tour.highlights.length ? (
        <ul className="chips">
          {tour.highlights.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      ) : null}
      {tour.meetingPoint ? <p className="muted">Meet at {tour.meetingPoint}</p> : null}
      {tour.spotsLeft <= 4 ? <p className="flight-low">Only {plural(tour.spotsLeft, "spot")} left</p> : null}
      <div className="stay-foot">
        <p>
          <span className="stay-price num">
            <CountUp value={tour.pricePerPerson} currency={tour.currency} />
          </span>
          <span className="muted"> a person</span>
        </p>
        <p className="muted num">
          {money(tour.total)} for {plural(tour.participants, "person", "people")}
        </p>
        <Button onClick={onSelect} variant="quiet" aria-label={`Select ${tour.name}`}>
          Select
        </Button>
      </div>
    </motion.li>
  );
}

export default function TourResults() {
  const [params] = useSearchParams();
  return <TourResultsBody key={params.toString()} params={params} />;
}

function TourResultsBody({ params }: { params: URLSearchParams }) {
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>("price");
  const [categories, setCategories] = useState<ReadonlySet<string>>(new Set());
  const [length, setLength] = useState<Length>("any");
  const [language, setLanguage] = useState("any");
  const [editing, setEditing] = useState(false);

  useTitle(query ? `Things to do in ${query.city}` : "Things to do");
  const result = useSearch(query ? params.toString() : null, (signal) => api.searchTours(query!, signal));
  const all = useMemo(() => (result.status === "done" ? result.data.offers : []), [result]);

  const categoryOptions = useMemo(() => tally(all.map((t) => t.category)).map((c) => ({ value: c, label: c })), [all]);
  const languages = useMemo(() => tally(all.flatMap((t) => t.languages)), [all]);
  const languageOptions: Option[] = [{ value: "any", label: "Any language" }, ...languages.map((l) => ({ value: l, label: l }))];

  const offers = useMemo(() => {
    const list = all.filter(
      (t) => (categories.size === 0 || categories.has(t.category)) && inLength(t.durationHours, length) && (language === "any" || t.languages.includes(language)),
    );
    const by: Record<Sort, (a: TourOffer, b: TourOffer) => number> = {
      price: (a, b) => a.pricePerPerson - b.pricePerPerson,
      duration: (a, b) => a.durationHours - b.durationHours || a.pricePerPerson - b.pricePerPerson,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [all, categories, length, language, sort]);

  const filtered = categories.size > 0 || length !== "any" || language !== "any";
  function clearFilters() {
    setCategories(new Set());
    setLength("any");
    setLanguage("any");
  }

  function select(offer: TourOffer) {
    if (result.status !== "done" || !query) return;
    saveSelection({ kind: "tour", offer, searchId: result.data.searchId, query });
    navigate(checkoutPath.tour);
  }

  return (
    <div className="container page">
      <ResultsHead
        title={query ? `Things to do in ${query.city}` : "Find things to do"}
        summary={query ? <>{day(query.date, true)}, {plural(query.participants, "person", "people")}</> : null}
        editing={editing}
        onToggleEdit={() => setEditing((e) => !e)}
        actions={query ? <SaveSearch kind="tour" label={`Things to do in ${query.city}`} params={{ city: query.city, date: query.date, participants: String(query.participants) }} /> : null}
      />

      {editing || !query ? <SearchPanel mode="tours" lockMode tour={query ?? undefined} className="results-search" /> : null}

      {query ? (
        <>
          {result.status === "done" && result.data.notice ? <Notice>{result.data.notice}</Notice> : null}

          <div className="rs-filterpanel" role="group" aria-label="Filter and sort">
            <div className="filters rs-filters">
              <div className="filter">
                <label htmlFor="sort-by">Sort by</label>
                <Select id="sort-by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORT_OPTIONS} />
              </div>
              <div className="filter">
                <label htmlFor="length">Duration</label>
                <Select id="length" value={length} onChange={(v) => setLength(v as Length)} options={LENGTH_OPTIONS} />
              </div>
              {languages.length > 1 ? (
                <div className="filter">
                  <label htmlFor="language">Language</label>
                  <Select id="language" value={language} onChange={setLanguage} options={languageOptions} />
                </div>
              ) : null}
              {filtered ? (
                <Button variant="quiet" className="btn-small" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
              {result.status === "done" ? <ResultCount>{plural(offers.length, "tour")}</ResultCount> : null}
            </div>
            <ChipGroup label="Category" options={categoryOptions} selected={categories} onToggle={(v) => setCategories(toggle(categories, v))} />
          </div>

          {result.status === "loading" ? <ResultsSkeleton cards /> : null}
          {result.status === "error" ? <ResultsError error={result.error} what="tours" retry={result.retry} /> : null}

          {result.status === "done" && offers.length === 0 ? (
            all.length ? (
              <ResultsEmpty
                title="No tours match"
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
                title="Nothing to book that day"
                actions={
                  <Button variant="quiet" onClick={() => setEditing(true)}>
                    Change search
                  </Button>
                }
              >
                No tours in {query.city} have room for {plural(query.participants, "person", "people")} on that date. Try another day or a smaller group.
              </ResultsEmpty>
            )
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="stays">
              {offers.map((t, i) => (
                <Card key={t.id} tour={t} index={i} onSelect={() => select(t)} />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
