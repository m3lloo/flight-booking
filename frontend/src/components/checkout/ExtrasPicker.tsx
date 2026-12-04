import { useId } from "react";
import type { AddOn, AddOnCategory, ExtraChoice, Leg } from "../../api/types";
import { useMoney } from "../../context/Prefs";
import { dropCodes, findExtra, perLabel, putExtra } from "./extras";
import { Stepper } from "./Stepper";

type Component = "flight" | "hotel" | "car" | "tour";

interface Props {
  addons: AddOn[];
  status: "loading" | "ready" | "error";
  onRetry: () => void;
  /** Which categories this picker shows. Pickers can share one extras list. */
  categories: AddOnCategory[];
  /** What is in the cart; an add-on appears only if it applies to one of these. */
  components: Component[];
  /** Names for the per-traveller choices (meals, bags, comforts). */
  travellerNames?: string[];
  /** The flight legs in the cart, with a label each. */
  legs?: Array<{ leg: Leg; label: string }>;
  extras: ExtraChoice[];
  onChange: (next: ExtraChoice[]) => void;
  /** Pre-fills a new airport transfer. */
  transferDefaults?: { flightNumber?: string; time?: string };
  /** Renders without the card and the heading, to sit inside another card. */
  bare?: boolean;
}

const pick = (addons: AddOn[], cat: AddOnCategory) => addons.filter((a) => a.category === cat);

export function ExtrasPicker(props: Props) {
  const { addons, status, onRetry, categories, components, extras, onChange, bare } = props;
  const usable = addons.filter((a) => categories.includes(a.category) && a.appliesTo.some((x) => components.includes(x)));
  const has = (c: AddOnCategory) => usable.some((a) => a.category === c);

  let body;
  if (status === "loading") {
    body = (
      <div className="ck-skeleton" aria-hidden="true">
        <span className="sk sk-l" />
        <span className="sk sk-m" />
      </div>
    );
  } else if (status === "error") {
    body = (
      <p className="notice notice-error" role="alert">
        Extras could not load. You can still book without them.{" "}
        <button type="button" className="ck-link" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  } else if (!usable.length) {
    return null;
  } else {
    body = (
      <>
        {has("meal") || has("baggage") || has("comfort") ? <PassengerExtras {...props} addons={usable} /> : null}
        {has("insurance") ? <Insurance plans={pick(usable, "insurance")} extras={extras} onChange={onChange} /> : null}
        {has("transfer") ? <Transfer options={pick(usable, "transfer")} extras={extras} onChange={onChange} defaults={props.transferDefaults} /> : null}
        {(["hotel", "car", "tour"] as const)
          .filter(has)
          .map((c) => (
            <Simple key={c} options={pick(usable, c)} extras={extras} onChange={onChange} />
          ))}
      </>
    );
  }

  if (bare) return <div className="ck-extras">{body}</div>;
  return (
    <section className="stock ck-section" aria-label="Extras">
      <h2 className="ck-h">Extras</h2>
      <p className="muted">All optional. The price updates as you choose.</p>
      <div className="ck-extras">{body}</div>
    </section>
  );
}

// ── Meals, baggage and comforts: per traveller and per flight ──

function PassengerExtras({ addons, travellerNames = [], legs = [], extras, onChange }: Props) {
  const uid = useId();
  const money = useMoney();
  const meals = pick(addons, "meal");
  const bags = pick(addons, "baggage");
  const comforts = pick(addons, "comfort");
  const mealCodes = new Set(meals.map((m) => m.code));

  return (
    <div className="ck-block">
      <h3>Meals, bags and comforts</h3>
      {legs.map(({ leg, label }) => (
        <fieldset key={leg} className="ck-leg">
          <legend>{label}</legend>
          {travellerNames.map((name, i) => {
            const id = `${uid}-${leg}-${i}`;
            const who = name.trim() || `Traveller ${i + 1}`;
            const meal = extras.find((e) => e.leg === leg && e.passengerIndex === i && mealCodes.has(e.code));
            return (
              <div key={i} className="ck-pax">
                <p className="ck-pax-name">{who}</p>
                {meals.length ? (
                  <div className="field">
                    <label htmlFor={`${id}-meal`}>Meal</label>
                    <select
                      id={`${id}-meal`}
                      value={meal?.code ?? ""}
                      onChange={(e) => {
                        const rest = extras.filter((x) => !(x.leg === leg && x.passengerIndex === i && mealCodes.has(x.code)));
                        onChange(e.target.value ? [...rest, { code: e.target.value, quantity: 1, passengerIndex: i, leg }] : rest);
                      }}
                    >
                      <option value="">No meal</option>
                      {meals.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.name}, {money(m.price)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {bags.length ? (
                  <div className="ck-rows">
                    {bags.map((b) => {
                      const qty = findExtra(extras, b.code, i, leg)?.quantity ?? 0;
                      return (
                        <div key={b.code} className="ck-row">
                          <span className="ck-row-text">
                            {b.name}
                            <span className="muted">{money(b.price)} each</span>
                          </span>
                          <Stepper
                            label={`${b.name}, ${who}, ${leg === "out" ? "outbound" : "return"}`}
                            value={qty}
                            min={0}
                            max={b.maxQty}
                            onChange={(n) => onChange(putExtra(extras, { code: b.code, passengerIndex: i, leg }, n > 0 ? { code: b.code, quantity: n, passengerIndex: i, leg } : null))}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {comforts.map((c) => {
                  const on = !!findExtra(extras, c.code, i, leg);
                  return (
                    <label key={c.code} className="ck-opt">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => onChange(putExtra(extras, { code: c.code, passengerIndex: i, leg }, on ? null : { code: c.code, quantity: 1, passengerIndex: i, leg }))}
                      />
                      <span className="ck-opt-text">
                        {c.name}
                        <span className="muted">{c.description}</span>
                      </span>
                      <span className="num ck-opt-price">{money(c.price)}</span>
                    </label>
                  );
                })}
              </div>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}

// ── Insurance: one plan for the whole booking ──

function Insurance({ plans, extras, onChange }: { plans: AddOn[]; extras: ExtraChoice[]; onChange: (n: ExtraChoice[]) => void }) {
  const uid = useId();
  const money = useMoney();
  const codes = new Set(plans.map((p) => p.code));
  const current = extras.find((e) => codes.has(e.code))?.code ?? "";
  const set = (code: string) => {
    const rest = dropCodes(extras, codes);
    onChange(code ? [...rest, { code, quantity: 1 }] : rest);
  };
  return (
    <fieldset className="ck-block ck-choice">
      <legend>Travel insurance</legend>
      <label className={`ck-card-opt ${current === "" ? "is-on" : ""}`}>
        <input type="radio" name={`${uid}-ins`} checked={current === ""} onChange={() => set("")} />
        <span className="ck-opt-text">
          None<span className="muted">Travel without cover.</span>
        </span>
      </label>
      {plans.map((p) => (
        <label key={p.code} className={`ck-card-opt ${current === p.code ? "is-on" : ""}`}>
          <input type="radio" name={`${uid}-ins`} checked={current === p.code} onChange={() => set(p.code)} />
          <span className="ck-opt-text">
            {p.name.replace("Travel insurance, ", "")}
            <span className="muted">{p.description}</span>
          </span>
          <span className="num ck-opt-price">{money(p.price)} per traveller</span>
        </label>
      ))}
    </fieldset>
  );
}

// ── Airport transfer ──

function Transfer({
  options,
  extras,
  onChange,
  defaults,
}: {
  options: AddOn[];
  extras: ExtraChoice[];
  onChange: (n: ExtraChoice[]) => void;
  defaults?: { flightNumber?: string; time?: string };
}) {
  const uid = useId();
  const money = useMoney();
  const codes = new Set(options.map((o) => o.code));
  const chosen = extras.find((e) => codes.has(e.code));
  const addon = options.find((o) => o.code === chosen?.code);
  const details = chosen?.details ?? {};

  const choose = (code: string) => {
    const rest = dropCodes(extras, codes);
    onChange(
      code
        ? [
            ...rest,
            {
              code,
              quantity: 1,
              details: {
                direction: "arrival",
                ...(defaults?.flightNumber ? { flightNumber: defaults.flightNumber } : {}),
                ...(defaults?.time ? { time: defaults.time } : {}),
              },
            },
          ]
        : rest,
    );
  };
  const patch = (next: { quantity?: number; details?: Record<string, string> }) => {
    if (!chosen) return;
    onChange(extras.map((e) => (e === chosen ? { ...e, ...(next.quantity ? { quantity: next.quantity } : {}), details: { ...details, ...(next.details ?? {}) } } : e)));
  };

  return (
    <fieldset className="ck-block ck-choice">
      <legend>Transfer</legend>
      <label className={`ck-card-opt ${!chosen ? "is-on" : ""}`}>
        <input type="radio" name={`${uid}-tr`} checked={!chosen} onChange={() => choose("")} />
        <span className="ck-opt-text">
          No transfer<span className="muted">Make your own way.</span>
        </span>
      </label>
      {options.map((o) => (
        <label key={o.code} className={`ck-card-opt ${chosen?.code === o.code ? "is-on" : ""}`}>
          <input type="radio" name={`${uid}-tr`} checked={chosen?.code === o.code} onChange={() => choose(o.code)} />
          <span className="ck-opt-text">
            {o.name}
            <span className="muted">{o.description}</span>
          </span>
          <span className="num ck-opt-price">
            {money(o.price)} {o.per === "traveller" ? "per person" : "each"}
          </span>
        </label>
      ))}
      {chosen && addon ? (
        <div className="ck-transfer">
          <div className="ck-grid-2">
            <div className="field">
              <label htmlFor={`${uid}-dir`}>Direction</label>
              <select id={`${uid}-dir`} value={details.direction ?? "arrival"} onChange={(e) => patch({ details: { direction: e.target.value } })}>
                <option value="arrival">Airport to your address</option>
                <option value="departure">Your address to the airport</option>
              </select>
            </div>
            {addon.per === "item" && addon.maxQty > 1 ? (
              <div className="field">
                <span className="ck-label">Vehicles</span>
                <Stepper label="Vehicles" value={chosen.quantity ?? 1} min={1} max={addon.maxQty} onChange={(n) => patch({ quantity: n })} />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor={`${uid}-addr`}>Address</label>
              <input id={`${uid}-addr`} type="text" autoComplete="street-address" value={details.address ?? ""} onChange={(e) => patch({ details: { address: e.target.value } })} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-fn`}>Flight number</label>
              <input id={`${uid}-fn`} type="text" autoCapitalize="characters" value={details.flightNumber ?? ""} onChange={(e) => patch({ details: { flightNumber: e.target.value } })} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-time`}>Pick-up time</label>
              <input id={`${uid}-time`} type="time" value={details.time ?? ""} onChange={(e) => patch({ details: { time: e.target.value } })} />
            </div>
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}

// ── Simple extras: stay, car and tour ──

function Simple({ options, extras, onChange }: { options: AddOn[]; extras: ExtraChoice[]; onChange: (n: ExtraChoice[]) => void }) {
  const money = useMoney();
  const cat = options[0]?.category;
  return (
    <div className="ck-block">
      <h3>{cat === "hotel" ? "For your stay" : cat === "car" ? "For your car" : "For your tour"}</h3>
      <div className="ck-rows">
        {options.map((o) => {
          const cur = findExtra(extras, o.code);
          const counted = (o.per === "item" || o.per === "night" || o.per === "day") && o.maxQty > 1;
          return (
            <div key={o.code} className="ck-row">
              <label className="ck-opt ck-opt-grow">
                <input type="checkbox" checked={!!cur} onChange={() => onChange(putExtra(extras, { code: o.code }, cur ? null : { code: o.code, quantity: 1 }))} />
                <span className="ck-opt-text">
                  {o.name}
                  <span className="muted">{o.description}</span>
                </span>
                <span className="num ck-opt-price">
                  {money(o.price)} {perLabel[o.per]}
                </span>
              </label>
              {counted && cur ? (
                <Stepper label={`${o.name} quantity`} value={cur.quantity ?? 1} min={1} max={o.maxQty} onChange={(n) => onChange(putExtra(extras, { code: o.code }, { ...cur, quantity: n }))} />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
