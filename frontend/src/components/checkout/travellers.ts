import type { TravellerInput } from "../../api/types";
import { todayISO } from "../../lib/format";

const PASSPORT = /^[A-Z0-9]{5,30}$/;

/** Field errors keyed like the server's (`traveller0.fullName`). Empty when the travellers are ready to send. */
export function travellerErrors(travellers: TravellerInput[]): Record<string, string> {
  const out: Record<string, string> = {};
  const today = todayISO();
  travellers.forEach((t, i) => {
    if (t.fullName.trim().length < 2) out[`traveller${i}.fullName`] = "Enter the name as it appears on the passport";
    if (t.dateOfBirth && (t.dateOfBirth > today || t.dateOfBirth < "1900-01-01")) out[`traveller${i}.dateOfBirth`] = "Enter a valid date of birth";
    const passport = (t.passportNo ?? "").trim().toUpperCase().replace(/\s/g, "");
    if (passport && !PASSPORT.test(passport)) out[`traveller${i}.passportNo`] = "Passport numbers use 5 to 30 letters and digits";
  });
  return out;
}

/** The API payload: trimmed, with empty optional fields left out. */
export function cleanTravellers(travellers: TravellerInput[]): TravellerInput[] {
  return travellers.map((t) => ({
    fullName: t.fullName.trim(),
    ...(t.dateOfBirth ? { dateOfBirth: t.dateOfBirth } : {}),
    ...(t.passportNo?.trim() ? { passportNo: t.passportNo.trim() } : {}),
    ...(t.nationality?.trim() ? { nationality: t.nationality.trim() } : {}),
  }));
}

/** "YYYY-MM-DD" plus whole days, without time zone surprises. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
