import type { CarOffer, CarQuery, FlightOffer, FlightQuery, HotelOffer, HotelQuery, TourOffer, TourQuery } from "../api/types";

/**
 * What the traveller picked on a results page, handed to the checkout page through sessionStorage.
 * Each results page saves one of these and navigates to its checkout route; the checkout page reads it.
 */
export type Selection =
  | {
      kind: "flight";
      offer: FlightOffer;
      /** Set for a round trip once the return flight is chosen. */
      returnOffer?: FlightOffer | null;
      searchId: string;
      query: FlightQuery;
    }
  | { kind: "hotel"; offer: HotelOffer; searchId: string; query: HotelQuery }
  | { kind: "car"; offer: CarOffer; searchId: string; query: CarQuery }
  | { kind: "tour"; offer: TourOffer; searchId: string; query: TourQuery };

const KEY = "pasaje:selection";

export function saveSelection(s: Selection): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage can be unavailable; the booking page then asks to search again */
  }
}

export function loadSelection<K extends Selection["kind"]>(kind: K): Extract<Selection, { kind: K }> | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Selection) : null;
    return s && s.kind === kind ? (s as Extract<Selection, { kind: K }>) : null;
  } catch {
    return null;
  }
}

export function clearSelection(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Where each kind of selection is booked. */
export const checkoutPath: Record<Selection["kind"], string> = {
  flight: "/flights/book",
  hotel: "/hotels/book",
  car: "/cars/book",
  tour: "/tours/book",
};
