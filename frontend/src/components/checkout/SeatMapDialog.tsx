import { Fragment, useEffect, useMemo, useState, type CSSProperties } from "react";
import { api, ApiError } from "../../api/client";
import type { SeatInfo, SeatMap } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { Button } from "../ui";
import { Dialog } from "../Dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Heading context, e.g. "Outbound MNL to CEB". */
  title: string;
  searchId: string;
  offerId: string;
  travellerNames: string[];
  /** Seat code by traveller index for this flight. */
  seats: Record<number, string>;
  onSeat: (passengerIndex: number, seat: string | null) => void;
  /** A line shown above the map, for example when a seat was just taken. */
  message?: string;
  /** Which traveller to start with. */
  startAt?: number;
}

type Load = { status: "loading" } | { status: "error"; error: ApiError } | { status: "ready"; map: SeatMap };

const seatLabel = (s: SeatInfo) => `${s.position === "middle" ? "middle" : s.position}${s.zone === "legroom" ? ", extra legroom" : ""}`;

export function SeatMapDialog({ open, onClose, title, searchId, offerId, travellerNames, seats, onSeat, message, startAt = 0 }: Props) {
  const money = useMoney();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [active, setActive] = useState(startAt);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (open) setActive(startAt);
  }, [open, startAt]);

  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    setLoad({ status: "loading" });
    api
      .seatMap(searchId, offerId, ctl.signal)
      .then((map) => setLoad({ status: "ready", map }))
      .catch((err: unknown) => {
        if (!ctl.signal.aborted) setLoad({ status: "error", error: err instanceof ApiError ? err : new ApiError("Could not load the seat map", 0, "error") });
      });
    return () => ctl.abort();
  }, [open, searchId, offerId, attempt]);

  const byCode = useMemo(() => {
    const m = new Map<string, SeatInfo>();
    if (load.status === "ready") for (const s of load.map.seats) m.set(s.code, s);
    return m;
  }, [load]);

  const holder = (code: string): number | null => {
    const hit = Object.entries(seats).find(([, c]) => c === code);
    return hit ? Number(hit[0]) : null;
  };

  const chosenTotal = Object.values(seats).reduce((sum, code) => sum + (byCode.get(code)?.price ?? 0), 0);

  const press = (s: SeatInfo) => {
    const who = holder(s.code);
    if (who === active) {
      onSeat(active, null);
      return;
    }
    if (who !== null) return;
    onSeat(active, s.code);
    const next = travellerNames.findIndex((_, i) => i !== active && !seats[i]);
    if (next >= 0) setActive(next);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Choose seats: ${title}`}
      description="Seats are optional. A seat you skip is assigned at check-in."
      size="lg"
      footer={
        <>
          <span className="ck-seat-total muted">{chosenTotal > 0 ? `Seats add ${money(chosenTotal)}` : "No seat fees chosen"}</span>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      {message ? (
        <p className="notice notice-error" role="alert">
          {message}
        </p>
      ) : null}

      <div className="ck-seat-who" role="group" aria-label="Choose a seat for">
        {travellerNames.map((name, i) => (
          <button key={i} type="button" className={`ck-who ${i === active ? "is-on" : ""}`} aria-pressed={i === active} onClick={() => setActive(i)} data-autofocus={i === active ? "" : undefined}>
            <span>{name.trim() || `Traveller ${i + 1}`}</span>
            <span className="num">{seats[i] ?? "No seat"}</span>
          </button>
        ))}
      </div>

      <ul className="ck-legend" aria-label="Legend">
        <li>
          <span className="ck-seat ck-seat-demo" aria-hidden="true" /> Available
        </li>
        <li>
          <span className="ck-seat ck-seat-demo is-legroom" aria-hidden="true" /> Extra legroom
        </li>
        <li>
          <span className="ck-seat ck-seat-demo is-mine" aria-hidden="true" /> Yours
        </li>
        <li>
          <span className="ck-seat ck-seat-demo is-taken" aria-hidden="true">
            x
          </span>{" "}
          Taken
        </li>
      </ul>

      {load.status === "loading" ? (
        <div className="ck-skeleton" role="status" aria-label="Loading the seat map">
          <span className="sk sk-l" />
          <span className="sk sk-l" />
          <span className="sk sk-m" />
        </div>
      ) : null}
      {load.status === "error" ? (
        <div role="alert" className="notice notice-error">
          {load.error.message}{" "}
          <button type="button" className="ck-link" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : null}
      {load.status === "ready" ? <Prices seats={load.map.seats} /> : null}
      {load.status === "ready" ? <Grid map={load.map} byCode={byCode} holder={holder} active={active} names={travellerNames} onPress={press} /> : null}
    </Dialog>
  );
}

/** One plain line per zone, so the fees are readable without hovering any seat. */
function Prices({ seats }: { seats: SeatInfo[] }) {
  const money = useMoney();
  const zones: Array<[SeatInfo["zone"], string]> = [
    ["standard", "Standard rows"],
    ["legroom", "Extra legroom rows"],
  ];
  const text = (zone: SeatInfo["zone"]) =>
    (["window", "aisle", "middle"] as const)
      .map((p) => {
        const hit = seats.find((s) => s.zone === zone && s.position === p);
        return hit ? `${p} ${hit.price ? money(hit.price) : "free"}` : null;
      })
      .filter(Boolean)
      .join(", ");
  return (
    <p className="muted ck-seat-prices">
      {zones.map(([z, label]) => `${label}: ${text(z)}.`).join(" ")}
    </p>
  );
}

function Grid({
  map,
  byCode,
  holder,
  active,
  names,
  onPress,
}: {
  map: SeatMap;
  byCode: Map<string, SeatInfo>;
  holder: (code: string) => number | null;
  active: number;
  names: string[];
  onPress: (s: SeatInfo) => void;
}) {
  const money = useMoney();
  const aisleAt = map.letters.indexOf(map.aisleAfter);
  const rows = Array.from({ length: map.rows }, (_, i) => i + 1);

  return (
    <div
      className="ck-seatmap"
      role="group"
      aria-label="Seat map, front of the aircraft at the top"
      style={{ "--ck-cols": `2rem repeat(${aisleAt + 1}, minmax(0, 44px)) 1.5rem repeat(${map.letters.length - aisleAt - 1}, minmax(0, 44px)) minmax(0, auto)` } as CSSProperties}
    >
      <div className="ck-seatrow ck-seatrow-head" aria-hidden="true">
        <span />
        {map.letters.map((l, i) => (
          <Fragment key={l}>
            {i === aisleAt + 1 ? <span /> : null}
            <span className="ck-seat-col">{l}</span>
          </Fragment>
        ))}
      </div>
      {rows.map((r) => {
        const first = byCode.get(`${r}${map.letters[0]}`);
        const legroom = first?.zone === "legroom";
        return (
          <div key={r} className={`ck-seatrow ${legroom ? "is-legroom" : ""}`}>
            <span className="ck-seat-rownum num" aria-hidden="true">
              {r}
            </span>
            {map.letters.map((l, i) => {
              const s = byCode.get(`${r}${l}`);
              const gap = i === aisleAt + 1;
              if (!s) return gap ? <Fragment key={l}><span /><span /></Fragment> : <span key={l} />;
              const who = holder(s.code);
              const mine = who !== null;
              const mineActive = who === active;
              const blocked = s.taken || (mine && !mineActive);
              const price = s.price === 0 ? "free" : `${s.price} pesos`;
              const state = s.taken ? "taken" : mine ? `selected by ${names[who]?.trim() || `traveller ${who + 1}`}` : "";
              return (
                <Fragment key={l}>
                {gap ? <span /> : null}
                <button
                  type="button"
                  className={`ck-seat ${s.zone === "legroom" ? "is-legroom" : ""} ${mine ? "is-mine" : ""} ${s.taken ? "is-taken" : ""}`}
                  disabled={blocked}
                  aria-pressed={mineActive}
                  aria-label={`Seat ${s.code}, ${seatLabel(s)}, ${price}${state ? `, ${state}` : s.taken ? "" : ", available"}`}
                  title={s.taken ? "Taken" : s.price ? money(s.price) : "Free"}
                  onClick={() => onPress(s)}
                >
                  {s.taken ? "x" : mine ? who + 1 : l}
                </button>
                </Fragment>
              );
            })}
            {legroom && first ? <span className="ck-seat-tag">Extra legroom</span> : null}
          </div>
        );
      })}
    </div>
  );
}
