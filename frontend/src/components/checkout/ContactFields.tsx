import { useEffect, useId } from "react";
import type { GuestInput } from "../../api/types";
import { useAuth } from "../../context/AuthContext";
import { Field } from "../ui";

interface Props {
  value: GuestInput;
  onChange: (next: GuestInput) => void;
  errors: Record<string, string>;
  /** Heading text; the default suits a booking where nobody is named individually. */
  title?: string;
}

/** Contact name, email and phone. Prefilled from the signed-in account when the fields are still empty. */
export function ContactFields({ value, onChange, errors, title = "Contact" }: Props) {
  const uid = useId();
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    if (!value.name && !value.email) onChange({ ...value, name: user.name, email: user.email });
    // Only when the account arrives; later edits belong to the traveller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <section className="stock ck-section" aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} className="ck-h">
        {title}
      </h2>
      <p className="muted">Your confirmation is sent here, and you use this email to find the booking later.</p>
      <div className="ck-grid-2">
        <Field id={`${uid}-name`} label="Full name" error={errors.name}>
          {(a) => <input {...a} name="name" type="text" autoComplete="name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />}
        </Field>
        <Field id={`${uid}-email`} label="Email" error={errors.email}>
          {(a) => <input {...a} name="email" type="email" autoComplete="email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} />}
        </Field>
        <Field id={`${uid}-phone`} label="Phone (optional)" error={errors.phone}>
          {(a) => <input {...a} name="phone" type="tel" autoComplete="tel" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />}
        </Field>
      </div>
    </section>
  );
}
