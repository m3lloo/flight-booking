import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { AddOn, AddOnCategory, ExtraChoice, Leg, Meta } from "../../api/types";

/** Categories that are chosen per traveller and per flight leg. */
export const PER_TRAVELLER_CATEGORIES: AddOnCategory[] = ["meal", "baggage", "comfort"];

export const isPerTraveller = (a: AddOn) => PER_TRAVELLER_CATEGORIES.includes(a.category);

const sameTarget = (e: ExtraChoice, code: string, passengerIndex?: number, leg?: Leg) =>
  e.code === code && e.passengerIndex === passengerIndex && e.leg === leg;

export function findExtra(extras: ExtraChoice[], code: string, passengerIndex?: number, leg?: Leg): ExtraChoice | undefined {
  return extras.find((e) => sameTarget(e, code, passengerIndex, leg));
}

/** Sets (or removes, when `next` is null) one extra, keeping every other choice. */
export function putExtra(extras: ExtraChoice[], match: { code: string; passengerIndex?: number; leg?: Leg }, next: ExtraChoice | null): ExtraChoice[] {
  const rest = extras.filter((e) => !sameTarget(e, match.code, match.passengerIndex, match.leg));
  return next ? [...rest, next] : rest;
}

/** Drops every choice whose code is in `codes`. */
export const dropCodes = (extras: ExtraChoice[], codes: Set<string>) => extras.filter((e) => !codes.has(e.code));

/** The extras that only make sense with a stay (breakfast, late checkout, extra bed). */
export function hotelOnlyCodes(addons: AddOn[]): Set<string> {
  return new Set(addons.filter((a) => a.appliesTo.length === 1 && a.appliesTo[0] === "hotel").map((a) => a.code));
}

export const perLabel: Record<AddOn["per"], string> = {
  item: "each",
  traveller: "per traveller",
  night: "per night",
  guest_night: "per guest, per night",
  day: "per day",
};

// ── Catalogue (add-ons and meta), fetched once per page load ──

let addonsPromise: Promise<AddOn[]> | null = null;
let metaPromise: Promise<Meta> | null = null;

const loadAddons = () => (addonsPromise ??= api.addons().then((r) => r.addons));
const loadMeta = () => (metaPromise ??= api.meta());

export interface Catalogue {
  addons: AddOn[];
  meta: Meta | null;
  status: "loading" | "ready" | "error";
  retry: () => void;
}

export function useCatalogue(): Catalogue {
  const [addons, setAddons] = useState<AddOn[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [status, setStatus] = useState<Catalogue["status"]>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setStatus("loading");
    loadAddons()
      .then((a) => {
        if (live) {
          setAddons(a);
          setStatus("ready");
        }
      })
      .catch(() => {
        addonsPromise = null;
        if (live) setStatus("error");
      });
    loadMeta()
      .then((m) => live && setMeta(m))
      .catch(() => {
        metaPromise = null;
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  return { addons, meta, status, retry: () => setAttempt((n) => n + 1) };
}
