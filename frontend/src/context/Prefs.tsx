import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";
import { FALLBACK_RATES, formatMoney } from "../lib/format";

export const CURRENCIES = ["PHP", "USD", "SGD", "HKD", "JPY", "KRW", "THB", "MYR", "EUR", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

interface PrefsState {
  /** Currency prices are displayed in. Charges are always made in PHP. */
  currency: Currency;
  setCurrency: (c: Currency) => void;
  rates: Record<string, number>;
}

const Ctx = createContext<PrefsState | null>(null);
const KEY = "pasaje:currency";

function stored(): Currency {
  try {
    const v = localStorage.getItem(KEY) as Currency | null;
    return v && (CURRENCIES as readonly string[]).includes(v) ? v : "PHP";
  } catch {
    return "PHP";
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<Currency>(stored);
  const [rates, setRates] = useState<Record<string, number>>(FALLBACK_RATES);

  useEffect(() => {
    api
      .meta()
      .then((m) => setRates({ ...FALLBACK_RATES, ...m.fxRates }))
      .catch(() => undefined);
  }, []);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyState(c);
    try {
      localStorage.setItem(KEY, c);
    } catch {
      /* the choice just will not survive a reload */
    }
  }, []);

  const value = useMemo(() => ({ currency, setCurrency, rates }), [currency, setCurrency, rates]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePrefs must be used inside <PrefsProvider>");
  return ctx;
}

/**
 * Formats an amount in the traveller's chosen display currency.
 * Use this wherever a price is shown: `const money = useMoney();`. `source` is the currency the
 * amount is held in (PHP everywhere in this app). For the amount actually charged, import `money`
 * from lib/format, which never converts.
 */
export function useMoney(): (amount: number, source?: string) => string {
  const { currency, rates } = usePrefs();
  return useCallback((amount: number, source = "PHP") => formatMoney(amount, currency, rates, source), [currency, rates]);
}
