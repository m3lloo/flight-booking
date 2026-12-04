import { Car, MapTrifold } from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import type { Booking } from "../../api/types";
import { seededCity } from "./helpers";

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function plan(b: Booking): { city: string; from: string; to: string } | null {
  const date = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
  if (b.type === "flight") {
    const last = b.returnItem ?? b.item;
    const city = b.item?.destinationCity;
    const from = date(b.item?.arrivalTime);
    return city && from ? { city, from, to: b.returnItem ? date(last?.departureTime) || from : from } : null;
  }
  if (b.type === "bundle") {
    const city = b.hotel?.city;
    return city && b.checkIn && b.checkOut ? { city, from: b.checkIn, to: b.checkOut } : null;
  }
  if (b.type === "hotel") {
    const city = b.item?.city;
    return city && b.checkIn && b.checkOut ? { city, from: b.checkIn, to: b.checkOut } : null;
  }
  return null;
}

export function AddToTrip({ b }: { b: Booking }) {
  const p = plan(b);
  const seeded = p ? seededCity(p.city) : null;
  if (!p || !seeded || b.status !== "confirmed") return null;
  const dropoff = p.to > p.from ? p.to : nextDay(p.from);
  const cars = new URLSearchParams({ city: seeded, pickupDate: p.from, dropoffDate: dropoff });
  const tours = new URLSearchParams({ city: seeded, date: p.from, participants: String(Math.max(1, b.passengers)) });
  return (
    <section className="stock ac-section" aria-labelledby="ac-add">
      <h2 id="ac-add" className="account-h">
        Add to your trip
      </h2>
      <p className="muted">Plans for {seeded}, with your dates filled in.</p>
      <ul className="ac-suggest">
        <li>
          <Link to={`/cars?${cars}`} className="ac-suggest-link">
            <Car size={22} aria-hidden="true" />
            <span>
              <strong>Hire a car</strong>
              <span className="muted">Collect it in {seeded}</span>
            </span>
          </Link>
        </li>
        <li>
          <Link to={`/tours?${tours}`} className="ac-suggest-link">
            <MapTrifold size={22} aria-hidden="true" />
            <span>
              <strong>Book a tour</strong>
              <span className="muted">Things to do in {seeded}</span>
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
