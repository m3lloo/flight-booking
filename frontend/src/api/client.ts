import type {
  Booking,
  FlightOffer,
  FlightQuery,
  GuestInput,
  HotelOffer,
  HotelQuery,
  SearchResult,
  User,
} from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(method !== "GET" ? { "Content-Type": "application/json", "X-Requested-With": "pasaje" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0, "network");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = body?.error;
    throw new ApiError(e?.message ?? "Something went wrong", res.status, e?.code ?? "error", e?.fields ?? {});
  }
  return body as T;
}

const post = <T>(path: string, data: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(data) });

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

export const api = {
  searchFlights: (q: FlightQuery, signal?: AbortSignal) =>
    request<SearchResult<FlightOffer, FlightQuery>>(`/api/flights/search?${qs({ ...q })}`, { signal }),
  searchHotels: (q: Omit<HotelQuery, "nights">, signal?: AbortSignal) =>
    request<SearchResult<HotelOffer, HotelQuery>>(`/api/hotels/search?${qs({ ...q })}`, { signal }),
  bookFlight: (d: GuestInput & { searchId: string; offerId: string; passengers: number }) =>
    post<Booking>("/api/flights/book", d),
  bookHotel: (
    d: GuestInput & { searchId: string; offerId: string; guests: number; checkIn: string; checkOut: string },
  ) => post<Booking>("/api/hotels/book", d),
  booking: (reference: string) => request<Booking>(`/api/bookings/${encodeURIComponent(reference)}`),
  lookup: (reference: string, email: string) => post<Booking>("/api/bookings/lookup", { reference, email }),
  me: () => request<{ user: User | null }>("/api/auth/me"),
  login: (email: string, password: string) => post<{ user: User }>("/api/auth/login", { email, password }),
  signup: (name: string, email: string, password: string) =>
    post<{ user: User }>("/api/auth/signup", { name, email, password }),
  logout: () => post<{ user: null }>("/api/auth/logout", {}),
};
