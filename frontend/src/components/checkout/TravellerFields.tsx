import { useId } from "react";
import type { TravellerInput } from "../../api/types";
import { todayISO } from "../../lib/format";
import { Field } from "../ui";

interface Props {
  travellers: TravellerInput[];
  onChange: (index: number, next: TravellerInput) => void;
  errors: Record<string, string>;
}

/** One block per passenger. Only the name is required. Server errors arrive as `traveller0.fullName`. */
export function TravellerFields({ travellers, onChange, errors }: Props) {
  const uid = useId();
  const today = todayISO();
  return (
    <section className="stock ck-section" aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} className="ck-h">
        Travellers
      </h2>
      <p className="muted">Enter each name as it appears on the passport. Date of birth, passport and nationality are optional now.</p>
      {errors.travellers ? <p className="field-note ck-error-note">{errors.travellers}</p> : null}
      {travellers.map((t, i) => {
        const set = (patch: Partial<TravellerInput>) => onChange(i, { ...t, ...patch });
        const id = `${uid}-${i}`;
        return (
          <fieldset key={i} className="ck-traveller">
            <legend>{i === 0 ? "Traveller 1 (lead)" : `Traveller ${i + 1}`}</legend>
            <div className="ck-grid-2">
              <Field id={`${id}-name`} label="Full name" error={errors[`traveller${i}.fullName`]}>
                {(a) => <input {...a} type="text" autoComplete={i === 0 ? "name" : "off"} value={t.fullName} onChange={(e) => set({ fullName: e.target.value })} />}
              </Field>
              <Field id={`${id}-dob`} label="Date of birth (optional)" error={errors[`traveller${i}.dateOfBirth`]}>
                {(a) => <input {...a} type="date" max={today} autoComplete={i === 0 ? "bday" : "off"} value={t.dateOfBirth ?? ""} onChange={(e) => set({ dateOfBirth: e.target.value })} />}
              </Field>
              <Field id={`${id}-passport`} label="Passport number (optional)" error={errors[`traveller${i}.passportNo`]}>
                {(a) => <input {...a} type="text" autoComplete="off" autoCapitalize="characters" value={t.passportNo ?? ""} onChange={(e) => set({ passportNo: e.target.value })} />}
              </Field>
              <Field id={`${id}-nat`} label="Nationality (optional)" error={errors[`traveller${i}.nationality`]}>
                {(a) => <input {...a} type="text" autoComplete="country-name" value={t.nationality ?? ""} onChange={(e) => set({ nationality: e.target.value })} />}
              </Field>
            </div>
          </fieldset>
        );
      })}
    </section>
  );
}
