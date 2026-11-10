import type { FlightOffer, FlightQuery, HotelOffer, HotelQuery } from "../api/types";

export type Selection =
  | { kind: "flight"; offer: FlightOffer; searchId: string; query: FlightQuery }
  | { kind: "hotel"; offer: HotelOffer; searchId: string; query: HotelQuery };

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
