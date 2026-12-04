import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { PaymentForm } from "../PaymentForm";
import { PageHead } from "../ui";
import { OrderSummary } from "./OrderSummary";
import { PromoPoints } from "./PromoPoints";
import type { Checkout } from "./useCheckout";
import { ContactFields } from "./ContactFields";

interface Props {
  title: string;
  lead: string;
  checkout: Checkout;
  /** Where "search again" leads, and what it is called. */
  searchPath: string;
  searchLabel: string;
  /** Sections between the product summary and the contact details: travellers, rooms, seats. */
  before?: ReactNode;
  /** Sections after the contact details: extras. */
  after?: ReactNode;
  /** The product summary card, shown first. */
  product: ReactNode;
  /** Replaces the default contact heading. */
  contactTitle?: string;
}

function nextStep(code: string, searchPath: string, searchLabel: string): ReactNode {
  if (code === "offer_expired" || code === "not_found") {
    return (
      <>
        {" "}
        <Link to={searchPath}>{searchLabel}</Link> to see current prices.
      </>
    );
  }
  if (code === "sold_out") {
    return (
      <>
        {" "}
        <Link to={searchPath}>{searchLabel}</Link> to pick another option.
      </>
    );
  }
  if (code === "auth_required") {
    return (
      <>
        {" "}
        <Link to="/login">Sign in</Link>, or remove the points to continue as a guest.
      </>
    );
  }
  if (code === "payment_declined") return " Try another card, or pay with GCash, Maya or pay later.";
  if (code === "network") return " Check your connection and press the button again.";
  return null;
}

/** The common frame of every checkout: product, sections, contact, promo and points, payment, and the summary. */
export function CheckoutShell({ title, lead, checkout: ck, searchPath, searchLabel, product, before, after, contactTitle }: Props) {
  const { user } = useAuth();
  const banner = ck.error ?? (ck.blocked ? ck.quote.error : null);
  return (
    <div className="container page">
      <PageHead title={title} lead={lead} />
      <div className="book-grid ck-grid">
        <form id={ck.formId} className="ck-form" onSubmit={ck.submit} noValidate>
          {banner ? (
            <div ref={ck.bannerRef} className="notice notice-error ck-banner" role="alert" tabIndex={-1}>
              {banner.message}
              {nextStep(banner.code, searchPath, searchLabel)}
            </div>
          ) : null}
          {product}
          {before}
          <ContactFields value={ck.contact} onChange={ck.setContact} errors={ck.fields} title={contactTitle} />
          {after}
          <PromoPoints
            promo={ck.promo}
            onPromo={ck.setPromo}
            points={ck.points}
            onPoints={ck.setPoints}
            pointsError={ck.pointsError}
            quote={ck.quote.quote}
            checking={ck.quote.loading}
          />
          <section className="stock ck-section">
            <PaymentForm value={ck.payment} onChange={ck.setPayment} errors={ck.fields} />
          </section>
        </form>
        <OrderSummary state={ck.quote} formId={ck.formId} method={ck.payment.method} busy={ck.busy} blocked={ck.blocked} signedIn={!!user} />
      </div>
    </div>
  );
}
