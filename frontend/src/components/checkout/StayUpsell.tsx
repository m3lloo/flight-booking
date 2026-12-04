import { CaretDown } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { api } from "../../api/client";
import type { ExtraChoice, HotelOffer } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { day, plural } from "../../lib/format";
import { useSearch } from "../../lib/useSearch";
import { RatingStars } from "../RatingStars";
import { Button } from "../ui";
import { ExtrasPicker } from "./ExtrasPicker";
import type { Catalogue } from "./extras";
import { RoomPicker, roomsMax, roomsNeeded, defaultRooms, type RoomChoice } from "./RoomPicker";
import { Stepper } from "./Stepper";

export interface StayPick {
  offer: HotelOffer;
  searchId: string;
  choice: RoomChoice;
}

interface Props {
  city: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  /** Per cent saved on the flight and stay together. */
  discountPct: number;
  /** One-way trips choose their own length of stay; round trips follow the return flight. */
  nights: number;
  onNights?: (n: number) => void;
  pick: StayPick | null;
  onPick: (next: StayPick | null) => void;
  catalogue: Catalogue;
  extras: ExtraChoice[];
  onExtras: (next: ExtraChoice[]) => void;
  /** Error text for the rooms stepper from the server. */
  roomsError?: string;
}

/** An optional, collapsed offer to add a stay to the flight. Choosing one turns the cart into a bundle. */
export function StayUpsell({ city, checkIn, checkOut, guests, discountPct, nights, onNights, pick, onPick, catalogue, extras, onExtras, roomsError }: Props) {
  const uid = useId();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const searchRooms = Math.min(roomsMax(guests), roomsNeeded(guests, 2));
  const key = open || pick ? `${city}|${checkIn}|${checkOut}|${guests}|${searchRooms}` : null;
  const result = useSearch(key, (signal) => api.searchHotels({ city, checkIn, checkOut, guests, rooms: searchRooms }, signal));
  const offers = result.status === "done" ? result.data.offers.slice(0, 4) : [];
  const expanded = open || !!pick;

  return (
    <section className="stock ck-section ck-upsell" aria-label="Add a stay">
      <button type="button" className="ck-upsell-head" aria-expanded={expanded} aria-controls={`${uid}-panel`} onClick={() => setOpen((o) => !o)} disabled={!!pick}>
        <span>
          <span className="ck-h">{pick ? `Stay added: ${pick.offer.name}` : `Add a stay in ${city}, save ${discountPct}%`}</span>
          <span className="muted ck-upsell-sub">
            {day(checkIn)} to {day(checkOut)}, {plural(guests, "guest")}
          </span>
        </span>
        {pick ? null : <CaretDown size={18} weight="bold" aria-hidden="true" className={`ck-caret ${expanded ? "is-open" : ""}`} />}
      </button>

      {expanded ? (
        <div id={`${uid}-panel`} className="ck-upsell-panel">
          {onNights ? (
            <div className="field ck-nights">
              <span className="ck-label">Nights</span>
              <Stepper label="Nights" value={nights} min={1} max={14} onChange={onNights} />
            </div>
          ) : null}

          {result.status === "loading" ? (
            <div className="ck-skeleton" role="status" aria-label="Finding stays">
              <span className="sk sk-l" />
              <span className="sk sk-l" />
              <span className="sk sk-m" />
            </div>
          ) : null}
          {result.status === "error" ? (
            <p className="notice notice-error" role="alert">
              {result.error.message}{" "}
              <button type="button" className="ck-link" onClick={result.retry}>
                Try again
              </button>
            </p>
          ) : null}
          {result.status === "done" && !offers.length ? <p className="muted">No stays found in {city} for these dates. Your flight booking is not affected.</p> : null}

          {offers.length ? (
            <ul className="ck-stays">
              {offers.map((o) => {
                const picked = pick?.offer.id === o.id;
                return (
                  <li key={o.id} className={`ck-stay ${picked ? "is-on" : ""}`}>
                    <div className="ck-stay-text">
                      <span className="ck-stay-name">{o.name}</span>
                      <span className="muted">
                        {o.stars} star{o.stars === 1 ? "" : "s"}
                      </span>
                      {o.rating !== null ? (
                        <span className="ck-stay-rating">
                          <RatingStars value={o.rating} /> <span className="muted">{o.rating.toFixed(1)} ({o.reviewCount})</span>
                        </span>
                      ) : null}
                    </div>
                    <span className="num ck-stay-price">{money(o.pricePerNight)} a night</span>
                    <Button
                      type="button"
                      variant="quiet"
                      className="btn-small"
                      aria-pressed={picked}
                      disabled={picked}
                      onClick={() => result.status === "done" && onPick({ offer: o, searchId: result.data.searchId, choice: defaultRooms(o.roomTypes, guests) })}
                    >
                      {picked ? "Added" : "Add this stay"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {pick ? (
            <div className="ck-stay-detail">
              {pick.offer.roomTypes.length ? (
                <RoomPicker roomTypes={pick.offer.roomTypes} guests={guests} value={pick.choice} onChange={(choice) => onPick({ ...pick, choice })} error={roomsError} />
              ) : null}
              <ExtrasPicker
                bare
                addons={catalogue.addons}
                status={catalogue.status}
                onRetry={catalogue.retry}
                categories={["hotel"]}
                components={["hotel"]}
                extras={extras}
                onChange={onExtras}
              />
              <Button type="button" variant="quiet" className="btn-small" onClick={() => onPick(null)}>
                Remove the stay
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
