import { Airplane, Bed, MagnifyingGlass, SignOut, X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { Booking } from "../api/types";
import { SearchPanel } from "../components/SearchPanel";
import { Button, LinkButton, Reveal, useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { CountUp } from "../lib/anim";
import { day, money, plural, time } from "../lib/format";
import { loadTrips, removeTrip } from "../lib/trips";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

type TripState = { reference: string; email: string; booking?: Booking; missing?: boolean };

function TripRow({ trip, index, onRemove }: { trip: TripState; index: number; onRemove: () => void }) {
  const reduce = useReducedMotion();
  const b = trip.booking;
  const flight = b?.type === "flight";
  const it = b?.item;
  const title = !b
    ? trip.reference
    : flight
      ? `${it?.originCity ?? it?.origin ?? "Flight"} to ${it?.destinationCity ?? it?.destination ?? ""}`.trim()
      : (it?.name ?? "Hotel stay");
  const when = !b
    ? ""
    : flight
      ? it?.departureTime
        ? `${day(it.departureTime, true)}, ${time(it.departureTime)}`
        : ""
      : b.checkIn && b.checkOut
        ? `${day(b.checkIn)} to ${day(b.checkOut)}`
        : "";
  const who = !b ? "" : flight ? plural(b.passengers, "traveller") : plural(b.passengers, "guest");

  return (
    <motion.li
      layout={!reduce}
      className="trip"
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: -24 }}
      transition={{ duration: 0.35, delay: Math.min(index, 6) * 0.05, ease: [0.16, 1, 0.3, 1] }}
    >
      <span className="trip-icon" aria-hidden="true">
        {flight ? <Airplane size={20} weight="regular" /> : <Bed size={20} weight="regular" />}
      </span>
      <div className="trip-main">
        <p className="trip-title">
          {b ? (
            <Link to={`/booking/${b.reference}`} state={{ booking: b }} className="trip-link">
              {title}
            </Link>
          ) : (
            title
          )}
        </p>
        <p className="muted">
          {trip.missing ? "We could not load this booking. It may have been removed." : [when, who].filter(Boolean).join(", ")}
        </p>
      </div>
      <div className="trip-side">
        {b ? (
          <p className="trip-price num">
            <CountUp value={b.totalPrice} />
          </p>
        ) : null}
        <p className="muted num">{trip.reference}</p>
      </div>
      <button type="button" className="trip-remove" onClick={onRemove} aria-label={`Remove booking ${trip.reference} from my trips`}>
        <X size={14} weight="bold" aria-hidden="true" />
      </button>
    </motion.li>
  );
}

export default function Account() {
  useTitle("My trips");
  const { user, ready, signOut } = useAuth();
  const navigate = useNavigate();
  const [trips, setTrips] = useState<TripState[] | null>(null);

  useEffect(() => {
    if (!user) return;
    const saved = loadTrips(user.id);
    if (!saved.length) {
      setTrips([]);
      return;
    }
    let live = true;
    Promise.all(
      saved.map((s) =>
        api
          .lookup(s.reference, s.email)
          .then((booking): TripState => ({ ...s, booking }))
          .catch((): TripState => ({ ...s, missing: true })),
      ),
    ).then((list) => live && setTrips(list));
    return () => {
      live = false;
    };
  }, [user]);

  if (!ready) return <div className="container page" aria-busy="true" />;
  if (!user) return <Navigate to="/login" replace />;

  const first = (user.name || user.email.split("@")[0]).split(" ")[0];
  const found = (trips ?? []).filter((t) => t.booking);
  const spent = found.reduce((n, t) => n + (t.booking?.totalPrice ?? 0), 0);

  return (
    <div className="container page account">
      <header className="account-head">
        <Reveal>
          <p className="muted">{greeting()}</p>
          <h1 className="account-title">{first}, where to next?</h1>
        </Reveal>
        <dl className="account-stats">
          <div>
            <dt>Trips kept</dt>
            <dd className="num">{trips ? found.length : "-"}</dd>
          </div>
          <div>
            <dt>Booked in total</dt>
            <dd className="num">{trips ? money(spent) : "-"}</dd>
          </div>
        </dl>
      </header>

      <Reveal delay={0.05}>
        <SearchPanel className="account-search" />
      </Reveal>

      <div className="account-grid">
        <section aria-labelledby="trips-h">
          <h2 id="trips-h" className="account-h">
            Your trips
          </h2>
          {trips === null ? (
            <div className="stock trips" aria-busy="true">
              {[0, 1].map((i) => (
                <div key={i} className="trip skeleton">
                  <span className="sk sk-m" />
                  <span className="sk sk-s" />
                </div>
              ))}
            </div>
          ) : trips.length === 0 ? (
            <div className="empty stock">
              <h3>No trips yet</h3>
              <p>Bookings you make while signed in appear here. Already have a reference? Look it up with your email.</p>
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
              <AnimatePresence initial={false}>
                {trips.map((t, i) => (
                  <TripRow
                    key={t.reference}
                    trip={t}
                    index={i}
                    onRemove={() => {
                      removeTrip(user.id, t.reference);
                      setTrips((list) => (list ?? []).filter((x) => x.reference !== t.reference));
                    }}
                  />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>

        <aside className="account-side" aria-label="Account">
          <div className="stock account-card">
            <h2 className="account-h">Your details</h2>
            <dl className="summary">
              <div>
                <dt>Name</dt>
                <dd>{user.name || "Not set"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
            </dl>
            <div className="account-links">
              <LinkButton to="/lookup" variant="quiet" className="btn-small">
                <MagnifyingGlass size={16} aria-hidden="true" /> Find a booking
              </LinkButton>
              <Button variant="quiet" className="btn-small" onClick={() => signOut().then(() => navigate("/"))}>
                <SignOut size={16} aria-hidden="true" /> Sign out
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
