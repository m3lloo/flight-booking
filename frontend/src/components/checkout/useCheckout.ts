import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import type { Cart, GuestInput } from "../../api/types";
import { useQuote, type QuoteState } from "../../lib/useQuote";
import { checkPayment, emptyPayment, toPaymentInput, type PaymentValue } from "../PaymentForm";
import type { PromoState } from "./PromoPoints";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface Options {
  /** The product blocks and extras. Promo, points and contact email are added here. Null: not ready to price. */
  baseCart: Cart | null;
  /** Page-specific checks run before submitting; return field errors keyed like the server's. */
  validate?: () => Record<string, string>;
  /** Called after a failed submit, so a page can react to codes like `seat_taken`. */
  onError?: (err: ApiError) => void;
}

export interface Checkout {
  formId: string;
  contact: GuestInput;
  setContact: (c: GuestInput) => void;
  payment: PaymentValue;
  setPayment: (p: PaymentValue) => void;
  promo: PromoState;
  setPromo: (p: PromoState) => void;
  points: number;
  setPoints: (n: number) => void;
  pointsError: string | undefined;
  quote: QuoteState;
  fields: Record<string, string>;
  setFields: (f: Record<string, string>) => void;
  error: ApiError | null;
  busy: boolean;
  /** The price cannot be trusted any more (sold out, expired): placing the order is blocked. */
  blocked: boolean;
  submit: (e: FormEvent) => void;
  /** Attach to the error banner so it can take focus when no input is at fault. */
  bannerRef: RefObject<HTMLDivElement>;
}

/** Strings from the server that are codes ("capacity", "sandbox") rather than sentences become the message. */
function readable(fields: Record<string, string>, message: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = /\s/.test(v) ? v : message;
  return out;
}

const BLOCKING = new Set(["sold_out", "offer_expired", "not_found"]);

export function useCheckout({ baseCart, validate, onError }: Options): Checkout {
  const navigate = useNavigate();
  const formId = useId();
  const [contact, setContact] = useState<GuestInput>({ name: "", email: "", phone: "" });
  const [payment, setPayment] = useState<PaymentValue>(emptyPayment);
  const [promo, setPromo] = useState<PromoState>({ input: "", applied: "" });
  const [points, setPointsState] = useState(0);
  const [pointsError, setPointsError] = useState<string | undefined>();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const bannerRef = useRef<HTMLDivElement>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const email = EMAIL.test(contact.email.trim()) ? contact.email.trim().toLowerCase() : undefined;

  const withExtras = useCallback(
    (cart: Cart): Cart => ({
      ...cart,
      ...(promo.applied ? { promoCode: promo.applied } : {}),
      ...(points > 0 ? { redeemPoints: points } : {}),
      ...(email ? { email } : {}),
    }),
    [promo.applied, points, email],
  );
  const quoteCart = useMemo(() => (baseCart ? withExtras(baseCart) : null), [baseCart, withExtras]);
  const quote = useQuote(quoteCart);

  const setPoints = useCallback((n: number) => {
    setPointsState(n);
    setPointsError(undefined);
  }, []);

  // The server refused the code or the points: show why beside the input and price without them.
  const quoteError = quote.error;
  useEffect(() => {
    if (!quoteError) return;
    if (quoteError.fields.promoCode) setPromo((p) => ({ ...p, applied: "", error: quoteError.message }));
    if (quoteError.fields.redeemPoints) {
      setPointsState(0);
      setPointsError(quoteError.message);
    }
  }, [quoteError]);

  // After a failed submit, move focus to the first input at fault, or to the banner.
  useEffect(() => {
    if (!tick) return;
    const form = document.getElementById(formId);
    const bad = form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]');
    if (bad) {
      bad.scrollIntoView({ block: "center", behavior: "auto" });
      bad.focus({ preventScroll: true });
    } else {
      bannerRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
      bannerRef.current?.focus({ preventScroll: true });
    }
  }, [tick, formId]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !baseCart) return;
    const local: Record<string, string> = {};
    if (contact.name.trim().length < 2) local.name = "Enter your full name";
    if (!email) local.email = "Enter a valid email address";
    Object.assign(local, validate?.() ?? {}, checkPayment(payment));
    if (Object.keys(local).length) {
      setFields(local);
      setError(null);
      setTick((n) => n + 1);
      return;
    }
    setFields({});
    setError(null);
    setBusy(true);
    const guest: GuestInput = { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() };
    api
      .checkout({ ...withExtras(baseCart), ...guest, payment: toPaymentInput(payment) })
      .then((booking) => navigate(`/booking/${booking.reference}`, { replace: true, state: { booking } }))
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : new ApiError("Something went wrong. Please try again.", 0, "error");
        const shown = readable(apiErr.fields, apiErr.message);
        if (apiErr.code === "payment_declined") shown.cardNumber = apiErr.message;
        if (shown.promoCode) setPromo((p) => ({ ...p, applied: "", error: shown.promoCode }));
        if (shown.redeemPoints) {
          setPointsState(0);
          setPointsError(shown.redeemPoints);
        }
        setFields(shown);
        setError(apiErr);
        onErrorRef.current?.(apiErr);
        setBusy(false);
        setTick((n) => n + 1);
      });
  };

  const blocked = !!quote.error && BLOCKING.has(quote.error.code);

  return { formId, contact, setContact, payment, setPayment, promo, setPromo, points, setPoints, pointsError, quote, fields, setFields, error, busy, blocked, submit, bannerRef };
}
