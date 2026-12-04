import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { HotelOffer, HotelQuery } from "../api/types";
import { Select, type Option } from "../components/controls";
import { RatingStars } from "../components/RatingStars";
import { ChipGroup } from "../components/results/ChipGroup";
import { priceCaps, tally, toggle } from "../components/results/filters";
import { Pager } from "../components/results/Pager";
import { ResultsHead } from "../components/results/ResultsHead";
import { ResultCount, ResultsEmpty, ResultsError, ResultsSkeleton } from "../components/results/States";
import { ReviewsDialog } from "../components/ReviewsDialog";
import { SaveSearch } from "../components/SaveSearch";
import { SearchPanel } from "../components/SearchPanel";
import { Button, Notice, useTitle } from "../components/ui";
import { useMoney } from "../context/Prefs";
import { CountUp } from "../lib/anim";
import { day, nightsBetween, plural } from "../lib/format";
import { checkoutPath, saveSelection } from "../lib/selection";
import { useSearch } from "../lib/useSearch";

type Sort = "price" | "rating" | "reviews" | "stars";
type Query = Omit<HotelQuery, "nights">;

const PER_PAGE = 9;

const SORT_OPTIONS: Option[] = [
  { value: "price", label: "Lowest price" },
  { value: "rating", label: "Highest rating" },
  { value: "reviews", label: "Most reviewed" },
  { value: "stars", label: "Star rating" },
];
const RATING_OPTIONS: Option[] = [
  { value: "0", label: "Any rating" },
  { value: "3", label: "3.0 and up" },
  { value: "3.5", label: "3.5 and up" },
  { value: "4", label: "4.0 and up" },
  { value: "4.5", label: "4.5 and up" },
];

function readQuery(p: URLSearchParams): Query | null {
  const city = p.get("city")?.trim() ?? "";
  const checkIn = p.get("checkIn") ?? "";
  const checkOut = p.get("checkOut") ?? "";
  if (!city || !checkIn || !checkOut) return null;
  return {
    city,
    checkIn,
    checkOut,
    guests: Math.min(9, Math.max(1, Number(p.get("guests")) || 1)),
    rooms: Math.min(5, Math.max(1, Number(p.get("rooms")) || 1)),
  };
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

interface CardProps {
  hotel: HotelOffer;
  nights: number;
  rooms: number;
  index: number;
  onSelect: () => void;
  onReviews: () => void;
}

function Card({ hotel, nights, rooms, index, onSelect, onReviews }: CardProps) {
  const reduce = useReducedMotion();
  const money = useMoney();
  const total = hotel.pricePerNight * nights * rooms;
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
      {hotel.rating !== null ? (
        <p className="rs-rating">
          <RatingStars value={hotel.rating} />
          <span className="num rs-rating-n">{hotel.rating.toFixed(1)}</span>
          <span className="muted">({plural(hotel.reviewCount, "review")})</span>
        </p>
      ) : null}
      {hotel.hotelId !== null ? (
        <button type="button" className="rs-link" onClick={onReviews} aria-label={`Read reviews of ${hotel.name}`}>
          Read reviews
        </button>
      ) : null}
      {hotel.description ? <p className="stay-desc">{hotel.description}</p> : null}
      {hotel.amenities.length ? (
        <ul className="chips">
          {hotel.amenities.slice(0, 4).map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
      {hotel.roomsAvailable !== null && hotel.roomsAvailable <= 3 ? <p className="flight-low">Only {hotel.roomsAvailable} {hotel.roomsAvailable === 1 ? "room" : "rooms"} left</p> : null}
      <div className="stay-foot">
        <p>
          <span className="stay-price num">
            <CountUp value={hotel.pricePerNight} currency={hotel.currency} />
          </span>
          <span className="muted"> a night</span>
        </p>
        <p className="muted num">
          {money(total)} for {plural(nights, "night")}
          {rooms > 1 ? `, ${plural(rooms, "room")}` : ""}
        </p>
        <p className="muted">Room types start at this rate.</p>
        <Button onClick={onSelect} variant="quiet" aria-label={`Select ${hotel.name}`}>
          Select
        </Button>
      </div>
    </motion.li>
  );
}

export default function HotelResults() {
  const [params] = useSearchParams();
  // A new search remounts the body: filters, page and editor start fresh.
  return <HotelResultsBody key={params.toString()} params={params} />;
}

function HotelResultsBody({ params }: { params: URLSearchParams }) {
  const query = useMemo(() => readQuery(params), [params]);
  const navigate = useNavigate();
  const money = useMoney();
  const [sort, setSort] = useState<Sort>("price");
  const [stars, setStars] = useState<ReadonlySet<string>>(new Set());
  const [amenities, setAmenities] = useState<ReadonlySet<string>>(new Set());
  const [cap, setCap] = useState("any");
  const [minRating, setMinRating] = useState("0");
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(1);
  const [reviewing, setReviewing] = useState<HotelOffer | null>(null);

  useTitle(query ? `Stays in ${query.city}` : "Stays");
  const result = useSearch(query ? params.toString() : null, (signal) => api.searchHotels(query!, signal));
  const all = useMemo(() => (result.status === "done" ? result.data.offers : []), [result]);

  const starOptions = useMemo(
    () => [...new Set(all.map((h) => h.stars))].sort((a, b) => b - a).map((s) => ({ value: String(s), label: `${s} star${s === 1 ? "" : "s"}` })),
    [all],
  );
  const amenityOptions = useMemo(() => tally(all.flatMap((h) => h.amenities)).slice(0, 10).map((a) => ({ value: a, label: a })), [all]);
  const caps = useMemo(() => priceCaps(all.map((h) => h.pricePerNight)), [all]);
  const capOptions: Option[] = [{ value: "any", label: "Any price" }, ...caps.map((c) => ({ value: String(c), label: `Under ${money(c)}` }))];
  const hasRatings = all.some((h) => h.rating !== null);

  const offers = useMemo(() => {
    const limit = cap === "any" ? Infinity : Number(cap);
    const min = Number(minRating);
    const list = all.filter(
      (h) =>
        (stars.size === 0 || stars.has(String(h.stars))) &&
        [...amenities].every((a) => h.amenities.includes(a)) &&
        h.pricePerNight <= limit &&
        (min === 0 || (h.rating !== null && h.rating >= min)),
    );
    const score = (h: HotelOffer) => h.rating ?? h.stars;
    const by: Record<Sort, (a: HotelOffer, b: HotelOffer) => number> = {
      price: (a, b) => a.pricePerNight - b.pricePerNight,
      rating: (a, b) => score(b) - score(a) || b.reviewCount - a.reviewCount,
      reviews: (a, b) => b.reviewCount - a.reviewCount || score(b) - score(a),
      stars: (a, b) => b.stars - a.stars || a.pricePerNight - b.pricePerNight,
    };
    return [...list].sort(by[sort]);
  }, [all, stars, amenities, cap, minRating, sort]);

  const pages = Math.max(1, Math.ceil(offers.length / PER_PAGE));
  const current = Math.min(page, pages);
  const shown = offers.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const filtered = stars.size > 0 || amenities.size > 0 || cap !== "any" || minRating !== "0";
  function clearFilters() {
    setStars(new Set());
    setAmenities(new Set());
    setCap("any");
    setMinRating("0");
    setPage(1);
  }
  // Any filter or sort change starts again from the first page.
  const refine = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  const nights = query ? nightsBetween(query.checkIn, query.checkOut) : 0;

  function select(hotel: HotelOffer) {
    if (result.status !== "done" || !query) return;
    saveSelection({ kind: "hotel", offer: hotel, searchId: result.data.searchId, query: { ...query, nights } });
    navigate(checkoutPath.hotel);
  }

  const saveParams: Record<string, string> = query
    ? { city: query.city, checkIn: query.checkIn, checkOut: query.checkOut, guests: String(query.guests), rooms: String(query.rooms) }
    : {};
  const cheapest = all.length ? Math.min(...all.map((h) => h.pricePerNight)) : null;

  return (
    <div className="container page">
      <ResultsHead
        title={query ? `Stays in ${query.city}` : "Find a stay"}
        summary={
          query ? (
            <>
              {day(query.checkIn)} to {day(query.checkOut)}, {plural(nights, "night")}, {plural(query.guests, "guest")}, {plural(query.rooms, "room")}
            </>
          ) : null
        }
        editing={editing}
        onToggleEdit={() => setEditing((e) => !e)}
        actions={query ? <SaveSearch kind="hotel" label={`Stays in ${query.city}`} params={saveParams} alert={{ unit: "night", cheapest }} /> : null}
      />

      {editing || !query ? <SearchPanel mode="hotels" lockMode hotel={query ?? undefined} className="results-search" /> : null}

      {query ? (
        <>
          {result.status === "done" && result.data.notice ? <Notice>{result.data.notice}</Notice> : null}

          <div className="rs-filterpanel" role="group" aria-label="Filter and sort">
            <div className="filters rs-filters">
              <div className="filter">
                <label htmlFor="sort-by">Sort by</label>
                <Select id="sort-by" value={sort} onChange={refine((v: string) => setSort(v as Sort))} options={SORT_OPTIONS} />
              </div>
              {caps.length ? (
                <div className="filter">
                  <label htmlFor="max-price">Price a night</label>
                  <Select id="max-price" value={cap} onChange={refine(setCap)} options={capOptions} />
                </div>
              ) : null}
              {hasRatings ? (
                <div className="filter">
                  <label htmlFor="min-rating">Guest rating</label>
                  <Select id="min-rating" value={minRating} onChange={refine(setMinRating)} options={RATING_OPTIONS} />
                </div>
              ) : null}
              {filtered ? (
                <Button variant="quiet" className="btn-small" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
              {result.status === "done" ? <ResultCount>{plural(offers.length, "stay")}</ResultCount> : null}
            </div>
            <ChipGroup label="Stars" options={starOptions} selected={stars} onToggle={(v) => refine(setStars)(toggle(stars, v))} />
            <ChipGroup label="Amenities" options={amenityOptions} selected={amenities} onToggle={(v) => refine(setAmenities)(toggle(amenities, v))} />
          </div>

          {result.status === "loading" ? <ResultsSkeleton cards /> : null}
          {result.status === "error" ? <ResultsError error={result.error} what="stays" retry={result.retry} /> : null}

          {result.status === "done" && offers.length === 0 ? (
            all.length ? (
              <ResultsEmpty
                title="No stays match"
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
                title="No stays found"
                actions={
                  <Button variant="quiet" onClick={() => setEditing(true)}>
                    Change search
                  </Button>
                }
              >
                Nothing matched {query.city}. Try a nearby city or different dates.
              </ResultsEmpty>
            )
          ) : null}

          {result.status === "done" && offers.length ? (
            <ul className="stays">
              {shown.map((h, i) => (
                <Card key={h.id} hotel={h} nights={nights} rooms={query.rooms} index={i} onSelect={() => select(h)} onReviews={() => setReviewing(h)} />
              ))}
            </ul>
          ) : null}

          {result.status === "done" ? <Pager page={current} pages={pages} perPage={PER_PAGE} total={offers.length} noun="stays" onPage={setPage} /> : null}
        </>
      ) : null}

      {reviewing ? <ReviewsDialog hotelId={reviewing.hotelId} name={reviewing.name} onClose={() => setReviewing(null)} /> : null}
    </div>
  );
}
