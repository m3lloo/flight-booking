import type { Booking, BookingKind } from "../../api/types";
import { day, time, todayISO } from "../../lib/format";

/** Cars and tours are only sold in these cities. */
export const SEEDED_CITIES = ["Manila", "Cebu", "Davao", "Singapore", "Hong Kong", "Tokyo", "Kuala Lumpur", "Bangkok"] as const;

export function seededCity(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  return SEEDED_CITIES.find((c) => c.toLowerCase() === n) ?? null;
}

export const KIND_LABEL: Record<BookingKind, string> = {
  flight: "Flight",
  hotel: "Stay",
  bundle: "Flight and stay",
  car: "Car hire",
  tour: "Tour",
};

export function bookingTitle(b: Booking): string {
  const it = b.item;
  switch (b.type) {
    case "flight": {
      const route = `${it?.originCity ?? it?.origin ?? "Flight"} to ${it?.destinationCity ?? it?.destination ?? ""}`.trim();
      return b.returnItem ? `${route}, round trip` : route;
    }
    case "bundle":
      return `${it?.originCity ?? it?.origin ?? "Flight"} to ${it?.destinationCity ?? it?.destination ?? ""} with a stay in ${b.hotel?.city ?? "town"}`.replace(/\s+/g, " ");
    case "hotel":
      return it?.name ?? "Hotel stay";
    case "car":
      return it?.name ? `${it.name}, car hire` : "Car hire";
    case "tour":
      return it?.name ?? "Tour";
  }
}

export function bookingWhen(b: Booking): string {
  const dep = b.item?.departureTime;
  if ((b.type === "flight" || b.type === "bundle") && dep) {
    const out = `${day(dep)}, ${time(dep)}`;
    const back = b.returnItem?.departureTime;
    return back ? `${out}, back ${day(back)}` : out;
  }
  if (b.type === "tour") return b.checkIn ? day(b.checkIn) : "";
  return b.checkIn && b.checkOut ? `${day(b.checkIn)} to ${day(b.checkOut)}` : "";
}

export const STATUS_LABEL: Record<Booking["status"], string> = {
  pending: "On hold",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  expired: "Expired",
};

const dateOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");

export function startDate(b: Booking): string {
  return b.type === "flight" || b.type === "bundle" ? dateOf(b.item?.departureTime) || dateOf(b.checkIn) : dateOf(b.checkIn);
}

export function endDate(b: Booking): string {
  const dates =
    b.type === "flight"
      ? [b.returnItem?.arrivalTime, b.item?.arrivalTime]
      : b.type === "bundle"
        ? [b.checkOut, b.returnItem?.arrivalTime, b.item?.arrivalTime]
        : [b.checkOut, b.checkIn];
  return dates.map(dateOf).filter(Boolean).sort().pop() ?? startDate(b);
}

export type TripBucket = "upcoming" | "past" | "cancelled";

export function tripBucket(b: Booking): TripBucket {
  if (b.status === "cancelled" || b.status === "expired") return "cancelled";
  const end = endDate(b);
  return end && end < todayISO() ? "past" : "upcoming";
}

/** The server stores UTC without a zone marker. */
export function parseUtc(iso: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

export function formatStamp(iso: string): string {
  const t = parseUtc(iso);
  return Number.isNaN(t) ? "" : new Date(t).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
}

/** Local wall-clock ISO (no zone) as "Mon 3 Nov, 9:00 am". */
export const wallStamp = (iso: string) => `${day(iso)}, ${time(iso)}`;

/** The server's wall clock (UTC+8) as "YYYY-MM-DDTHH:mm", comparable with check-in windows. */
export const localNowISO = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16);
