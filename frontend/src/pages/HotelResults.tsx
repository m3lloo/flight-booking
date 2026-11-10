import { motion, useReducedMotion } from "motion/react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { HotelOffer, HotelQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { day, money, nightsBetween, plural } from "../lib/format";
import { CountUp } from "../lib/anim";
import { saveSelection } from "../lib/selection";
import { useSearch } from "../lib/useSearch";

type Sort = "price" | "stars";

const PER_PAGE = 9;

const SORT_OPTIONS: Option[] = [
  { value: "price", label: "Lowest price" },
  { value: "stars", label: "Highest rating" },
];

function readQuery(p: URLSearchParams): Omit<HotelQuery, "nights"> | null {
  const city = p.get("city")?.trim() ?? "";
  const checkIn = p.get("checkIn") ?? "";
  const checkOut = p.get("checkOut") ?? "";
  if (!city || !checkIn || !checkOut) return null;
  return { city, checkIn, checkOut, guests: Math.min(9, Math.max(1, Number(p.get("guests")) || 1)) };
}

const stains = ["--stain-1", "--stain-2", "--stain-3", "--stain-4"];

function Stars({ n }: { n: number }) {
  return (
    <span className="stars" role="img" aria-label={`${n} star hotel`}>
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} width="13" height="13" viewBox="0 0 24 24" className={i < n ? "star on" : "star"} aria-hidden="true">
          <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
        </svg>
      ))}
    </span>
  );
}

function Card({ hotel, nights, index, onSelect }: { hotel: HotelOffer; nights: number; index: number; onSelect: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      className="stay stock"
      style={{ ["--tint" as string]: `var(${stains[index % stains.length]})` }}
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(index, 8) * 0.05, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="stay-strip" aria-hidden="true" />
      <Stars n={hotel.stars} />
      <h2 className="stay-name">{hotel.name}</h2>
      <p className="muted">{[hotel.city, hotel.country].filter(Boolean).join(", ")}</p>
      {hotel.description ? <p className="stay-desc">{hotel.description}</p> : null}
      {hotel.amenities.length ? (
        <ul className="chips">
          {hotel.amenities.slice(0, 4).map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
      <div className="stay-foot">
        <p>
          <span className="stay-price num">
            <CountUp value={hotel.pricePerNight} currency={hotel.currency} />
          </span>
          <span className="muted"> a night</span>
        </p>
        <p className="muted num">{money(hotel.pricePerNight * nights, hotel.currency)} for {plural(nights, "night")}</p>
        <Button onClick={onSelect} variant="quiet" aria-label={`Select ${hotel.name}`}>
          Select
        </Button>
      </div>
    </motion.li>
  );
}

export default function HotelResults() {
  const [params] = useSearchParams();
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>("price");
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(1);

  useTitle(query ? `Stays in ${query.city}` : "Stays");
  const result = useSearch(query ? params.toString() : null, (signal) => api.searchHotels(query!, signal));

  const offers = useMemo(() => {
    if (result.status !== "done") return [];
    return [...result.data.offers].sort((a, b) => (sort === "price" ? a.pricePerNight - b.pricePerNight : b.stars - a.stars));
  }, [result, sort]);

  const pages = Math.max(1, Math.ceil(offers.length / PER_PAGE));
  const shown = offers.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  // A new search or a new sort order starts again from the first page.
  useEffect(() => setPage(1), [params, sort]);

  const nights = query ? nightsBetween(query.checkIn, query.checkOut) : 0;

  function select(hotel: HotelOffer) {
    if (result.status !== "done" || !query) return;
    saveSelection({ kind: "hotel", offer: hotel, searchId: result.data.searchId, query: { ...query, nights } });
    navigate("/hotels/book");
  }

  return (
    <div className="container page">
      <header className="results-head">
        <div>
          <h1 className="results-title">{query ? `Stays in ${query.city}` : "Find a stay"}</h1>
          {query ? (
            <p className="muted">
              {day(query.checkIn)} to {day(query.checkOut)}, {plural(nights, "night")}, {plural(query.guests, "guest")}
            </p>
          ) : null}
        </div>
        <Button variant="quiet" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          {editing ? "Close" : "Change search"}
        </Button>
      </header>

      {editing || !query ? <SearchPanel mode="hotels" lockMode hotel={query ?? undefined} className="results-search" /> : null}

      {query ? (
        <>
          {result.status === "done" && result.data.notice ? <Notice>{result.data.notice}</Notice> : null}

          <div className="filters" role="group" aria-label="Sort">
            <div className="filter">
              <label htmlFor="sort-by">Sort by</label>
              <Select id="sort-by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORT_OPTIONS} />
            </div>
            {result.status === "done" ? (
              <p className="muted filter-count" aria-live="polite">
                {plural(offers.length, "stay")}
              </p>
            ) : null}
          </div>

          {result.status === "loading" ? (
            <ul className="stays" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="stay stock skeleton">
                  <span className="sk sk-m" />
                  <span className="sk sk-l" />
                  <span className="sk sk-s" />
                </li>
              ))}
            </ul>
          ) : null}

          {result.status === "error" ? (
            <div className="empty stock">
              <h2>{result.error.status === 429 ? "Slow down a moment" : "We could not load stays"}</h2>
              <p>{result.error.message}</p>
              {result.error.status === 400 ? null : <Button onClick={result.retry}>Try again</Button>}
            </div>
          ) : null}

          {result.status === "done" && offers.length === 0 ? (
            <div className="empty stock">
              <h2>No stays found</h2>
              <p>Nothing matched {query.city}. Try a nearby city or different dates.</p>
              <Button variant="quiet" onClick={() => setEditing(true)}>
                Change search
              </Button>
            </div>
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="stays">
              {shown.map((h, i) => (
                <Card key={h.id} hotel={h} nights={nights} index={i} onSelect={() => select(h)} />
              ))}
            </ul>
          ) : null}

          {result.status === "done" && pages > 1 ? (
            <nav className="pager" aria-label="Pages of stays">
              <p className="muted num" aria-live="polite">
                Showing {(page - 1) * PER_PAGE + 1} to {Math.min(page * PER_PAGE, offers.length)} of {offers.length} stays
              </p>
              <div className="pager-controls">
                <button type="button" className="pager-btn" onClick={() => setPage((p) => p - 1)} disabled={page === 1} aria-label="Previous page">
                  <CaretLeft size={16} weight="bold" aria-hidden="true" />
                </button>
                {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="pager-btn num"
                    aria-current={n === page ? "page" : undefined}
                    aria-label={`Page ${n}`}
                    onClick={() => setPage(n)}
                  >
                    {n}
                  </button>
                ))}
                <button type="button" className="pager-btn" onClick={() => setPage((p) => p + 1)} disabled={page === pages} aria-label="Next page">
                  <CaretRight size={16} weight="bold" aria-hidden="true" />
                </button>
              </div>
            </nav>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
