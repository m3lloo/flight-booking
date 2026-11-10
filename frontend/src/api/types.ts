export type Cabin = "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" | "FIRST";

export interface FlightOffer {
  id: string;
  kind: "flight";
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

export interface HotelOffer {
  id: string;
  kind: "hotel";
  source: "amadeus" | "inventory";
  name: string;
  city: string;
  country: string;
  stars: number;
  pricePerNight: number;
  currency: string;
  description: string;
  amenities: string[];
  roomsAvailable: number | null;
}

export interface FlightQuery {
  origin: string;
  destination: string;
  date: string;
  passengers: number;
  cabin: Cabin;
}

export interface HotelQuery {
  city: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  nights: number;
}

export interface SearchResult<O, Q> {
  searchId: string;
  offers: O[];
  notice: string | null;
  query: Q;
}

export interface Booking {
  reference: string;
  type: "flight" | "hotel";
  status: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  passengers: number;
  checkIn: string | null;
  checkOut: string | null;
  totalPrice: number;
  createdAt: string | null;
  item: {
    flightNumber?: string;
    airline?: string;
    origin?: string;
    destination?: string;
    originCity?: string;
    destinationCity?: string;
    departureTime?: string;
    arrivalTime?: string;
    cabin?: string;
    name?: string;
    city?: string;
    country?: string;
    stars?: number;
  } | null;
}

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface GuestInput {
  name: string;
  email: string;
  phone: string;
}
