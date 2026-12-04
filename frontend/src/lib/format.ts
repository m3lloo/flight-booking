const peso = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });

/** The amount in its own currency, never converted. Use `useMoney()` to display in the chosen currency. */
export function money(amount: number, currency = "PHP"): string {
  if (currency === "PHP") return `₱${peso.format(amount)}`;
  return new Intl.NumberFormat("en-PH", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

/** Display-only rates per 1 PHP, used until the API's rates arrive. */
export const FALLBACK_RATES: Record<string, number> = {
  PHP: 1, USD: 0.0172, SGD: 0.0228, HKD: 0.134, JPY: 2.62, KRW: 24.2, THB: 0.6, MYR: 0.08, EUR: 0.0158, AUD: 0.0265,
};

/** Converts `amount` from `source` into `target` using rates per 1 PHP, then formats it. */
export function formatMoney(amount: number, target: string, rates: Record<string, number>, source = "PHP"): string {
  if (target === source) return money(amount, source);
  const from = rates[source] ?? 1;
  const to = rates[target] ?? 1;
  const converted = (amount / from) * to;
  const whole = target === "JPY" || target === "KRW" || Math.abs(converted) >= 1000;
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: target,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: whole ? 0 : 2,
    minimumFractionDigits: whole ? 0 : 2,
  }).format(converted);
}

// Offers carry local wall-clock times with no zone; never let the browser shift them.
const parts = (iso: string) => iso.slice(0, 16);

export function time(iso: string): string {
  const [h, m] = parts(iso).slice(11).split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function day(iso: string, long = false): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString("en-PH", {
    timeZone: "UTC",
    weekday: long ? "long" : "short",
    day: "numeric",
    month: long ? "long" : "short",
    ...(long ? { year: "numeric" } : {}),
  });
}

export function duration(minutes: number | null): string {
  if (minutes == null) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function nightsBetween(a: string, b: string): number {
  return Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export const cabinLabel: Record<string, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium economy",
  BUSINESS: "Business",
  FIRST: "First",
};
