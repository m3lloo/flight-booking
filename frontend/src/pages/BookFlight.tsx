import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import type { ApiError } from "../api/client";
import type { Cart, ExtraChoice, Leg, SeatChoice, TravellerInput } from "../api/types";
import { CheckoutShell } from "../components/checkout/CheckoutShell";
import { dropCodes, hotelOnlyCodes, useCatalogue } from "../components/checkout/extras";
import { ExtrasPicker } from "../components/checkout/ExtrasPicker";
import { ItineraryCard } from "../components/checkout/ProductCards";
import { effectiveRooms } from "../components/checkout/RoomPicker";
import { SeatMapDialog } from "../components/checkout/SeatMapDialog";
import { SeatSection } from "../components/checkout/SeatSection";
import { StayUpsell, type StayPick } from "../components/checkout/StayUpsell";
import { TravellerFields } from "../components/checkout/TravellerFields";
import { addDays, cleanTravellers, travellerErrors } from "../components/checkout/travellers";
import { useCheckout } from "../components/checkout/useCheckout";
import { useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { loadSelection } from "../lib/selection";

type Selection = NonNullable<ReturnType<typeof loadSelection<"flight">>>;

export default function BookFlight() {
  useTitle("Book your flight");
  const [sel] = useState(() => loadSelection("flight"));
  if (!sel) return <Navigate to="/flights" replace />;
  return <FlightCheckout sel={sel} />;
}

interface SeatDialogState {
  leg: Leg;
  start: number;
  message?: string;
}

function FlightCheckout({ sel }: { sel: Selection }) {
  const { offer, returnOffer, query, searchId } = sel;
  const passengers = query.passengers;
  const { user } = useAuth();
  const catalogue = useCatalogue();

  const [travellers, setTravellers] = useState<TravellerInput[]>(() => Array.from({ length: passengers }, () => ({ fullName: "" })));
  const [seats, setSeats] = useState<SeatChoice[]>([]);
  const [extras, setExtras] = useState<ExtraChoice[]>([]);
  const [stay, setStay] = useState<StayPick | null>(null);
  const [nights, setNights] = useState(3);
  const [seatDialog, setSeatDialog] = useState<SeatDialogState | null>(null);

  // The lead traveller starts as the signed-in account holder.
  useEffect(() => {
    if (user) setTravellers((t) => (t[0] && !t[0].fullName ? [{ ...t[0], fullName: user.name }, ...t.slice(1)] : t));
  }, [user]);

  const legs = useMemo(
    () => [
      { leg: "out" as Leg, label: `Outbound, ${offer.origin} to ${offer.destination}` },
      ...(returnOffer ? [{ leg: "ret" as Leg, label: `Return, ${returnOffer.origin} to ${returnOffer.destination}` }] : []),
    ],
    [offer, returnOffer],
  );

  // Stay dates follow the flights; a one-way trip picks its own length.
  const checkIn = offer.arrivalTime.slice(0, 10);
  const returnDay = returnOffer ? returnOffer.departureTime.slice(0, 10) : null;
  const checkOut = returnDay ? (returnDay > checkIn ? returnDay : addDays(checkIn, 1)) : addDays(checkIn, nights);

  const errorsNow = useMemo(() => travellerErrors(travellers), [travellers]);

  const baseCart = useMemo<Cart>(
    () => ({
      flight: {
        searchId,
        offerId: offer.id,
        ...(returnOffer ? { returnOfferId: returnOffer.id } : {}),
        passengers,
        // Held back until valid, so a half-typed name does not make the whole quote fail.
        ...(Object.keys(errorsNow).length ? {} : { travellers: cleanTravellers(travellers) }),
        ...(seats.length ? { seats } : {}),
      },
      ...(stay
        ? {
            hotel: {
              searchId: stay.searchId,
              offerId: stay.offer.id,
              checkIn,
              checkOut,
              guests: passengers,
              ...(stay.offer.roomTypes.length ? { rooms: effectiveRooms(stay.offer.roomTypes, stay.choice, passengers), roomType: stay.choice.roomType } : {}),
            },
          }
        : {}),
      ...(extras.length ? { extras } : {}),
    }),
    [searchId, offer.id, returnOffer, passengers, errorsNow, travellers, seats, stay, checkIn, checkOut, extras],
  );

  const handleSeatTaken = useCallback(
    (message: string) => {
      const code = /Seat\s+(\d+[A-Z])/i.exec(message)?.[1]?.toUpperCase();
      const hit = seats.find((s) => s.seat === code);
      if (hit) setSeats((prev) => prev.filter((s) => s !== hit));
      setSeatDialog({ leg: hit?.leg ?? "out", start: hit?.passengerIndex ?? 0, message });
    },
    [seats],
  );

  const ck = useCheckout({
    baseCart,
    validate: () => errorsNow,
    onError: (err: ApiError) => {
      if (err.code === "seat_taken") handleSeatTaken(err.message);
    },
  });

  const quoteError = ck.quote.error;
  useEffect(() => {
    if (quoteError?.code === "seat_taken") handleSeatTaken(quoteError.message);
    // Only a new error should reopen the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteError]);

  const names = travellers.map((t) => t.fullName);
  const setTraveller = (i: number, next: TravellerInput) => {
    // Keep the contact name in step with the lead traveller until the contact is edited on its own.
    if (i === 0 && (ck.contact.name === "" || ck.contact.name === travellers[0].fullName)) ck.setContact({ ...ck.contact, name: next.fullName });
    setTravellers((all) => all.map((t, j) => (j === i ? next : t)));
  };

  const setSeat = (leg: Leg, passengerIndex: number, seat: string | null) =>
    setSeats((all) => {
      const rest = all.filter((s) => !(s.leg === leg && s.passengerIndex === passengerIndex));
      return seat ? [...rest, { leg, passengerIndex, seat }] : rest;
    });

  const pickStay = (next: StayPick | null) => {
    if (!next && stay) setExtras((e) => dropCodes(e, hotelOnlyCodes(catalogue.addons)));
    setStay(next);
  };

  const dialogOffer = seatDialog?.leg === "ret" && returnOffer ? returnOffer : offer;
  const dialogSeats: Record<number, string> = {};
  if (seatDialog) for (const s of seats) if (s.leg === seatDialog.leg) dialogSeats[s.passengerIndex] = s.seat;
  const discountPct = Math.round((catalogue.meta?.bundleDiscount ?? 0.05) * 100);

  return (
    <>
      <CheckoutShell
        title="Book your flight"
        lead="Enter who is travelling, then add seats and extras if you like."
        checkout={ck}
        searchPath="/flights"
        searchLabel="Search flights again"
        product={
          <>
            <ItineraryCard offer={offer} leg="Outbound" passengers={passengers} />
            {returnOffer ? <ItineraryCard offer={returnOffer} leg="Return" passengers={passengers} /> : null}
          </>
        }
        before={
          <>
            <TravellerFields travellers={travellers} onChange={setTraveller} errors={ck.fields} />
            <SeatSection legs={legs} seats={seats} names={names} onOpen={(leg) => setSeatDialog({ leg, start: 0 })} />
          </>
        }
        contactTitle="Contact"
        after={
          <>
            <ExtrasPicker
              addons={catalogue.addons}
              status={catalogue.status}
              onRetry={catalogue.retry}
              categories={["meal", "baggage", "comfort", "insurance", "transfer"]}
              components={["flight"]}
              travellerNames={names}
              legs={legs}
              extras={extras}
              onChange={setExtras}
              transferDefaults={{ flightNumber: offer.flightNumber, time: offer.arrivalTime.slice(11, 16) }}
            />
            <StayUpsell
              city={offer.destinationCity}
              checkIn={checkIn}
              checkOut={checkOut}
              guests={passengers}
              discountPct={discountPct}
              nights={nights}
              onNights={returnOffer ? undefined : setNights}
              pick={stay}
              onPick={pickStay}
              catalogue={catalogue}
              extras={extras}
              onExtras={setExtras}
              roomsError={ck.fields.rooms}
            />
          </>
        }
      />
      {seatDialog ? (
        <SeatMapDialog
          open
          onClose={() => setSeatDialog(null)}
          title={legs.find((l) => l.leg === seatDialog.leg)?.label ?? ""}
          searchId={searchId}
          offerId={dialogOffer.id}
          travellerNames={names}
          seats={dialogSeats}
          onSeat={(i, seat) => setSeat(seatDialog.leg, i, seat)}
          message={seatDialog.message}
          startAt={seatDialog.start}
        />
      ) : null}
    </>
  );
}
