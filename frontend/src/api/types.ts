// Mirrors the Flask API (backend/app/api/*, backend/app/services/serialize.py). Money is PHP unless a
// field says otherwise; dates are "YYYY-MM-DD"; times are local wall-clock ISO strings with no zone.

export type Cabin = "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" | "FIRST";
export type Leg = "out" | "ret";
export type BookingKind = "flight" | "hotel" | "bundle" | "car" | "tour";
export type RoomTypeKey = "standard" | "deluxe" | "suite";

// ── Offers ───────────────────────────────────────────────

export interface FlightOffer {
  id: string;
  kind: "flight";
  leg: Leg;
  source: "amadeus" | "inventory";
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number | null;
  stops: number;
  price: number;
  currency: string;
  cabin: string;
  seatsAvailable: number | null;
}

export interface RoomType {
  key: RoomTypeKey;
  name: string;
  blurb: string;
  capacity: number;
  multiplier: number;
  pricePerNight: number;
}

export interface HotelOffer {
  id: string;
  kind: "hotel";
  source: "amadeus" | "inventory";
  /** Database id, or null for a live offer nobody has booked yet. Used for reviews. */
  hotelId: number | null;
  name: string;
  city: string;
  country: string;
  stars: number;
  pricePerNight: number;
  currency: string;
  description: string;
  amenities: string[];
  roomsAvailable: number | null;
  rating: number | null;
  reviewCount: number;
  roomTypes: RoomType[];
}

export interface CarOffer {
  id: string;
  kind: "car";
  source: "inventory";
  name: string;
  category: string;
  city: string;
  country: string;
  seats: number;
  bags: number;
  transmission: string;
  fuel: string;
  pricePerDay: number;
  days: number;
  total: number;
  currency: string;
  features: string[];
  description: string;
  unitsLeft: number;
}

export interface TourOffer {
  id: string;
  kind: "tour";
  source: "inventory";
  name: string;
  city: string;
  country: string;
  category: string;
  durationHours: number;
  meetingPoint: string | null;
  pricePerPerson: number;
  participants: number;
  total: number;
  currency: string;
  description: string;
  highlights: string[];
  languages: string[];
  spotsLeft: number;
}

// ── Search queries and results ───────────────────────────

export interface FlightQuery {
  origin: string;
  destination: string;
  date: string;
  /** Present for a round trip. */
  returnDate?: string | null;
  passengers: number;
  cabin: Cabin;
}

export interface HotelQuery {
  city: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  nights: number;
}

export interface CarQuery {
  city: string;
  pickupDate: string;
  dropoffDate: string;
  days: number;
}

export interface TourQuery {
  city: string;
  date: string;
  participants: number;
}

export interface SearchResult<O, Q> {
  searchId: string;
  offers: O[];
  notice: string | null;
  query: Q;
}

/** Flight searches also return the return-leg offers when a returnDate was sent. */
export interface FlightSearchResult extends SearchResult<FlightOffer, FlightQuery> {
  returnOffers: FlightOffer[] | null;
}

// ── Catalogue ────────────────────────────────────────────

export type AddOnCategory = "meal" | "baggage" | "comfort" | "insurance" | "transfer" | "hotel" | "car" | "tour";
export type AddOnPer = "item" | "traveller" | "night" | "guest_night" | "day";

export interface AddOn {
  code: string;
  category: AddOnCategory;
  name: string;
  description: string;
  price: number;
  per: AddOnPer;
  appliesTo: Array<"flight" | "hotel" | "car" | "tour">;
  maxQty: number;
}

export interface Meta {
  currency: "PHP";
  fxRates: Record<string, number>;
  roomTypes: Record<RoomTypeKey, { name: string; capacity: number; multiplier: number; blurb: string }>;
  bundleDiscount: number;
  pointValue: number;
  pointsPerPesos: number;
  maxRedeemShare: number;
  pendingHoldHours: number;
  loyaltyTiers: Array<{ name: string; points: number; multiplier: number }>;
  payment: { mode: string; methods: PaymentMethod[]; testCards: Array<{ number: string; result: string }> };
  checkIn: { opensHours: number; closesHours: number };
}

export interface SeatInfo {
  code: string;
  row: number;
  letter: string;
  position: "window" | "aisle" | "middle";
  zone: "legroom" | "standard";
  price: number;
  taken: boolean;
}

export interface SeatMap {
  rows: number;
  letters: string[];
  aisleAfter: string;
  seats: SeatInfo[];
}

// ── Cart, quote and checkout ─────────────────────────────

export interface TravellerInput {
  fullName: string;
  dateOfBirth?: string;
  passportNo?: string;
  nationality?: string;
}

export interface SeatChoice {
  leg: Leg;
  passengerIndex: number;
  seat: string;
}

export interface ExtraChoice {
  code: string;
  quantity?: number;
  /** Meals, baggage and comfort extras are per traveller and per flight: both are required. */
  passengerIndex?: number;
  leg?: Leg;
  /** Transfers only: address, flightNumber, time, direction ("arrival" | "departure"). */
  details?: Record<string, string>;
}

export interface FlightCart {
  searchId: string;
  offerId: string;
  returnOfferId?: string;
  passengers: number;
  travellers?: TravellerInput[];
  seats?: SeatChoice[];
}

export interface HotelCart {
  searchId: string;
  offerId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms?: number;
  roomType?: RoomTypeKey;
}

export interface CarCart {
  searchId: string;
  offerId: string;
  pickupDate: string;
  dropoffDate: string;
}

export interface TourCart {
  searchId: string;
  offerId: string;
  date: string;
  participants: number;
}

/** Either one product, or a flight plus a stay (a bundle). Cars and tours are booked on their own. */
export interface Cart {
  flight?: FlightCart;
  hotel?: HotelCart;
  car?: CarCart;
  tour?: TourCart;
  extras?: ExtraChoice[];
  promoCode?: string;
  redeemPoints?: number;
  /** Optional on a quote; lets the server apply the per-email promo limit for signed-out guests. */
  email?: string;
}

export type PaymentMethod = "card" | "gcash" | "maya" | "later";

export interface PaymentInput {
  method: PaymentMethod;
  card?: { number: string; expiry: string; cvc: string; name?: string };
}

export interface QuoteLine {
  key: string;
  kind: "flight" | "hotel" | "car" | "tour" | "extra" | "seat" | "discount" | "points";
  component: "flight" | "hotel" | "car" | "tour" | "all";
  category?: string;
  code?: string;
  label: string;
  quantity: number;
  unitPrice: number;
  /** Negative for discounts and points. */
  amount: number;
  passengerIndex?: number | null;
  leg?: Leg | null;
  details?: Record<string, string>;
}

export interface Quote {
  currency: "PHP";
  type: BookingKind;
  lines: QuoteLine[];
  subtotal: number;
  coreTotal: number;
  discount: number;
  promo: { code: string; description: string; discount: number } | null;
  pointsRedeemed: number;
  pointsValue: number;
  maxRedeemablePoints: number;
  maxRedeemShare: number;
  total: number;
  earnPoints: number;
}

export interface GuestInput {
  name: string;
  email: string;
  phone: string;
}

export type CheckoutRequest = Cart & GuestInput & { payment: PaymentInput };

// ── Bookings ─────────────────────────────────────────────

export type BookingStatus = "pending" | "confirmed" | "cancelled" | "expired";
export type PaymentStatus = "unpaid" | "pending" | "paid" | "refunded" | "partially_refunded" | "failed";

export interface FlightItem {
  id: number;
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  departureTime: string;
  arrivalTime: string;
  cabin: string;
}

export interface HotelItem {
  id: number;
  name: string;
  city: string;
  country: string;
  stars: number;
}

export interface CarItem {
  id: number;
  name: string;
  category: string;
  city: string;
  country: string;
  seats: number;
  bags: number;
  transmission: string;
  fuel: string;
}

export interface TourItem {
  id: number;
  name: string;
  city: string;
  country: string;
  category: string;
  durationHours: number;
  meetingPoint: string | null;
}

export interface BookingPayment {
  /** "legacy" marks a booking made before payments were recorded. */
  method: PaymentMethod | "legacy";
  status: "pending" | "paid" | "failed" | "refunded" | "partially_refunded";
  amount: number;
  currency: string;
  cardBrand: string | null;
  cardLast4: string | null;
  providerRef: string | null;
  refundedAmount: number;
  paidAt: string | null;
}

export interface BookingTraveller {
  position: number;
  fullName: string;
  dateOfBirth?: string | null;
  passportNo?: string | null;
  nationality?: string | null;
}

export interface BookingExtra {
  code: string;
  category: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  passengerIndex: number | null;
  leg: Leg | null;
  details: Record<string, string>;
}

export interface CheckInLeg {
  leg: Leg;
  flightId: number;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  opensAt: string;
  closesAt: string;
  open: boolean;
  done: boolean;
}

export interface BoardingPassInfo {
  leg: Leg;
  passengerIndex: number;
  passenger: string;
  seat: string;
  gate: string;
  boardingGroup: number;
  boardingTime: string;
}

export interface CancellationQuote {
  allowed: boolean;
  /** Pesos that would be refunded now. */
  amount: number;
  percent: number;
  /** Pesos kept as a cancellation charge. */
  fee: number;
  reason: string;
}

export interface Booking {
  reference: string;
  type: BookingKind;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  /** Travellers for a flight, guests for a stay, participants for a tour, 1 for a car. */
  passengers: number;
  rooms: number;
  roomType: RoomTypeKey | null;
  /** Stay check-in, car pick-up, or tour date. */
  checkIn: string | null;
  /** Stay check-out, or car drop-off. */
  checkOut: string | null;
  currency: string;
  totalPrice: number;
  createdAt: string | null;
  /** The main product: the flight for flights and bundles, otherwise the hotel, car or tour. */
  item: (Partial<FlightItem> & Partial<HotelItem> & Partial<CarItem> & Partial<TourItem>) | null;
  returnItem: FlightItem | null;
  /** The stay of a bundle. */
  hotel: HotelItem | null;
  // Present on single-booking reads (not on admin lists):
  subtotal?: number;
  discountTotal?: number;
  promoCode?: string | null;
  pointsRedeemed?: number;
  pointsValue?: number;
  paymentDue?: string | null;
  refundAmount?: number;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  travellers?: BookingTraveller[];
  extras?: BookingExtra[];
  seats?: Array<{ leg: Leg; passengerIndex: number; seat: string; price: number }>;
  lines?: QuoteLine[];
  payments?: BookingPayment[];
  checkInLegs?: CheckInLeg[];
  boardingPasses?: BoardingPassInfo[];
  cancellation?: CancellationQuote;
  actions?: {
    canCancel: boolean;
    canPay: boolean;
    canCheckIn: boolean;
    canReview: boolean;
    hasReview: boolean;
  };
}

// ── Account ──────────────────────────────────────────────

export interface User {
  id: number;
  email: string;
  name: string;
  isAdmin: boolean;
}

export interface LoyaltySummary {
  balance: number;
  balanceValue: number;
  lifetime: number;
  tier: string;
  earnMultiplier: number;
  nextTier: { name: string; pointsNeeded: number } | null;
  pointValue: number;
  history: Array<{ points: number; kind: string; note: string; createdAt: string | null }>;
}

export type SearchKind = "flight" | "hotel" | "car" | "tour";

export interface SavedSearch {
  id: number;
  kind: SearchKind;
  label: string;
  /** Query-string fields for the matching results page. */
  params: Record<string, string>;
  createdAt: string | null;
}

export interface PriceAlert {
  id: number;
  kind: "flight" | "hotel";
  label: string;
  params: Record<string, string>;
  targetPrice: number;
  lastPrice: number | null;
  lastCheckedAt: string | null;
  notifiedAt: string | null;
  active: boolean;
}

export interface ReviewItem {
  id: number;
  author: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string | null;
}

export interface ReviewSummary {
  hotelId: number;
  name: string;
  rating: number | null;
  count: number;
  distribution: Record<"5" | "4" | "3" | "2" | "1", number>;
  reviews: ReviewItem[];
}

// ── Admin ────────────────────────────────────────────────

export type AdminFieldType = "text" | "textarea" | "int" | "float" | "bool" | "select" | "datetime" | "date";

export interface AdminField {
  /** The JSON key, camelCase. */
  name: string;
  key: string;
  type: AdminFieldType;
  label: string;
  required?: boolean;
  readonly?: boolean;
  list?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  maxLen?: number;
  hint?: string;
  unique?: boolean;
  default?: string;
}

export interface AdminResourceSpec {
  label: string;
  canCreate: boolean;
  canDelete: boolean;
  fields: AdminField[];
}

export type AdminSchema = Record<string, AdminResourceSpec>;

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** A row of a generic admin resource: its fields by key, plus id and a display title. */
export type AdminRow = { id: number; _title: string } & Record<string, string | number | boolean | null>;

export interface AdminStats {
  days: number;
  revenue: number;
  bookings: number;
  confirmed: number;
  cancelled: number;
  pending: number;
  averageOrder: number;
  refunded: number;
  bookingsToday: number;
  newUsers: number;
  pointsOutstanding: number;
  emailFailures: number;
  series: Array<{ date: string; revenue: number; bookings: number }>;
  byType: Array<{ type: BookingKind; count: number; revenue: number }>;
  topRoutes: Array<{ label: string; count: number }>;
  topHotels: Array<{ label: string; count: number }>;
  topPromos: Array<{ label: string; count: number }>;
}

export type AdminBooking = Booking & { id: number; userId: number | null };
