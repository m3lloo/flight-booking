import type { Booking, BookingExtra } from "../../api/types";
import { useMoney } from "../../context/Prefs";

const GROUP: Record<string, string> = {
  meal: "Meals",
  baggage: "Baggage",
  comfort: "Comfort",
  insurance: "Insurance",
  transfer: "Transfers",
  hotel: "Stay extras",
  car: "Car extras",
  tour: "Tour extras",
};

const DETAIL: Record<string, string> = { address: "Address", flightNumber: "Flight", time: "Time", direction: "Direction" };

function who(b: Booking, x: BookingExtra): string {
  const parts: string[] = [];
  if (x.passengerIndex != null) parts.push(b.travellers?.find((t) => t.position === x.passengerIndex)?.fullName ?? `Traveller ${x.passengerIndex + 1}`);
  if (x.leg) parts.push(x.leg === "ret" ? "return flight" : b.returnItem ? "outbound flight" : "flight");
  return parts.join(", ");
}

function details(x: BookingExtra): string {
  return Object.entries(x.details ?? {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${DETAIL[k] ?? k}: ${v}`)
    .join(". ");
}

export function Extras({ b }: { b: Booking }) {
  const money = useMoney();
  const extras = b.extras ?? [];
  if (!extras.length) return null;
  const groups = new Map<string, BookingExtra[]>();
  for (const x of extras) groups.set(x.category, [...(groups.get(x.category) ?? []), x]);
  return (
    <section className="stock ac-section" aria-labelledby="ac-extras">
      <h2 id="ac-extras" className="account-h">
        Extras
      </h2>
      {[...groups].map(([cat, list]) => (
        <div key={cat} className="ac-group">
          <h3 className="ac-eyebrow">{GROUP[cat] ?? "Extras"}</h3>
          <ul className="ac-list">
            {list.map((x, i) => (
              <li key={`${x.code}-${i}`}>
                <span className="ac-list-main">
                  {x.name}
                  {x.quantity > 1 ? ` x ${x.quantity}` : ""}
                </span>
                <span className="num">{money(x.totalPrice, b.currency)}</span>
                {who(b, x) ? <span className="muted ac-list-sub">{who(b, x)}</span> : null}
                {details(x) ? <span className="muted ac-list-sub">{details(x)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
