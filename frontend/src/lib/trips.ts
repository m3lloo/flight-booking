/**
 * Bookings used to be kept in this browser. The server now links them to the account, so this
 * file only reads the old store once, so that Account can claim what is in it, and then clears it.
 */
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

export function clearTrips(userId: number): void {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    /* nothing to clear if storage is unavailable */
  }
}
