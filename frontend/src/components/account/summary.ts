import type { SearchKind } from "../../api/types";
import { day, plural } from "../../lib/format";

const PAGE: Record<SearchKind, string> = { flight: "/flights", hotel: "/hotels", car: "/cars", tour: "/tours" };

export const resultsPath = (kind: SearchKind, params: Record<string, string>) => `${PAGE[kind]}?${new URLSearchParams(params)}`;

const d = (v: string | undefined) => (v ? day(v) : "");
const n = (v: string | undefined, one: string) => (v && Number(v) > 0 ? plural(Number(v), one) : "");

/** One line describing a search, from the same query-string fields the results pages read. */
export function describeParams(kind: SearchKind, p: Record<string, string>): string {
  const parts =
    kind === "flight"
      ? [`${p.origin ?? ""} to ${p.destination ?? ""}`, p.returnDate ? `${d(p.date)} to ${d(p.returnDate)}` : d(p.date), n(p.passengers, "traveller"), p.cabin?.replace("_", " ").toLowerCase()]
      : kind === "hotel"
        ? [p.city, p.checkIn && p.checkOut ? `${d(p.checkIn)} to ${d(p.checkOut)}` : "", n(p.guests, "guest"), n(p.rooms, "room")]
        : kind === "car"
          ? [p.city, p.pickupDate && p.dropoffDate ? `${d(p.pickupDate)} to ${d(p.dropoffDate)}` : ""]
          : [p.city, d(p.date), n(p.participants, "participant")];
  return parts.filter(Boolean).join(", ");
}
