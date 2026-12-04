import type {
  AddOn,
  AdminBooking,
  AdminPage,
  AdminRow,
  AdminSchema,
  AdminStats,
  Booking,
  CancellationQuote,
  Cart,
  CarOffer,
  CarQuery,
  CheckoutRequest,
  FlightQuery,
  FlightSearchResult,
  HotelOffer,
  HotelQuery,
  LoyaltySummary,
  Meta,
  PaymentInput,
  PriceAlert,
  Quote,
  ReviewSummary,
  SavedSearch,
  SearchKind,
  SearchResult,
  SeatMap,
  TourOffer,
  TourQuery,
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

const headersFor = (method: string, extra?: HeadersInit): HeadersInit => ({
  Accept: "application/json",
  ...(method !== "GET" ? { "Content-Type": "application/json", "X-Requested-With": "pasaje" } : {}),
  ...extra,
});

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, { ...init, credentials: "same-origin", headers: headersFor(init.method ?? "GET", init.headers) });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0, "network");
  }
}

async function fail(res: Response): Promise<never> {
  const body = await res.json().catch(() => null);
  const e = body?.error;
  throw new ApiError(e?.message ?? "Something went wrong", res.status, e?.code ?? "error", e?.fields ?? {});
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await send(path, init);
  if (!res.ok) return fail(res);
  return (await res.json().catch(() => null)) as T;
}

const post = <T>(path: string, data: unknown = {}) => request<T>(path, { method: "POST", body: JSON.stringify(data) });
const patch = <T>(path: string, data: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(data) });
const put = <T>(path: string, data: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(data) });
const del = <T>(path: string) => request<T>(path, { method: "DELETE" });

const qs = (params: Record<string, string | number | null | undefined>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();

/** POSTs and returns a file (PDF). Errors come back as the usual ApiError. */
async function download(path: string, data: unknown = {}): Promise<Blob> {
  const res = await send(path, { method: "POST", body: JSON.stringify(data), headers: { Accept: "application/pdf" } });
  if (!res.ok) return fail(res);
  return res.blob();
}

/** Saves a Blob through a temporary link. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `email` proves ownership when the booking was not made in this browser or account. */
type Proof = { email?: string };

export const api = {
  // Search
  searchFlights: (q: FlightQuery, signal?: AbortSignal) =>
    request<FlightSearchResult>(`/api/flights/search?${qs({ ...q })}`, { signal }),
  searchHotels: (q: Omit<HotelQuery, "nights">, signal?: AbortSignal) =>
    request<SearchResult<HotelOffer, HotelQuery>>(`/api/hotels/search?${qs({ ...q })}`, { signal }),
  searchCars: (q: Omit<CarQuery, "days">, signal?: AbortSignal) =>
    request<SearchResult<CarOffer, CarQuery>>(`/api/cars/search?${qs({ ...q })}`, { signal }),
  searchTours: (q: TourQuery, signal?: AbortSignal) =>
    request<SearchResult<TourOffer, TourQuery>>(`/api/tours/search?${qs({ ...q })}`, { signal }),
  seatMap: (searchId: string, offerId: string, signal?: AbortSignal) =>
    request<SeatMap>(`/api/flights/seatmap?${qs({ searchId, offerId })}`, { signal }),
  hotelReviews: (hotelId: number, limit = 20) => request<ReviewSummary>(`/api/hotels/${hotelId}/reviews?limit=${limit}`),

  // Catalogue
  addons: () => request<{ addons: AddOn[] }>("/api/addons"),
  meta: () => request<Meta>("/api/meta"),
  validatePromo: (code: string, type: string, amount: number, email?: string) =>
    post<{ code: string; description: string; discount: number }>("/api/promos/validate", { code, type, amount, email }),

  // Checkout
  quote: (cart: Cart, signal?: AbortSignal) =>
    request<Quote>("/api/checkout/quote", { method: "POST", body: JSON.stringify(cart), signal }),
  checkout: (req: CheckoutRequest) => post<Booking>("/api/checkout", req),

  // A booking
  booking: (reference: string) => request<Booking>(`/api/bookings/${encodeURIComponent(reference)}`),
  lookup: (reference: string, email: string) => post<Booking>("/api/bookings/lookup", { reference, email }),
  cancelQuote: (reference: string, proof: Proof = {}) =>
    post<CancellationQuote>(`/api/bookings/${encodeURIComponent(reference)}/cancel-quote`, proof),
  cancel: (reference: string, proof: Proof = {}) =>
    post<{ booking: Booking; refund: number }>(`/api/bookings/${encodeURIComponent(reference)}/cancel`, proof),
  pay: (reference: string, payment: PaymentInput, proof: Proof = {}) =>
    post<Booking>(`/api/bookings/${encodeURIComponent(reference)}/pay`, { payment, ...proof }),
  updateBooking: (
    reference: string,
    changes: { phone?: string; travellers?: Array<{ position: number; fullName?: string; passportNo?: string; nationality?: string }> },
    proof: Proof = {},
  ) => patch<Booking>(`/api/bookings/${encodeURIComponent(reference)}`, { ...changes, ...proof }),
  checkIn: (reference: string, leg: "out" | "ret", proof: Proof = {}) =>
    post<Booking>(`/api/bookings/${encodeURIComponent(reference)}/checkin`, { leg, ...proof }),
  ticketPdf: (reference: string, proof: Proof = {}) => download(`/api/bookings/${encodeURIComponent(reference)}/ticket`, proof),
  boardingPassPdf: (reference: string, leg?: "out" | "ret", proof: Proof = {}) =>
    download(`/api/bookings/${encodeURIComponent(reference)}/boarding-pass`, { leg, ...proof }),
  resendEmail: (reference: string, proof: Proof = {}) =>
    post<{ status: "sent" | "failed" | "skipped" }>(`/api/bookings/${encodeURIComponent(reference)}/resend`, proof),
  review: (reference: string, review: { rating: number; title?: string; body?: string }, proof: Proof = {}) =>
    post<{ ok: boolean; booking: Booking }>(`/api/bookings/${encodeURIComponent(reference)}/review`, { ...review, ...proof }),

  // Account
  me: () => request<{ user: User | null }>("/api/auth/me"),
  login: (email: string, password: string) => post<{ user: User }>("/api/auth/login", { email, password }),
  signup: (name: string, email: string, password: string) => post<{ user: User }>("/api/auth/signup", { name, email, password }),
  logout: () => post<{ user: null }>("/api/auth/logout", {}),
  updateProfile: (changes: { name?: string; currentPassword?: string; newPassword?: string }) =>
    patch<{ user: User }>("/api/auth/profile", changes),
  trips: () => request<{ trips: Booking[] }>("/api/account/trips"),
  claim: (reference: string, email: string) => post<Booking>("/api/account/claim", { reference, email }),
  loyalty: () => request<LoyaltySummary>("/api/account/loyalty"),
  savedSearches: () => request<{ searches: SavedSearch[] }>("/api/account/searches"),
  saveSearch: (kind: SearchKind, label: string, params: Record<string, string | number | null | undefined>) =>
    post<SavedSearch>("/api/account/searches", { kind, label, params }),
  deleteSearch: (id: number) => del<{ ok: boolean }>(`/api/account/searches/${id}`),
  alerts: () => request<{ alerts: PriceAlert[] }>("/api/account/alerts"),
  createAlert: (kind: "flight" | "hotel", label: string, targetPrice: number, params: Record<string, string | number | null | undefined>) =>
    post<PriceAlert>("/api/account/alerts", { kind, label, targetPrice, params }),
  checkAlert: (id: number) => post<{ alert: PriceAlert; price: number | null; notified: boolean }>(`/api/account/alerts/${id}/check`),
  updateAlert: (id: number, changes: { active?: boolean; targetPrice?: number }) => patch<PriceAlert>(`/api/account/alerts/${id}`, changes),
  deleteAlert: (id: number) => del<{ ok: boolean }>(`/api/account/alerts/${id}`),

  // Admin (the server answers 401/403 to anyone else)
  admin: {
    schema: () => request<AdminSchema>("/api/admin/schema"),
    stats: (days = 30) => request<AdminStats>(`/api/admin/stats?days=${days}`),
    list: (resource: string, params: { q?: string; page?: number; pageSize?: number } = {}) =>
      request<AdminPage<AdminRow>>(`/api/admin/${resource}?${qs(params)}`),
    create: (resource: string, data: Record<string, unknown>) => post<AdminRow>(`/api/admin/${resource}`, data),
    update: (resource: string, id: number, data: Record<string, unknown>) => put<AdminRow>(`/api/admin/${resource}/${id}`, data),
    remove: (resource: string, id: number) => del<{ ok: boolean }>(`/api/admin/${resource}/${id}`),
    bookings: (params: { q?: string; status?: string; type?: string; payment?: string; page?: number; pageSize?: number } = {}) =>
      request<AdminPage<AdminBooking>>(`/api/admin/bookings?${qs(params)}`),
    booking: (reference: string) => request<Booking>(`/api/admin/bookings/${encodeURIComponent(reference)}`),
    cancelBooking: (reference: string, refundPercent?: number) =>
      post<{ booking: Booking; refund: number }>(`/api/admin/bookings/${encodeURIComponent(reference)}/cancel`, { refundPercent }),
    adjustPoints: (userId: number, points: number, note?: string) =>
      post<LoyaltySummary>(`/api/admin/users/${userId}/points`, { points, note }),
  },
};
