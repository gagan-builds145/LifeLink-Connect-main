import { describe, expect, test } from "bun:test";
import {
  averageServiceMinutes,
  estimateArrival,
  formatClock,
  formatDuration,
  parseClock,
  speedForDistance,
  travelMinutes,
  DEFAULT_SERVICE_MINUTES,
} from "../src/lib/appointmentArrival";

/**
 * Arrival model for booked hospital tokens. The donor must be told a time that
 * is early enough for their turn, using the queue start, the measured minutes
 * per patient and the travel time from their city to the hospital.
 */
describe("appointment arrival model", () => {
  test("clock parsing and display", () => {
    expect(parseClock("09:00")).toBe(540);
    expect(parseClock("23:59")).toBe(1439);
    expect(parseClock("9:5")).toBeNull();
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock(null)).toBeNull();
    expect(formatClock(540)).toBe("9:00 AM");
    expect(formatClock(556)).toBe("9:16 AM");
    expect(formatClock(870)).toBe("2:30 PM");
    expect(formatClock(0)).toBe("12:00 AM");
  });

  test("travel time uses a city speed and never drops below five minutes", () => {
    expect(travelMinutes({ distanceKm: 4.4 })).toBe(12);
    expect(travelMinutes({ distanceKm: 0 })).toBe(5);
    expect(travelMinutes({ distanceKm: 22 })).toBe(60);
    expect(travelMinutes({ distanceKm: 11, speedKmh: 60 })).toBe(11);
    // Longer trips use faster roads instead of city speed.
    expect(speedForDistance(10)).toBe(22);
    expect(speedForDistance(80)).toBe(45);
    expect(speedForDistance(735)).toBe(55);
    expect(travelMinutes({ distanceKm: 80 })).toBe(107);
    expect(formatDuration(12)).toBe("12 min");
    expect(formatDuration(75)).toBe("1 h 15 min");
    expect(formatDuration(60)).toBe("1 h");
  });

  test("minutes per patient comes from the gap between donor ID lookups", () => {
    const base = Date.UTC(2026, 11, 13, 3, 30);
    const lookups = [base, base + 8 * 60_000, base + 17 * 60_000];
    const stats = averageServiceMinutes(lookups);
    expect(stats.fromData).toBe(true);
    expect(stats.samples).toBe(2);
    expect(stats.minutes).toBe(9);

    // A double open (under a minute) and a long break are ignored.
    const messy = [base, base + 20_000, base + 10 * 60_000, base + 200 * 60_000, base + 210 * 60_000];
    const clean = averageServiceMinutes(messy);
    expect(clean.samples).toBe(2);
    expect(clean.minutes).toBe(10);

    // Too few gaps: the default is used.
    expect(averageServiceMinutes([base]).minutes).toBe(DEFAULT_SERVICE_MINUTES);
    expect(averageServiceMinutes([]).fromData).toBe(false);
  });

  test("the donor is told a time before their turn", () => {
    const arrival = estimateArrival({
      startTime: "09:00",
      tokenNumber: 3,
      serviceMinutes: 8,
      distanceKm: 4.4,
    });
    // Turn = 09:00 + 2 x 8 min = 09:16. Travel 12 min plus a 10 min buffer.
    expect(arrival.turnLabel).toBe("9:16 AM");
    expect(arrival.arriveByLabel).toBe("8:54 AM");
    expect(arrival.travelMinutes).toBe(12);
    expect(arrival.mayBeLate).toBe(false);
  });

  test("a short-notice first token is not sent before opening", () => {
    const arrival = estimateArrival({
      startTime: "09:00",
      tokenNumber: 1,
      serviceMinutes: 8,
      distanceKm: 11,
    });
    // Be there 15 minutes before the queue opens, not 22 minutes before.
    expect(arrival.arriveByLabel).toBe("8:45 AM");
  });

  test("a long journey is flagged as risky", () => {
    const arrival = estimateArrival({
      startTime: "09:00",
      tokenNumber: 2,
      serviceMinutes: 8,
      distanceKm: 37,
    });
    expect(arrival.mayBeLate).toBe(true);
  });

  test("a missing distance still gives a queue time", () => {
    const arrival = estimateArrival({
      startTime: "10:00",
      tokenNumber: 1,
      serviceMinutes: 6,
      distanceKm: null,
    });
    expect(arrival.travelMinutes).toBeNull();
    expect(arrival.arriveByLabel).toBe("9:50 AM");
    expect(arrival.turnLabel).toBe("10:00 AM");
  });
});
