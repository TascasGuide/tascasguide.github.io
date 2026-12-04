import { describe, expect, it } from "vitest";
import type { LatLon } from "../src/domain/geo.ts";
import { haversineKm } from "../src/domain/geo.ts";
import {
  legBetween,
  mapsDirectionsToUrl,
  mapsQuery,
  mapsRouteUrls,
  mapsSearchUrl,
  MAX_POINTS_PER_LINK,
  optimizeOrder,
  routeStats,
} from "../src/domain/route.ts";

const porto: LatLon = { lat: 41.1496, lon: -8.6109 };
const braga: LatLon = { lat: 41.5503, lon: -8.4201 };
const localPlace = { name: "Taberna do Lebre", city: "Braga (Celeirós)" };
const spanishPlace = { name: "Asador do Miño", city: "Tui", country: "Espanha" as const };

function makeStops(count: number): { name: string; city: string }[] {
  return Array.from({ length: count }, (_, index) => ({
    name: `Casa ${index}`,
    city: "Braga",
  }));
}

function pathLength(stops: readonly LatLon[]): number {
  let total = 0;
  for (let index = 1; index < stops.length; index += 1) {
    const from = stops[index - 1];
    const to = stops[index];
    if (from && to) total += haversineKm(from, to);
  }
  return total;
}

describe("legBetween", () => {
  it("applies the minimum duration for each travel mode", () => {
    expect(legBetween(porto, porto, "car")).toEqual({ km: 0, minutes: 2 });
    expect(legBetween(porto, porto, "foot")).toEqual({ km: 0, minutes: 1 });
  });

  it("uses the road distance and estimates longer journeys on foot", () => {
    const byCar = legBetween(porto, braga, "car");
    const onFoot = legBetween(porto, braga, "foot");

    expect(byCar.km).toBeGreaterThan(47);
    expect(byCar.minutes).toBeGreaterThanOrEqual(2);
    expect(onFoot.minutes).toBeGreaterThan(byCar.minutes);
  });
});

describe("routeStats", () => {
  it("has no legs for zero or one stop", () => {
    expect(routeStats([], "car")).toEqual({ legs: [], km: 0, minutes: 0 });
    expect(routeStats([porto], "foot")).toEqual({ legs: [], km: 0, minutes: 0 });
  });

  it("returns one leg per consecutive pair and sums distance and duration", () => {
    const outward = legBetween(porto, braga, "car");
    const returning = legBetween(braga, porto, "car");
    const stats = routeStats([porto, braga, porto], "car");

    expect(stats.legs).toEqual([outward, returning]);
    expect(stats.km).toBeCloseTo(outward.km + returning.km, 10);
    expect(stats.minutes).toBe(outward.minutes + returning.minutes);
  });
});

describe("optimizeOrder", () => {
  it("keeps the first stop first and returns a no-longer permutation for a zig-zag path", () => {
    const zigZag = [
      { id: "start", lat: 0, lon: 0 },
      { id: "north-ten", lat: 0, lon: 10 },
      { id: "north-one", lat: 0, lon: 1 },
      { id: "north-eleven", lat: 0, lon: 11 },
      { id: "north-two", lat: 0, lon: 2 },
    ];
    const optimized = optimizeOrder(zigZag);

    expect(optimized[0]).toBe(zigZag[0]);
    expect(optimized.map((stop) => stop.id).sort()).toEqual(zigZag.map((stop) => stop.id).sort());
    expect(pathLength(optimized)).toBeLessThanOrEqual(pathLength(zigZag));
  });

  it("handles zero, one and two stops", () => {
    const one = [{ lat: 41.1, lon: -8.1 }];
    const two = [
      { lat: 41.1, lon: -8.1 },
      { lat: 41.2, lon: -8.2 },
    ];

    expect(optimizeOrder([])).toEqual([]);
    expect(optimizeOrder(one)).toEqual(one);
    expect(optimizeOrder(two)).toEqual(two);
  });
});

describe("Google Maps queries and URLs", () => {
  it("uses the town without its parish suffix and Portugal by default", () => {
    expect(mapsQuery(localPlace)).toBe("Taberna do Lebre, Braga, Portugal");
    expect(mapsQuery(spanishPlace)).toBe("Asador do Miño, Tui, Espanha");
  });

  it("builds a Maps search URL with the expected host, path and parameters", () => {
    const url = new URL(mapsSearchUrl(localPlace));

    expect(url.hostname).toBe("www.google.com");
    expect(url.pathname).toBe("/maps/search/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api: "1",
      query: "Taberna do Lebre, Braga, Portugal",
      hl: "pt-PT",
    });
  });

  it("builds directions-to URLs for both travel modes", () => {
    const byCar = new URL(mapsDirectionsToUrl(localPlace));
    const onFoot = new URL(mapsDirectionsToUrl(localPlace, "foot"));

    expect(byCar.hostname).toBe("www.google.com");
    expect(byCar.pathname).toBe("/maps/dir/");
    expect(Object.fromEntries(byCar.searchParams)).toEqual({
      api: "1",
      destination: "Taberna do Lebre, Braga, Portugal",
      travelmode: "driving",
      hl: "pt-PT",
    });
    expect(onFoot.searchParams.get("travelmode")).toBe("walking");
    expect(onFoot.searchParams.get("destination")).toBe(mapsQuery(localPlace));
  });
});

describe("mapsRouteUrls", () => {
  it("returns no links for fewer than two stops", () => {
    expect(mapsRouteUrls([])).toEqual([]);
    expect(mapsRouteUrls([localPlace])).toEqual([]);
  });

  it.each([2, MAX_POINTS_PER_LINK])("uses one link for %i stops", (count) => {
    const stops = makeStops(count);
    const urls = mapsRouteUrls(stops, "foot");

    expect(urls).toHaveLength(1);
    const rawUrl = urls[0];
    expect(rawUrl).toBeDefined();
    if (!rawUrl) return;
    const url = new URL(rawUrl);
    const waypoints = url.searchParams.get("waypoints")?.split("|") ?? [];

    expect(url.hostname).toBe("www.google.com");
    expect(url.pathname).toBe("/maps/dir/");
    expect(url.searchParams.get("origin")).toBe("Casa 0, Braga, Portugal");
    expect(url.searchParams.get("destination")).toBe(`Casa ${count - 1}, Braga, Portugal`);
    expect(url.searchParams.get("travelmode")).toBe("walking");
    expect(waypoints).toHaveLength(count - 2);
    expect(waypoints.length).toBeLessThanOrEqual(9);
  });

  it("splits long routes into consecutive links with at most nine waypoints each", () => {
    const stops = makeStops(MAX_POINTS_PER_LINK * 2 + 1);
    const urls = mapsRouteUrls(stops).map((rawUrl) => new URL(rawUrl));

    expect(urls).toHaveLength(3);
    for (const [index, url] of urls.slice(1).entries()) {
      const previous = urls[index];
      expect(previous).toBeDefined();
      if (previous) {
        expect(url.searchParams.get("origin")).toBe(previous.searchParams.get("destination"));
      }
    }
    for (const url of urls) {
      const waypoints = url.searchParams.get("waypoints")?.split("|") ?? [];
      expect(waypoints.length).toBeLessThanOrEqual(9);
      expect(url.searchParams.get("origin")).not.toBeNull();
      expect(url.searchParams.get("destination")).not.toBeNull();
    }
  });
});
