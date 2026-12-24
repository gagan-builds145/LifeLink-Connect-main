"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";

const MAX_RADIUS_KM = 50;

export const searchExternal = action({
  args: {
    specialty: v.string(),
    latitude: v.number(),
    longitude: v.number(),
    radiusKm: v.optional(v.number()),
  },
  handler: async (_ctx, args) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    const specialty = args.specialty.trim().slice(0, 80);
    const lat = args.latitude;
    const lng = args.longitude;
    const radiusKm = Math.min(
      MAX_RADIUS_KM,
      Math.max(1, args.radiusKm ?? 10),
    );
    const radiusMeters = Math.round(radiusKm * 1000);

    if (!apiKey) {
      return {
        configured: false,
        source: "none" as const,
        message:
          "External doctor search is not configured. Set GOOGLE_PLACES_API_KEY in the Convex dashboard to enable it.",
        results: [] as Array<{
          name: string;
          address: string | null;
          distanceKm: number | null;
          phone: string | null;
          website: string | null;
          mapsUrl: string | null;
        }>,
        searchLinks: [
          `https://www.google.com/maps/search/${encodeURIComponent(specialty + " near me")}`,
        ],
        checkedAt: Date.now(),
      };
    }

    try {
      const url = new URL(
        "https://maps.googleapis.com/maps/api/place/nearbysearch/json",
      );
      url.searchParams.set("location", `${lat},${lng}`);
      url.searchParams.set("radius", String(radiusMeters));
      url.searchParams.set("keyword", specialty);
      url.searchParams.set("key", apiKey);

      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) {
        throw new Error(`Places API returned ${response.status}`);
      }
      const data = (await response.json()) as {
        status: string;
        results?: Array<{
          name?: string;
          vicinity?: string;
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
          place_id?: string;
        }>;
      };

      if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
        throw new Error(`Places API status: ${data.status}`);
      }

      const results = (data.results ?? []).slice(0, 10).map((place) => {
        const placeLat = place.geometry?.location?.lat;
        const placeLng = place.geometry?.location?.lng;
        let distanceKm: number | null = null;
        if (typeof placeLat === "number" && typeof placeLng === "number") {
          const toRad = (value: number) => (value * Math.PI) / 180;
          const earthRadiusKm = 6371;
          const dLat = toRad(placeLat - lat);
          const dLng = toRad(placeLng - lng);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat)) *
              Math.cos(toRad(placeLat)) *
              Math.sin(dLng / 2) ** 2;
          distanceKm = Math.round(earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
        }
        return {
          name: place.name ?? "Healthcare facility",
          address: place.vicinity ?? place.formatted_address ?? null,
          distanceKm,
          phone: null,
          website: null,
          mapsUrl: place.place_id
            ? `https://www.google.com/maps/place/?q=place_id:${place.place_id}`
            : null,
        };
      });

      return {
        configured: true,
        source: "google_places" as const,
        message:
          results.length === 0
            ? "No external healthcare listings were found in this area."
            : null,
        results,
        searchLinks: [] as string[],
        checkedAt: Date.now(),
      };
    } catch (error) {
      return {
        configured: true,
        source: "google_places" as const,
        message: `External search failed: ${error instanceof Error ? error.message : "unknown error"}.`,
        results: [] as Array<{
          name: string;
          address: string | null;
          distanceKm: number | null;
          phone: string | null;
          website: string | null;
          mapsUrl: string | null;
        }>,
        searchLinks: [
          `https://www.google.com/maps/search/${encodeURIComponent(specialty + " near me")}`,
        ],
        checkedAt: Date.now(),
      };
    }
  },
});
