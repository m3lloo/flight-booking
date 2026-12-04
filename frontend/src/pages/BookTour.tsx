import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import type { Cart, ExtraChoice } from "../api/types";
import { CheckoutShell } from "../components/checkout/CheckoutShell";
import { useCatalogue } from "../components/checkout/extras";
import { ExtrasPicker } from "../components/checkout/ExtrasPicker";
import { TourCard } from "../components/checkout/ProductCards";
import { useCheckout } from "../components/checkout/useCheckout";
import { useTitle } from "../components/ui";
import { loadSelection } from "../lib/selection";

type Selection = NonNullable<ReturnType<typeof loadSelection<"tour">>>;

export default function BookTour() {
  useTitle("Book your tour");
  const [sel] = useState(() => loadSelection("tour"));
  if (!sel) return <Navigate to="/tours" replace />;
  return <TourCheckout sel={sel} />;
}

function TourCheckout({ sel }: { sel: Selection }) {
  const { offer, query, searchId } = sel;
  const catalogue = useCatalogue();
  const [extras, setExtras] = useState<ExtraChoice[]>([]);

  const baseCart = useMemo<Cart>(
    () => ({
      tour: { searchId, offerId: offer.id, date: query.date, participants: query.participants },
      ...(extras.length ? { extras } : {}),
    }),
    [searchId, offer.id, query, extras],
  );

  const ck = useCheckout({ baseCart });

  return (
    <CheckoutShell
      title="Book your tour"
      lead="Add any extras, then pay or hold your spots."
      checkout={ck}
      searchPath="/tours"
      searchLabel="Search tours again"
      contactTitle="Lead participant"
      product={<TourCard offer={offer} query={query} />}
      after={
        <ExtrasPicker
          addons={catalogue.addons}
          status={catalogue.status}
          onRetry={catalogue.retry}
          categories={["tour", "insurance"]}
          components={["tour"]}
          extras={extras}
          onChange={setExtras}
        />
      }
    />
  );
}
