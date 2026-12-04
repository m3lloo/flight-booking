import type { Leg, SeatChoice } from "../../api/types";
import { Button } from "../ui";

interface Props {
  legs: Array<{ leg: Leg; label: string }>;
  seats: SeatChoice[];
  names: string[];
  onOpen: (leg: Leg) => void;
}

/** Where the traveller opens the seat map for each flight. Seats are optional. */
export function SeatSection({ legs, seats, names, onOpen }: Props) {
  return (
    <section className="stock ck-section" aria-label="Seats">
      <h2 className="ck-h">Seats</h2>
      <p className="muted">Optional. Skip it and your seats are assigned at check-in at no charge.</p>
      <ul className="ck-seat-legs">
        {legs.map(({ leg, label }) => {
          const mine = seats.filter((s) => s.leg === leg).sort((a, b) => a.passengerIndex - b.passengerIndex);
          return (
            <li key={leg} className="ck-seat-leg">
              <div>
                <p className="ck-seat-leg-title">{label}</p>
                <p className="muted">
                  {mine.length ? mine.map((s) => `${names[s.passengerIndex]?.trim() || `Traveller ${s.passengerIndex + 1}`} ${s.seat}`).join(", ") : "No seats chosen"}
                </p>
              </div>
              <Button type="button" variant="quiet" className="btn-small" onClick={() => onOpen(leg)}>
                {mine.length ? "Change seats" : "Choose seats"}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
