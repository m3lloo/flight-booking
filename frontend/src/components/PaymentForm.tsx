import { useEffect, useId, useState } from "react";
import { api } from "../api/client";
import type { Meta, PaymentInput, PaymentMethod } from "../api/types";
import { Field } from "./ui";

export interface PaymentValue {
  method: PaymentMethod;
  number: string;
  expiry: string;
  cvc: string;
  name: string;
}

export const emptyPayment: PaymentValue = { method: "card", number: "", expiry: "", cvc: "", name: "" };

/** The API payload. The card number and CVC go to the server once and are never stored there. */
export function toPaymentInput(v: PaymentValue): PaymentInput {
  if (v.method !== "card") return { method: v.method };
  return { method: "card", card: { number: v.number, expiry: v.expiry, cvc: v.cvc, name: v.name } };
}

/** Client-side checks, so obvious slips do not cost a round trip. Returns field errors by API key. */
export function checkPayment(v: PaymentValue): Record<string, string> {
  if (v.method !== "card") return {};
  const errors: Record<string, string> = {};
  const digits = v.number.replace(/\D/g, "");
  if (digits.length < 13) errors.cardNumber = "Enter the card number";
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(v.expiry)) errors.cardExpiry = "Use MM/YY";
  if (!/^\d{3,4}$/.test(v.cvc)) errors.cardCvc = "3 or 4 digits";
  return errors;
}

const groupCard = (raw: string) => raw.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
const formatExpiry = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

interface Props {
  value: PaymentValue;
  onChange: (next: PaymentValue) => void;
  /** Offer "Pay later" (the booking is held, then released if unpaid). Off when paying an existing hold. */
  allowLater?: boolean;
  /** Server or client errors: paymentMethod, cardNumber, cardExpiry, cardCvc. */
  errors?: Record<string, string>;
}

const LABELS: Record<PaymentMethod, { title: string; note: string }> = {
  card: { title: "Card", note: "Visa, Mastercard or Amex" },
  gcash: { title: "GCash", note: "Pay from your wallet" },
  maya: { title: "Maya", note: "Pay from your wallet" },
  later: { title: "Pay later", note: "We hold it for you, then release it" },
};

export function PaymentForm({ value, onChange, allowLater = true, errors = {} }: Props) {
  const uid = useId();
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    api.meta().then(setMeta).catch(() => undefined);
  }, []);

  const methods = (["card", "gcash", "maya", ...(allowLater ? (["later"] as const) : [])] as PaymentMethod[]).filter(
    (m) => !meta || meta.payment.methods.includes(m),
  );
  const set = (patch: Partial<PaymentValue>) => onChange({ ...value, ...patch });
  const sandbox = !meta || meta.payment.mode === "sandbox";

  return (
    <fieldset className="pay">
      <legend>Payment</legend>
      <div className="pay-methods" role="radiogroup" aria-label="Payment method">
        {methods.map((m) => (
          <label key={m} className={`pay-method ${value.method === m ? "is-on" : ""}`}>
            <input type="radio" name={`${uid}-method`} value={m} checked={value.method === m} onChange={() => set({ method: m })} />
            <span className="pay-method-title">{LABELS[m].title}</span>
            <span className="pay-method-note">{LABELS[m].note}</span>
          </label>
        ))}
      </div>
      {errors.paymentMethod ? <p className="field-note pay-error">{errors.paymentMethod}</p> : null}

      {value.method === "card" ? (
        <div className="pay-card">
          <Field id={`${uid}-number`} label="Card number" error={errors.cardNumber}>
            {(a) => (
              <input
                {...a}
                type="text"
                inputMode="numeric"
                autoComplete="cc-number"
                placeholder="4242 4242 4242 4242"
                value={value.number}
                onChange={(e) => set({ number: groupCard(e.target.value) })}
              />
            )}
          </Field>
          <div className="pay-card-row">
            <Field id={`${uid}-expiry`} label="Expiry" error={errors.cardExpiry}>
              {(a) => (
                <input {...a} type="text" inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" value={value.expiry} onChange={(e) => set({ expiry: formatExpiry(e.target.value) })} />
              )}
            </Field>
            <Field id={`${uid}-cvc`} label="Security code" error={errors.cardCvc}>
              {(a) => (
                <input {...a} type="text" inputMode="numeric" autoComplete="cc-csc" placeholder="123" maxLength={4} value={value.cvc} onChange={(e) => set({ cvc: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
              )}
            </Field>
          </div>
          <Field id={`${uid}-holder`} label="Name on card (optional)">
            {(a) => <input {...a} type="text" autoComplete="cc-name" value={value.name} onChange={(e) => set({ name: e.target.value })} />}
          </Field>
        </div>
      ) : null}

      {value.method === "gcash" || value.method === "maya" ? (
        <p className="pay-note">{sandbox ? "Sandbox: the wallet payment is approved straight away." : "You will confirm the payment in your wallet app."}</p>
      ) : null}
      {value.method === "later" ? (
        <p className="pay-note">
          Your booking is held for {meta?.pendingHoldHours ?? 24} hours. Pay from the booking page before then, or the hold is released.
        </p>
      ) : null}

      {sandbox && value.method === "card" ? (
        <div className="pay-sandbox">
          <p>
            <strong>Sandbox.</strong> No real charge is made and real cards are refused. Use a test card:
          </p>
          <ul>
            {(meta?.payment.testCards ?? [{ number: "4242 4242 4242 4242", result: "Approved (Visa)" }]).map((c) => (
              <li key={c.number}>
                <button type="button" className="pay-fill" onClick={() => set({ method: "card", number: c.number, expiry: "12/34", cvc: "123" })}>
                  <span className="num">{c.number}</span>
                  <span className="muted">{c.result}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </fieldset>
  );
}
