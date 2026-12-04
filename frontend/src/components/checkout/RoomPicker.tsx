import { useId } from "react";
import type { RoomType, RoomTypeKey } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { plural } from "../../lib/format";
import { Stepper } from "./Stepper";

export interface RoomChoice {
  roomType: RoomTypeKey;
  rooms: number;
}

/** Fewest rooms that sleep the group. */
export const roomsNeeded = (guests: number, capacity: number) => Math.max(1, Math.ceil(guests / Math.max(1, capacity)));

/** The most rooms the server accepts: five, and never more rooms than guests. */
export const roomsMax = (guests: number) => Math.max(1, Math.min(5, guests));

/** Starting choice: the standard room, with enough rooms for everyone. */
export function defaultRooms(types: RoomType[], guests: number): RoomChoice {
  const std = types.find((t) => t.key === "standard") ?? types[0];
  return { roomType: std?.key ?? "standard", rooms: Math.min(roomsMax(guests), roomsNeeded(guests, std?.capacity ?? 2)) };
}

/** The rooms to send: the stepper's value kept inside what the group needs and the server allows. */
export function effectiveRooms(types: RoomType[], value: RoomChoice, guests: number): number {
  const t = types.find((x) => x.key === value.roomType) ?? types[0];
  return Math.min(roomsMax(guests), Math.max(roomsNeeded(guests, t?.capacity ?? 2), value.rooms));
}

interface Props {
  roomTypes: RoomType[];
  guests: number;
  value: RoomChoice;
  onChange: (next: RoomChoice) => void;
  error?: string;
}

/** Room type cards and a rooms stepper that cannot go below what the group needs. */
export function RoomPicker({ roomTypes, guests, value, onChange, error }: Props) {
  const uid = useId();
  const money = useMoney();
  const current = roomTypes.find((t) => t.key === value.roomType) ?? roomTypes[0];
  if (!current) return null;
  const min = roomsNeeded(guests, current.capacity);
  const max = roomsMax(guests);

  const choose = (t: RoomType) => onChange({ roomType: t.key, rooms: Math.min(max, Math.max(value.rooms, roomsNeeded(guests, t.capacity))) });

  return (
    <div className="ck-rooms">
      <fieldset className="ck-choice">
        <legend>Room type</legend>
        {roomTypes.map((t) => (
          <label key={t.key} className={`ck-card-opt ${t.key === current.key ? "is-on" : ""}`}>
            <input type="radio" name={`${uid}-room`} checked={t.key === current.key} onChange={() => choose(t)} />
            <span className="ck-opt-text">
              {t.name}
              <span className="muted">
                {t.blurb} Sleeps {t.capacity}.
              </span>
            </span>
            <span className="num ck-opt-price">{money(t.pricePerNight)} a night</span>
          </label>
        ))}
      </fieldset>
      <div className={`field ${error ? "has-error" : ""}`}>
        <span className="ck-label" id={`${uid}-rooms`}>
          Rooms
        </span>
        <Stepper label="Rooms" value={Math.min(max, Math.max(min, value.rooms))} min={min} max={max} onChange={(rooms) => onChange({ ...value, rooms })} />
        <span className={`field-note ${error ? "ck-error-note" : ""}`} id={`${uid}-rooms-note`} data-invalid={error ? "true" : undefined} tabIndex={error ? -1 : undefined}>
          {error ?? `A ${current.name.toLowerCase()} sleeps ${current.capacity}, so ${plural(guests, "guest")} need${guests === 1 ? "s" : ""} at least ${plural(min, "room")}. You can book up to ${max}.`}
        </span>
      </div>
    </div>
  );
}
