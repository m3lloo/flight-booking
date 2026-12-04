import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import type { Booking } from "../../api/types";

export interface BookingRouteState {
  booking?: Booking;
  email?: string;
}

export type BookingPhase = "loading" | "ready" | "proof" | "error";

/**
 * Finds a booking by reference: route state first, then the session or account, then an email
 * proof. The email, once known, is sent with every later action.
 */
export function useBooking(reference: string) {
  const state = useLocation().state as BookingRouteState | null;
  const passed = state?.booking && state.booking.reference.toUpperCase() === reference.toUpperCase() ? state.booking : null;
  const [booking, setBooking] = useState<Booking | null>(passed);
  const [email, setEmail] = useState<string | undefined>(state?.email || undefined);
  const [phase, setPhase] = useState<BookingPhase>(passed ? "ready" : "loading");
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const emailRef = useRef(email);
  emailRef.current = email;
  const hadBooking = useRef(Boolean(passed));
  hadBooking.current = Boolean(booking);

  useEffect(() => {
    let live = true;
    const proof = emailRef.current;
    (proof ? api.lookup(reference, proof) : api.booking(reference))
      .then((b) => {
        if (!live) return;
        setBooking(b);
        setPhase("ready");
      })
      .catch((e: unknown) => {
        if (!live) return;
        // A passed booking stays on screen if the refresh fails.
        if (hadBooking.current) return;
        const err = e instanceof ApiError ? e : new ApiError("Something went wrong", 0, "error");
        setError(err);
        setPhase(err.status === 404 || err.status === 401 || err.status === 403 ? "proof" : "error");
      });
    return () => {
      live = false;
    };
  }, [reference, attempt]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const retry = useCallback(() => {
    setPhase("loading");
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  /** Asks the server to match the email; on success remembers it as proof. Throws ApiError. */
  const prove = useCallback(
    async (value: string) => {
      const b = await api.lookup(reference, value.trim());
      setEmail(value.trim());
      setBooking(b);
      setPhase("ready");
    },
    [reference],
  );

  const proof = useMemo<{ email?: string }>(() => (email ? { email } : {}), [email]);
  const fresh = Boolean(passed && !state?.email);
  return { booking, setBooking, email, proof, phase, error, retry, refresh, prove, fresh };
}
