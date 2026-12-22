/**
 * Arrival-time model for hospital appointment tokens.
 *
 * It answers one question for a donor who holds a token: by what time must I be
 * at the hospital? Three inputs are needed:
 *
 *  1. The queue time of the token. The hospital starts at `startTime` and each
 *     earlier patient takes one slot, so a token's turn is
 *     start + (token - 1) x minutesPerPatient.
 *  2. The travel time from the donor's place to the hospital, from the straight
 *     line distance at a city speed.
 *  3. The minutes a patient takes at the desk. This is measured from the real
 *     records: the gap between the time the doctor enters one member ID and the
 *     time the next member ID is entered at the same hospital. With too few
 *     samples the model falls back to the hospital default.
 *
 * arriveBy = turn - travel - buffer, never earlier than the clinic opens.
 */

export type TravelInput = { distanceKm: number; speedKmh?: number };

/** City traffic is slow; a longer trip uses main roads and highways. */
export function speedForDistance(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 25) return CITY_SPEED_KMH;
  if (distanceKm <= 120) return 45;
  return 55;
}

/** 75 -> "1 h 15 min", 12 -> "12 min". */
export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const DEFAULT_SERVICE_MINUTES = 8;
export const DEFAULT_BUFFER_MINUTES = 10;
export const CITY_SPEED_KMH = 22;
export const MIN_TRAVEL_MINUTES = 5;
export const OPEN_EARLY_MINUTES = 15;

/** "09:30" -> 570 minutes after midnight. Returns null for anything else. */
export function parseClock(value?: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** 570 -> "9:30 AM". */
export function formatClock(totalMinutes: number): string {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(safe / 60);
  const minutes = safe % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/** Travel time in minutes for a distance, rounded up. */
export function travelMinutes(input: TravelInput): number {
  const speed =
    input.speedKmh && input.speedKmh > 0 ? input.speedKmh : speedForDistance(input.distanceKm);
  if (!Number.isFinite(input.distanceKm) || input.distanceKm < 0) return MIN_TRAVEL_MINUTES;
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil((input.distanceKm / speed) * 60));
}

/**
 * Average minutes per patient from real lookup gaps. `lookups` are the times
 * (ms) when hospital staff entered a member ID, in any order. Gaps below 1
 * minute (a double open) or above 90 minutes (a lunch break) are ignored.
 */
export function averageServiceMinutes(lookups: number[]): {
  minutes: number;
  samples: number;
  fromData: boolean;
} {
  const sorted = lookups.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = (sorted[i] - sorted[i - 1]) / 60_000;
    if (gap >= 1 && gap <= 90) gaps.push(gap);
  }
  if (gaps.length < 2) {
    return { minutes: DEFAULT_SERVICE_MINUTES, samples: gaps.length, fromData: false };
  }
  const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  const clamped = Math.min(45, Math.max(3, Math.round(mean)));
  return { minutes: clamped, samples: gaps.length, fromData: true };
}

export type ArrivalEstimateInput = {
  startTime?: string | null;
  tokenNumber: number;
  serviceMinutes: number;
  distanceKm?: number | null;
  bufferMinutes?: number;
};

export type ArrivalEstimate = {
  /** Turn in the queue, minutes after midnight. */
  turnMinutes: number;
  /** Be at the hospital by this time, minutes after midnight. */
  arriveByMinutes: number;
  travelMinutes: number | null;
  serviceMinutes: number;
  bufferMinutes: number;
  turnLabel: string;
  arriveByLabel: string;
  /** True when the donor cannot reach the hospital before their turn. */
  mayBeLate: boolean;
};

export function estimateArrival(input: ArrivalEstimateInput): ArrivalEstimate {
  const start = parseClock(input.startTime) ?? 9 * 60;
  const token = Math.max(1, Math.round(input.tokenNumber));
  const service = Math.max(1, Math.round(input.serviceMinutes || DEFAULT_SERVICE_MINUTES));
  const buffer = Math.max(0, Math.round(input.bufferMinutes ?? DEFAULT_BUFFER_MINUTES));
  const travel =
    input.distanceKm == null || !Number.isFinite(input.distanceKm)
      ? null
      : travelMinutes({ distanceKm: input.distanceKm });

  const turnMinutes = start + (token - 1) * service;
  const earliest = start - OPEN_EARLY_MINUTES;
  const candidate = turnMinutes - (travel ?? 0) - buffer;
  const arriveByMinutes = Math.max(earliest, candidate);

  return {
    turnMinutes,
    arriveByMinutes,
    travelMinutes: travel,
    serviceMinutes: service,
    bufferMinutes: buffer,
    turnLabel: formatClock(turnMinutes),
    arriveByLabel: formatClock(arriveByMinutes),
    mayBeLate: travel != null && travel > turnMinutes - earliest,
  };
}
