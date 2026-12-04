import { ArrowsLeftRight } from "@phosphor-icons/react";
import { animate } from "animejs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Cabin, CarQuery, FlightQuery, HotelQuery, TourQuery } from "../api/types";
import { cities, destinations, origins } from "../lib/airports";
import { useShake } from "../lib/anim";
import { cabinLabel, todayISO } from "../lib/format";
import { Combobox, DatePicker, Select, type Option } from "./controls";
import { Button, Field } from "./ui";

export type Mode = "flights" | "hotels" | "cars" | "tours";

const MODES: Array<{ mode: Mode; label: string }> = [
  { mode: "flights", label: "Flights" },
  { mode: "hotels", label: "Stays" },
  { mode: "cars", label: "Cars" },
  { mode: "tours", label: "Things to do" },
];

const nextDay = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

interface Props {
  mode?: Mode;
  flight?: Partial<FlightQuery>;
  hotel?: Partial<Omit<HotelQuery, "nights">>;
  car?: Partial<Omit<CarQuery, "days">>;
  tour?: Partial<TourQuery>;
  /** Hide the tabs and lock to one mode (used on the results pages). */
  lockMode?: boolean;
  className?: string;
}

const counts = (n: number, w: string): Option[] => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: `${i + 1} ${w}${i ? "s" : ""}` }));
const motionProps = (reduce: boolean | null) => ({
  initial: reduce ? (false as const) : { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: reduce ? { opacity: 0 } : { opacity: 0, y: -6 },
  transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
});

export function SearchPanel({ mode: initial = "flights", flight, hotel, car, tour, lockMode = false, className = "" }: Props) {
  const [mode, setMode] = useState<Mode>(initial);
  const uid = useId();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rejected, setRejected] = useState(0);
  const formRef = useShake(rejected);
  const today = todayISO();

  const [roundTrip, setRoundTrip] = useState(Boolean(flight?.returnDate));
  const [f, setF] = useState({
    origin: flight?.origin ?? "MNL",
    destination: flight?.destination ?? "",
    date: flight?.date ?? "",
    returnDate: flight?.returnDate ?? "",
    passengers: flight?.passengers ?? 1,
    cabin: (flight?.cabin ?? "ECONOMY") as Cabin,
  });
  const [h, setH] = useState({
    city: hotel?.city ?? "",
    checkIn: hotel?.checkIn ?? "",
    checkOut: hotel?.checkOut ?? "",
    guests: hotel?.guests ?? 1,
    rooms: hotel?.rooms ?? 1,
  });
  const [c, setC] = useState({ city: car?.city ?? "", pickupDate: car?.pickupDate ?? "", dropoffDate: car?.dropoffDate ?? "" });
  const [t, setT] = useState({ city: tour?.city ?? "", date: tour?.date ?? "", participants: tour?.participants ?? 1 });

  function reject(next: Record<string, string>): boolean {
    setErrors(next);
    if (Object.keys(next).length === 0) return false;
    setRejected((n) => n + 1);
    return true;
  }

  function submitFlights(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!f.destination) next.destination = "Choose where you are going";
    else if (f.destination === f.origin) next.destination = "Pick a different airport";
    if (!f.date) next.date = "Choose a departure date";
    else if (f.date < today) next.date = "That date has passed";
    if (roundTrip) {
      if (!f.returnDate) next.returnDate = "Choose a return date";
      else if (f.date && f.returnDate < f.date) next.returnDate = "Return must be on or after departure";
    }
    if (reject(next)) return;
    const q: Record<string, string> = {
      origin: f.origin,
      destination: f.destination,
      date: f.date,
      passengers: String(f.passengers),
      cabin: f.cabin,
    };
    if (roundTrip) q.returnDate = f.returnDate;
    navigate(`/flights?${new URLSearchParams(q)}`);
  }

  function submitHotels(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!h.city.trim()) next.city = "Enter a city";
    if (!h.checkIn) next.checkIn = "Choose a check-in date";
    else if (h.checkIn < today) next.checkIn = "That date has passed";
    if (!h.checkOut) next.checkOut = "Choose a check-out date";
    else if (h.checkIn && h.checkOut <= h.checkIn) next.checkOut = "Check-out must be after check-in";
    if (reject(next)) return;
    navigate(`/hotels?${new URLSearchParams({ city: h.city.trim(), checkIn: h.checkIn, checkOut: h.checkOut, guests: String(h.guests), rooms: String(h.rooms) })}`);
  }

  function submitCars(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!c.city.trim()) next.city = "Enter a city";
    if (!c.pickupDate) next.pickupDate = "Choose a pick-up date";
    else if (c.pickupDate < today) next.pickupDate = "That date has passed";
    if (!c.dropoffDate) next.dropoffDate = "Choose a drop-off date";
    else if (c.pickupDate && c.dropoffDate < c.pickupDate) next.dropoffDate = "Drop-off cannot be before pick-up";
    if (reject(next)) return;
    navigate(`/cars?${new URLSearchParams({ city: c.city.trim(), pickupDate: c.pickupDate, dropoffDate: c.dropoffDate })}`);
  }

  function submitTours(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!t.city.trim()) next.city = "Enter a city";
    if (!t.date) next.date = "Choose a date";
    else if (t.date < today) next.date = "That date has passed";
    if (reject(next)) return;
    navigate(`/tours?${new URLSearchParams({ city: t.city.trim(), date: t.date, participants: String(t.participants) })}`);
  }

  function switchMode(next: Mode) {
    setErrors({});
    setMode(next);
  }

  // Arrow keys, Home and End move between tabs, as a tablist should.
  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = MODES.findIndex((m) => m.mode === mode);
    let n = i;
    if (e.key === "ArrowRight") n = (i + 1) % MODES.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + MODES.length) % MODES.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = MODES.length - 1;
    else return;
    e.preventDefault();
    switchMode(MODES[n].mode);
    document.getElementById(`${uid}-tab-${MODES[n].mode}`)?.focus();
  }

  const route = useRef<HTMLDivElement>(null);
  const swapIcon = useRef<SVGSVGElement>(null);
  const [swapTick, setSwapTick] = useState(0);

  function swap() {
    if (!f.destination) return;
    setF((s) => ({ ...s, origin: s.destination, destination: s.origin }));
    setSwapTick((n) => n + 1);
    if (!reduce && swapIcon.current) animate(swapIcon.current, { rotate: "+=180", duration: 520, ease: "outBack" });
  }

  // After a swap the two city names trade places: each slides in from the side it came from.
  useEffect(() => {
    if (!swapTick || reduce || !route.current) return;
    const [from, to] = Array.from(route.current.querySelectorAll<HTMLElement>(".cx-value"));
    if (from) animate(from, { translateX: [28, 0], opacity: [0, 1], duration: 460, ease: "outExpo" });
    if (to) animate(to, { translateX: [-28, 0], opacity: [0, 1], duration: 460, ease: "outExpo" });
  }, [swapTick, reduce]);

  const allAirports = [...origins, ...destinations];
  const toOption = (o: { code: string; city: string }): Option => ({ value: o.code, label: o.city, hint: o.code });
  const fromOptions = allAirports.filter((o) => o.code !== f.destination).map(toOption);
  const toOptions: Option[] = allAirports.filter((o) => o.code !== f.origin).map(toOption);
  const cabins: Option[] = Object.entries(cabinLabel).map(([value, label]) => ({ value, label }));
  const cityOptions: Option[] = cities.map((city) => ({ value: city, label: city }));

  return (
    <div className={`stock search rs-search ${className}`}>
      {lockMode ? null : (
        <div className="tabs rs-tabs" role="tablist" aria-label="What are you booking?" onKeyDown={onTabKey}>
          {MODES.map((m) => (
            <button
              key={m.mode}
              role="tab"
              type="button"
              id={`${uid}-tab-${m.mode}`}
              aria-selected={mode === m.mode}
              aria-controls={`${uid}-panel`}
              tabIndex={mode === m.mode ? 0 : -1}
              className="tab"
              onClick={() => switchMode(m.mode)}
            >
              {mode === m.mode ? <motion.span layoutId={`${uid}-pill`} className="tab-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
              <span className="tab-text">{m.label}</span>
            </button>
          ))}
        </div>
      )}

      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={lockMode ? undefined : `${uid}-tab-${mode}`}>
        <AnimatePresence mode="wait" initial={false}>
          {mode === "flights" ? (
            <motion.form ref={formRef} key="flights" onSubmit={submitFlights} noValidate className={`rs-grid rs-flights ${roundTrip ? "is-round" : ""}`} {...motionProps(reduce)}>
              <fieldset className="rs-trip">
                <legend className="visually-hidden">Trip type</legend>
                {([false, true] as const).map((round) => (
                  <label key={String(round)} className={roundTrip === round ? "is-on" : ""}>
                    <input
                      type="radio"
                      name={`${uid}-trip`}
                      checked={roundTrip === round}
                      onChange={() => {
                        setRoundTrip(round);
                        setErrors((s) => ({ ...s, returnDate: "" }));
                      }}
                    />
                    <span>{round ? "Round trip" : "One way"}</span>
                  </label>
                ))}
              </fieldset>
              <div className="route rs-route" ref={route}>
                <Field id={`${uid}-from`} label="From">
                  {(a) => <Select {...a} value={f.origin} onChange={(origin) => setF({ ...f, origin })} options={fromOptions} />}
                </Field>
                <button type="button" className="swap" onClick={swap} aria-label="Swap origin and destination" title={f.destination ? "Swap" : "Choose a destination first"} disabled={!f.destination}>
                  <ArrowsLeftRight ref={swapIcon} size={16} weight="bold" aria-hidden="true" />
                </button>
                <Field id={`${uid}-to`} label="To" error={errors.destination}>
                  {(a) => <Select {...a} value={f.destination} onChange={(destination) => setF({ ...f, destination })} options={toOptions} placeholder="Choose a city" />}
                </Field>
              </div>
              <Field id={`${uid}-date`} label="Depart" error={errors.date}>
                {(a) => (
                  <DatePicker
                    {...a}
                    min={today}
                    value={f.date}
                    onChange={(date) => setF((s) => ({ ...s, date, returnDate: s.returnDate && s.returnDate < date ? "" : s.returnDate }))}
                  />
                )}
              </Field>
              {roundTrip ? (
                <Field id={`${uid}-ret`} label="Return" error={errors.returnDate || undefined}>
                  {(a) => <DatePicker {...a} min={f.date || today} value={f.returnDate} onChange={(returnDate) => setF({ ...f, returnDate })} />}
                </Field>
              ) : null}
              <Field id={`${uid}-pax`} label="Travellers">
                {(a) => <Select {...a} value={String(f.passengers)} onChange={(v) => setF({ ...f, passengers: Number(v) })} options={counts(6, "traveller")} />}
              </Field>
              <Field id={`${uid}-cabin`} label="Cabin">
                {(a) => <Select {...a} value={f.cabin} onChange={(v) => setF({ ...f, cabin: v as Cabin })} options={cabins} />}
              </Field>
              <Button type="submit" className="search-go rs-go">
                Search flights
              </Button>
            </motion.form>
          ) : null}

          {mode === "hotels" ? (
            <motion.form ref={formRef} key="hotels" onSubmit={submitHotels} noValidate className="rs-grid rs-hotels" {...motionProps(reduce)}>
              <Field id={`${uid}-city`} label="Destination" error={errors.city}>
                {(a) => <Combobox {...a} placeholder="Singapore, Tokyo, Cebu" value={h.city} onChange={(city) => setH({ ...h, city })} suggestions={cityOptions} />}
              </Field>
              <Field id={`${uid}-in`} label="Check in" error={errors.checkIn}>
                {(a) => (
                  <DatePicker
                    {...a}
                    min={today}
                    value={h.checkIn}
                    onChange={(checkIn) => setH((s) => ({ ...s, checkIn, checkOut: s.checkOut && s.checkOut <= checkIn ? "" : s.checkOut }))}
                  />
                )}
              </Field>
              <Field id={`${uid}-out`} label="Check out" error={errors.checkOut}>
                {(a) => <DatePicker {...a} min={h.checkIn ? nextDay(h.checkIn) : today} value={h.checkOut} onChange={(checkOut) => setH({ ...h, checkOut })} />}
              </Field>
              <Field id={`${uid}-guests`} label="Guests">
                {(a) => <Select {...a} value={String(h.guests)} onChange={(v) => setH({ ...h, guests: Number(v) })} options={counts(9, "guest")} />}
              </Field>
              <Field id={`${uid}-rooms`} label="Rooms">
                {(a) => <Select {...a} value={String(h.rooms)} onChange={(v) => setH({ ...h, rooms: Number(v) })} options={counts(5, "room")} />}
              </Field>
              <Button type="submit" className="search-go rs-go">
                Search stays
              </Button>
            </motion.form>
          ) : null}

          {mode === "cars" ? (
            <motion.form ref={formRef} key="cars" onSubmit={submitCars} noValidate className="rs-grid rs-cars" {...motionProps(reduce)}>
              <Field id={`${uid}-ccity`} label="Pick-up city" error={errors.city}>
                {(a) => <Combobox {...a} placeholder="Manila, Cebu, Tokyo" value={c.city} onChange={(city) => setC({ ...c, city })} suggestions={cityOptions} />}
              </Field>
              <Field id={`${uid}-pick`} label="Pick-up date" error={errors.pickupDate}>
                {(a) => (
                  <DatePicker
                    {...a}
                    min={today}
                    value={c.pickupDate}
                    onChange={(pickupDate) => setC((s) => ({ ...s, pickupDate, dropoffDate: s.dropoffDate && s.dropoffDate < pickupDate ? "" : s.dropoffDate }))}
                  />
                )}
              </Field>
              <Field id={`${uid}-drop`} label="Drop-off date" error={errors.dropoffDate}>
                {(a) => <DatePicker {...a} min={c.pickupDate || today} value={c.dropoffDate} onChange={(dropoffDate) => setC({ ...c, dropoffDate })} />}
              </Field>
              <Button type="submit" className="search-go rs-go">
                Search cars
              </Button>
            </motion.form>
          ) : null}

          {mode === "tours" ? (
            <motion.form ref={formRef} key="tours" onSubmit={submitTours} noValidate className="rs-grid rs-tours" {...motionProps(reduce)}>
              <Field id={`${uid}-tcity`} label="Where" error={errors.city}>
                {(a) => <Combobox {...a} placeholder="Bangkok, Tokyo, Cebu" value={t.city} onChange={(city) => setT({ ...t, city })} suggestions={cityOptions} />}
              </Field>
              <Field id={`${uid}-tdate`} label="Date" error={errors.date}>
                {(a) => <DatePicker {...a} min={today} value={t.date} onChange={(date) => setT({ ...t, date })} />}
              </Field>
              <Field id={`${uid}-tpax`} label="Participants">
                {(a) => <Select {...a} value={String(t.participants)} onChange={(v) => setT({ ...t, participants: Number(v) })} options={counts(10, "participant")} />}
              </Field>
              <Button type="submit" className="search-go rs-go">
                Search things to do
              </Button>
            </motion.form>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
