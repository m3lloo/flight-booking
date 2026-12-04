export interface Airport {
  code: string;
  city: string;
}

export const airports: Airport[] = [
  { code: "MNL", city: "Manila" },
  { code: "CEB", city: "Cebu" },
  { code: "DVO", city: "Davao" },
  { code: "SIN", city: "Singapore" },
  { code: "HKG", city: "Hong Kong" },
  { code: "NRT", city: "Tokyo" },
  { code: "KUL", city: "Kuala Lumpur" },
  { code: "BKK", city: "Bangkok" },
];

export const origins = airports.filter((a) => ["MNL", "CEB", "DVO"].includes(a.code));
export const destinations = airports.filter((a) => !["MNL", "CEB", "DVO"].includes(a.code));

export const cityFor = (code: string) => airports.find((a) => a.code === code)?.city ?? code;

/** The cities with stays, cars and tours, for suggestions. */
export const cities: string[] = airports.map((a) => a.city);
