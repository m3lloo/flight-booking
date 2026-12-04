import { Airplane } from "@phosphor-icons/react";
import type { BoardingPassInfo, CheckInLeg } from "../../api/types";
import { time } from "../../lib/format";
import { wallStamp } from "./helpers";

/** A decorative strip of bars derived from the booking, so it looks like a barcode but encodes nothing. */
function Strip({ seed }: { seed: string }) {
  const widths = Array.from({ length: 44 }, (_, i) => 1 + ((seed.charCodeAt(i % seed.length) * (i + 3)) % 4));
  return (
    <span className="ac-strip" aria-hidden="true">
      {widths.map((w, i) => (
        <i key={i} style={{ flexGrow: w }} />
      ))}
    </span>
  );
}

export function BoardingPass({ pass, leg, reference }: { pass: BoardingPassInfo; leg: CheckInLeg; reference: string }) {
  return (
    <article className="stock pass ac-bp" aria-label={`Boarding pass for ${pass.passenger}, seat ${pass.seat}`}>
      <div className="ac-bp-top">
        <p className="ac-eyebrow">Boarding pass</p>
        <p className="num">{leg.flightNumber}</p>
      </div>
      <p className="ac-bp-name">{pass.passenger}</p>
      <div className="ac-route">
        <div>
          <p className="ac-code">{leg.origin}</p>
        </div>
        <Airplane size={20} weight="fill" aria-label="to" />
        <div>
          <p className="ac-code">{leg.destination}</p>
        </div>
      </div>
      <dl className="ac-bp-grid">
        <div>
          <dt>Seat</dt>
          <dd className="num">{pass.seat}</dd>
        </div>
        <div>
          <dt>Gate</dt>
          <dd className="num">{pass.gate}</dd>
        </div>
        <div>
          <dt>Group</dt>
          <dd className="num">{pass.boardingGroup}</dd>
        </div>
        <div>
          <dt>Boards</dt>
          <dd className="num">{time(pass.boardingTime)}</dd>
        </div>
        <div>
          <dt>Departs</dt>
          <dd className="num">{wallStamp(leg.departureTime)}</dd>
        </div>
      </dl>
      <Strip seed={`${reference}${pass.leg}${pass.passengerIndex}${pass.seat}`} />
    </article>
  );
}
