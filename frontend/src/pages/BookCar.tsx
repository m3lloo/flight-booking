import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import type { Cart, ExtraChoice } from "../api/types";
import { CheckoutShell } from "../components/checkout/CheckoutShell";
import { useCatalogue } from "../components/checkout/extras";
import { ExtrasPicker } from "../components/checkout/ExtrasPicker";
import { CarCard } from "../components/checkout/ProductCards";
import { useCheckout } from "../components/checkout/useCheckout";
import { useTitle } from "../components/ui";
import { loadSelection } from "../lib/selection";

type Selection = NonNullable<ReturnType<typeof loadSelection<"car">>>;

export default function BookCar() {
  useTitle("Book your car");
  const [sel] = useState(() => loadSelection("car"));
  if (!sel) return <Navigate to="/cars" replace />;
  return <CarCheckout sel={sel} />;
}

function CarCheckout({ sel }: { sel: Selection }) {
  const { offer, query, searchId } = sel;
  const catalogue = useCatalogue();
  const [extras, setExtras] = useState<ExtraChoice[]>([]);

  const baseCart = useMemo<Cart>(
    () => ({
      car: { searchId, offerId: offer.id, pickupDate: query.pickupDate, dropoffDate: query.dropoffDate },
      ...(extras.length ? { extras } : {}),
    }),
    [searchId, offer.id, query, extras],
  );

  const ck = useCheckout({ baseCart });

  return (
    <CheckoutShell
      title="Book your car"
      lead="Add any extras, then pay or hold the car."
      checkout={ck}
      searchPath="/cars"
      searchLabel="Search cars again"
      contactTitle="Driver"
      product={<CarCard offer={offer} query={query} />}
      after={
        <ExtrasPicker
          addons={catalogue.addons}
          status={catalogue.status}
          onRetry={catalogue.retry}
          categories={["car", "insurance"]}
          components={["car"]}
          extras={extras}
          onChange={setExtras}
        />
      }
    />
  );
}
