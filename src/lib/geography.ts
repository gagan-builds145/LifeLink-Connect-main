import { INDIA_GEOGRAPHY, type GeographyDistrict, type GeographyState } from "../data/indiaGeography";
import { CITY_COORDS, cityCoords } from "./blood";

export type { GeographyDistrict, GeographyState };

/** All 28 states and 8 Union Territories, centrally defined. */
export const INDIA_STATES: GeographyState[] = INDIA_GEOGRAPHY.states;

const STATE_ALIASES: Record<string, string> = {
  orissa: "Odisha",
  odisa: "Odisha",
  pondicherry: "Puducherry",
  pondichery: "Puducherry",
  uttaranchal: "Uttarakhand",
  uttrakhand: "Uttarakhand",
  chattisgarh: "Chhattisgarh",
  chatisgarh: "Chhattisgarh",
  telengana: "Telangana",
  telangaana: "Telangana",
  "jammu & kashmir": "Jammu and Kashmir",
  "jammu and kashmir": "Jammu and Kashmir",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  "andaman and nicobar islands": "Andaman and Nicobar Islands",
  "dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "dadra & nagar haveli and daman & diu": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  delhi: "Delhi",
  "nct of delhi": "Delhi",
};

/** Common spelling and former-name variants mapped to the central district. */
const DISTRICT_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  bangaluru: "Bengaluru",
  bengalooru: "Bengaluru",
  mysore: "Mysuru",
  mysur: "Mysuru",
  mangalore: "Dakshina Kannada",
  mangaluru: "Dakshina Kannada",
  bombay: "Mumbai",
  madras: "Chennai",
  cochin: "Kochi",
  calcutta: "Kolkata",
  trivandrum: "Thiruvananthapuram",
  baroda: "Vadodara",
  allahabad: "Prayagraj",
  gurgaon: "Gurugram",
};

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ");
}

function compact(value: string): string {
  return normalize(value).replace(/\s+/g, "");
}

export function findState(name: string | null | undefined): GeographyState | null {
  if (!name) return null;
  const key = normalize(name);
  const alias = STATE_ALIASES[key];
  const target = normalize(alias ?? name);
  return (
    INDIA_STATES.find(
      (state) =>
        normalize(state.name) === target ||
        state.code.toLowerCase() === target ||
        compact(state.name) === compact(target),
    ) ?? null
  );
}

/** Normalizes spelling variations before district matching. */
export function findDistrict(
  state: GeographyState,
  districtName: string | null | undefined,
): GeographyDistrict | null {
  if (!districtName) return null;
  const wanted = compact(districtName);
  if (!wanted) return null;
  const canonicalAlias = DISTRICT_ALIASES[wanted];
  const targets = canonicalAlias ? [wanted, compact(canonicalAlias)] : [wanted];
  const matchesVariation = (value: string) => {
    const candidate = compact(value);
    return targets.includes(candidate);
  };
  return (
    state.districts.find(
      (district) =>
        matchesVariation(district.name) ||
        district.aliases.some((alias) => matchesVariation(alias)),
    ) ?? null
  );
}

export function districtsForState(stateName: string | null | undefined): GeographyDistrict[] {
  return findState(stateName)?.districts ?? [];
}

export function pincodesForDistrict(
  stateName: string | null | undefined,
  districtName: string | null | undefined,
): string[] {
  const state = findState(stateName);
  if (!state) return [];
  return findDistrict(state, districtName)?.pincodes ?? [];
}

export function stateCodeFor(name: string | null | undefined): string | null {
  return findState(name)?.code ?? null;
}

export function districtCodeFor(
  stateName: string | null | undefined,
  districtName: string | null | undefined,
): string | null {
  const state = findState(stateName);
  if (!state) return null;
  return findDistrict(state, districtName)?.code ?? null;
}

export type GeographySelectionResult =
  | {
      ok: true;
      state: GeographyState;
      district: GeographyDistrict;
      pincode: string;
    }
  | { ok: false; error: string };

/** Validates state, district and PIN together against the central dataset. */
export function validateGeographySelection(
  stateName: string | null | undefined,
  districtName: string | null | undefined,
  pincode: string | null | undefined,
): GeographySelectionResult {
  const state = findState(stateName);
  if (!state) return { ok: false, error: "Please select a valid state or Union Territory." };
  const district = findDistrict(state, districtName);
  if (!district) return { ok: false, error: "Please select a valid district in the selected state." };
  const pin = (pincode ?? "").trim();
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: "Please select a valid 6-digit PIN code." };
  if (!district.pincodes.includes(pin)) {
    return { ok: false, error: "That PIN code does not belong to the selected district." };
  }
  return { ok: true, state, district, pincode: pin };
}

/** Used only by the safe migration for existing profiles that have a city. */
export const CITY_GEOGRAPHY: Record<string, { state: string; district: string }> = {
  Pune: { state: "Maharashtra", district: "Pune" },
  Mumbai: { state: "Maharashtra", district: "Mumbai" },
  Nashik: { state: "Maharashtra", district: "Nashik" },
  Nagpur: { state: "Maharashtra", district: "Nagpur" },
  "New Delhi": { state: "Delhi", district: "New Delhi" },
  Gurugram: { state: "Haryana", district: "Gurugram" },
  Bengaluru: { state: "Karnataka", district: "Bengaluru" },
  Hyderabad: { state: "Telangana", district: "Hyderabad" },
  Chennai: { state: "Tamil Nadu", district: "Chennai" },
  Kolkata: { state: "West Bengal", district: "Kolkata" },
  Ahmedabad: { state: "Gujarat", district: "Ahmedabad" },
  Jaipur: { state: "Rajasthan", district: "Jaipur" },
  Lucknow: { state: "Uttar Pradesh", district: "Lucknow" },
  Bhopal: { state: "Madhya Pradesh", district: "Bhopal" },
  Kochi: { state: "Kerala", district: "Kochi" },
  Chandigarh: { state: "Chandigarh", district: "Chandigarh" },
};

export function geographyForCity(city: string | null | undefined): {
  state: GeographyState;
  district: GeographyDistrict;
} | null {
  if (!city) return null;
  const key = Object.keys(CITY_GEOGRAPHY).find(
    (name) => normalize(name) === normalize(city) || compact(name) === compact(city),
  );
  if (!key) return null;
  const mapped = CITY_GEOGRAPHY[key];
  const state = findState(mapped.state);
  if (!state) return null;
  const district = findDistrict(state, mapped.district);
  if (!district) return null;
  return { state, district };
}

let pincodeIndex: Map<string, { state: GeographyState; district: GeographyDistrict }> | null = null;

function pincodeLookup() {
  if (pincodeIndex) return pincodeIndex;
  const index = new Map<string, { state: GeographyState; district: GeographyDistrict }>();
  for (const state of INDIA_STATES) {
    for (const district of state.districts) {
      for (const pin of district.pincodes) {
        if (!index.has(pin)) index.set(pin, { state, district });
      }
    }
  }
  pincodeIndex = index;
  return index;
}

export function districtForPincode(pincode: string | null | undefined) {
  const pin = (pincode ?? "").trim();
  if (!/^[1-9]\d{5}$/.test(pin)) return null;
  return pincodeLookup().get(pin) ?? null;
}

export type PincodeLocation = {
  pincode: string;
  stateName: string;
  districtName: string;
  cityName: string | null;
  coords: { lat: number; lng: number } | null;
};

/** Resolves an entered PIN code to a city and map point where one is known. */
export function locationForPincode(pincode: string | null | undefined): PincodeLocation | null {
  const pin = (pincode ?? "").trim();
  const found = districtForPincode(pin);
  if (!found) return null;
  const stateCities = Object.keys(CITY_GEOGRAPHY).filter(
    (city) => normalize(CITY_GEOGRAPHY[city].state) === normalize(found.state.name),
  );
  const exactCity = stateCities.find((city) => {
    const mapped = findDistrict(found.state, CITY_GEOGRAPHY[city].district);
    return mapped != null && (mapped.code === found.district.code || mapped.pincodes.includes(pin));
  });
  // States with one served city (for example Delhi) use that city as the point.
  const cityName = exactCity ?? (stateCities.length === 1 ? stateCities[0] : null);
  return {
    pincode: pin,
    stateName: found.state.name,
    districtName: found.district.name,
    cityName,
    coords: cityName ? CITY_COORDS[cityName] ?? null : null,
  };
}

/**
 * Point used to measure a donation camp's distance from a Member.
 * Order: camp map coordinates, then PIN Code coordinates, then city centre.
 */
export function campCoordinates(camp: {
  latitude?: number | null;
  longitude?: number | null;
  pincode?: string | null;
  city?: string | null;
}): { lat: number; lng: number } | null {
  if (
    typeof camp.latitude === "number" &&
    Number.isFinite(camp.latitude) &&
    typeof camp.longitude === "number" &&
    Number.isFinite(camp.longitude)
  ) {
    return { lat: camp.latitude, lng: camp.longitude };
  }
  if (camp.pincode) {
    const pinLocation = locationForPincode(camp.pincode);
    if (pinLocation?.coords) return pinLocation.coords;
  }
  return cityCoords(camp.city);
}
