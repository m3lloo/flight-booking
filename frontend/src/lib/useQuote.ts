import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Cart, Quote } from "../api/types";

export interface QuoteState {
  /** The last quote the server accepted. It stays in place while a new one loads. */
  quote: Quote | null;
  /** The error of the latest request, or null once a request succeeds. */
  error: ApiError | null;
  /** True from a cart change until its quote (or error) arrives. */
  loading: boolean;
}

/**
 * Prices a cart on the server. Changes are debounced, a newer request aborts the older one, and the
 * last good quote stays available while the next is on its way, so the summary never jumps.
 * Pass null while the cart is not ready to be priced.
 */
export function useQuote(cart: Cart | null, delay = 300): QuoteState {
  const [state, setState] = useState<QuoteState>({ quote: null, error: null, loading: cart !== null });
  const key = cart ? JSON.stringify(cart) : null;
  const latest = useRef(cart);
  latest.current = cart;

  useEffect(() => {
    if (key === null) {
      setState((s) => ({ ...s, loading: false }));
      return;
    }
    setState((s) => (s.loading ? s : { ...s, loading: true }));
    const ctl = new AbortController();
    const timer = window.setTimeout(() => {
      const current = latest.current;
      if (!current) return;
      api
        .quote(current, ctl.signal)
        .then((quote) => {
          if (!ctl.signal.aborted) setState({ quote, error: null, loading: false });
        })
        .catch((err: unknown) => {
          if (ctl.signal.aborted) return;
          const error = err instanceof ApiError ? err : new ApiError("Could not price your booking", 0, "error");
          setState((s) => ({ quote: s.quote, error, loading: false }));
        });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      ctl.abort();
    };
  }, [key, delay]);

  return state;
}
