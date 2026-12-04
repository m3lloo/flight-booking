import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import type { Cart, ExtraChoice } from "../api/types";
import { CheckoutShell } from "../components/checkout/CheckoutShell";
import { useCatalogue } from "../components/checkout/extras";
import { ExtrasPicker } from "../components/checkout/ExtrasPicker";
import { StayCard } from "../components/checkout/ProductCards";
import { defaultRooms, effectiveRooms, RoomPicker, type RoomChoice } from "../components/checkout/RoomPicker";
import { useCheckout } from "../components/checkout/useCheckout";
import { useTitle } from "../components/ui";
import { loadSelection } from "../lib/selection";

type Selection = NonNullable<ReturnType<typeof loadSelection<"hotel">>>;

export default function BookHotel() {
  useTitle("Book your stay");
  const [sel] = useState(() => loadSelection("hotel"));
  if (!sel) return <Navigate to="/hotels" replace />;
  return <HotelCheckout sel={sel} />;
}

function HotelCheckout({ sel }: { sel: Selection }) {
  const { offer, query, searchId } = sel;
  const catalogue = useCatalogue();
  const [room, setRoom] = useState<RoomChoice>(() => defaultRooms(offer.roomTypes, query.guests));
  const [extras, setExtras] = useState<ExtraChoice[]>([]);

  const baseCart = useMemo<Cart>(
    () => ({
      hotel: {
        searchId,
        offerId: offer.id,
        checkIn: query.checkIn,
        checkOut: query.checkOut,
        guests: query.guests,
        ...(offer.roomTypes.length ? { rooms: effectiveRooms(offer.roomTypes, room, query.guests), roomType: room.roomType } : {}),
      },
      ...(extras.length ? { extras } : {}),
    }),
    [searchId, offer, query, room, extras],
  );

  const ck = useCheckout({ baseCart });

  return (
    <CheckoutShell
      title="Book your stay"
      lead="Choose a room, add anything you need, and pay. Guests are not named individually."
      checkout={ck}
      searchPath="/hotels"
      searchLabel="Search stays again"
      contactTitle="Who is booking"
      product={<StayCard offer={offer} query={query} />}
      before={
        offer.roomTypes.length ? (
          <section className="stock ck-section" aria-label="Rooms">
            <h2 className="ck-h">Rooms</h2>
            <RoomPicker roomTypes={offer.roomTypes} guests={query.guests} value={room} onChange={setRoom} error={ck.fields.rooms} />
          </section>
        ) : null
      }
      after={
        <ExtrasPicker
          addons={catalogue.addons}
          status={catalogue.status}
          onRetry={catalogue.retry}
          categories={["hotel", "insurance", "transfer"]}
          components={["hotel"]}
          extras={extras}
          onChange={setExtras}
        />
      }
    />
  );
}
