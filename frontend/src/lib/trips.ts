/** Booking references a signed-in user has kept, stored per account in this browser. */
export interface SavedTrip {
  reference: string;
  email: string;
}

const key = (userId: number) => `pasaje:trips:${userId}`;

export function loadTrips(userId: number): SavedTrip[] {
  try {
    const raw = localStorage.getItem(key(userId));
    const list = raw ? (JSON.parse(raw) as SavedTrip[]) : [];
    return Array.isArray(list) ? list.filter((t) => t && typeof t.reference === "string" && typeof t.email === "string") : [];
  } catch {
    return [];
  }
}

export function saveTrip(userId: number, trip: SavedTrip): void {
  try {
    const ref = trip.reference.toUpperCase();
    const rest = loadTrips(userId).filter((t) => t.reference.toUpperCase() !== ref);
    localStorage.setItem(key(userId), JSON.stringify([{ reference: ref, email: trip.email.toLowerCase() }, ...rest].slice(0, 50)));
  } catch {
    /* storage can be unavailable; the booking still exists and can be looked up */
  }
}

export function removeTrip(userId: number, reference: string): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(loadTrips(userId).filter((t) => t.reference.toUpperCase() !== reference.toUpperCase())));
  } catch {
    /* ignore */
  }
}
