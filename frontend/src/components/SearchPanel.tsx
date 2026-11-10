import { ArrowsLeftRight } from "@phosphor-icons/react";
import { animate } from "animejs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Cabin, FlightQuery, HotelQuery } from "../api/types";
import { destinations, origins } from "../lib/airports";
import { useShake } from "../lib/anim";
import { cabinLabel, todayISO } from "../lib/format";
import { Combobox, DatePicker, Select, type Option } from "./controls";
import { Button, Field } from "./ui";

type Mode = "flights" | "hotels";

const nextDay = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

interface Props {
  mode?: Mode;
  flight?: Partial<FlightQuery>;
  hotel?: Partial<Omit<HotelQuery, "nights">>;
  /** Hide the tabs and lock to one mode (used on the results pages). */
  lockMode?: boolean;
  className?: string;
}

export function SearchPanel({ mode: initial = "flights", flight, hotel, lockMode = false, className = "" }: Props) {
  const [mode, setMode] = useState<Mode>(initial);
  const uid = useId();
  const navigate = useNavigate();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rejected, setRejected] = useState(0);
  const formRef = useShake(rejected);

  const [f, setF] = useState({
    origin: flight?.origin ?? "MNL",
    destination: flight?.destination ?? "",
    date: flight?.date ?? "",
    passengers: flight?.passengers ?? 1,
    cabin: (flight?.cabin ?? "ECONOMY") as Cabin,
  });
  const [h, setH] = useState({
    city: hotel?.city ?? "",
    checkIn: hotel?.checkIn ?? "",
    checkOut: hotel?.checkOut ?? "",
    guests: hotel?.guests ?? 1,
  });

  const today = todayISO();

  function submitFlights(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!f.destination) next.destination = "Choose where you are going";
    else if (f.destination === f.origin) next.destination = "Pick a different airport";
    if (!f.date) next.date = "Choose a departure date";
    else if (f.date < today) next.date = "That date has passed";
    setErrors(next);
    if (Object.keys(next).length) {
      setRejected((n) => n + 1);
      return;
    }
    navigate(`/flights?${new URLSearchParams({ ...f, passengers: String(f.passengers) })}`);
  }

  function submitHotels(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!h.city.trim()) next.city = "Enter a city";
    if (!h.checkIn) next.checkIn = "Choose a check-in date";
    else if (h.checkIn < today) next.checkIn = "That date has passed";
    if (!h.checkOut) next.checkOut = "Choose a check-out date";
    else if (h.checkIn && h.checkOut <= h.checkIn) next.checkOut = "Check-out must be after check-in";
    setErrors(next);
    if (Object.keys(next).length) {
      setRejected((n) => n + 1);
      return;
    }
    navigate(`/hotels?${new URLSearchParams({ ...h, city: h.city.trim(), guests: String(h.guests) })}`);
  }

  function switchMode(next: Mode) {
    setErrors({});
    setMode(next);
  }

  const reduce = useReducedMotion();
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
  const counts = (n: number, w: string): Option[] => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: `${i + 1} ${w}${i ? "s" : ""}` }));
  const cabins: Option[] = Object.entries(cabinLabel).map(([value, label]) => ({ value, label }));
  const cityOptions: Option[] = [...destinations, ...origins].map(toOption);

  return (
    <div className={`stock search ${className}`}>
      {lockMode ? null : (
        <div className="tabs" role="tablist" aria-label="What are you booking?">
          {(["flights", "hotels"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              id={`${uid}-tab-${m}`}
              aria-selected={mode === m}
              aria-controls={`${uid}-panel`}
              className="tab"
              onClick={() => switchMode(m)}
            >
              {mode === m ? <motion.span layoutId={`${uid}-pill`} className="tab-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
              <span className="tab-text">{m === "flights" ? "Flights" : "Stays"}</span>
            </button>
          ))}
        </div>
      )}

      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${mode}`}>
        <AnimatePresence mode="wait" initial={false}>
          {mode === "flights" ? (
            <motion.form
              ref={formRef}
              key="flights"
              onSubmit={submitFlights}
              noValidate
              className="search-grid search-flights"
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="route" ref={route}>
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
                {(a) => <DatePicker {...a} min={today} value={f.date} onChange={(date) => setF({ ...f, date })} />}
              </Field>
              <Field id={`${uid}-pax`} label="Travellers">
                {(a) => <Select {...a} value={String(f.passengers)} onChange={(v) => setF({ ...f, passengers: Number(v) })} options={counts(6, "traveller")} />}
              </Field>
              <Field id={`${uid}-cabin`} label="Cabin">
                {(a) => <Select {...a} value={f.cabin} onChange={(v) => setF({ ...f, cabin: v as Cabin })} options={cabins} />}
              </Field>
              <Button type="submit" className="search-go">
                Search flights
              </Button>
            </motion.form>
          ) : (
            <motion.form
              ref={formRef}
              key="hotels"
              onSubmit={submitHotels}
              noValidate
              className="search-grid search-hotels"
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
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
                {(a) => <Select {...a} value={String(h.guests)} onChange={(v) => setH({ ...h, guests: Number(v) })} options={counts(6, "guest")} />}
              </Field>
              <Button type="submit" className="search-go">
                Search stays
              </Button>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
