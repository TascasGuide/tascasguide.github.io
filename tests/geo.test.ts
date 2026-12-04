import { describe, expect, it } from "vitest";
import type { Bounds, LatLon } from "../src/domain/geo.ts";
import {
  boundsOf,
  formatDuration,
  formatKm,
  haversineKm,
  inBounds,
  nearestTo,
  ROAD_FACTOR,
  roadKm,
} from "../src/domain/geo.ts";

const porto: LatLon = { lat: 41.1496, lon: -8.6109 };
const braga: LatLon = { lat: 41.5503, lon: -8.4201 };
const matosinhos: LatLon = { lat: 41.1844, lon: -8.6963 };

describe("distance calculations", () => {
  it("estimates the straight-line distance between Porto and Braga", () => {
    const distance = haversineKm(porto, braga);

    expect(distance).toBeGreaterThan(46.5);
    expect(distance).toBeLessThan(47.5);
  });

  it("is symmetric and returns zero for identical points", () => {
    expect(haversineKm(porto, braga)).toBeCloseTo(haversineKm(braga, porto), 12);
    expect(haversineKm(porto, porto)).toBe(0);
  });

  it("applies the road-distance factor", () => {
    expect(roadKm(porto, braga)).toBeCloseTo(haversineKm(porto, braga) * ROAD_FACTOR, 12);
  });
});

describe("formatKm", () => {
  it.each([
    [0, "50 m"],
    [0.01, "50 m"],
    [0.424, "400 m"],
    [0.426, "450 m"],
    [0.999, "1000 m"],
    [1, "1,0 km"],
    [4.24, "4,2 km"],
    [9.94, "9,9 km"],
    [10.49, "10 km"],
    [10.5, "11 km"],
    [37.2, "37 km"],
  ])("formats %f km as %s", (km, expected) => {
    expect(formatKm(km)).toBe(expected);
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "1 min"],
    [25.4, "25 min"],
    [59.6, "1 h"],
    [60, "1 h"],
    [61, "1 h 01"],
    [125, "2 h 05"],
    [160, "2 h 40"],
  ])("formats %f minutes as %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe("bounds", () => {
  it("returns null when there are no points", () => {
    expect(boundsOf([])).toBeNull();
  });

  it("finds the extreme latitude and longitude in either direction", () => {
    expect(
      boundsOf([
        { lat: 41.5, lon: -8.4 },
        { lat: 40.1, lon: -9 },
        { lat: 42, lon: -7 },
        { lat: 41.2, lon: -8.8 },
      ]),
    ).toEqual({ south: 40.1, west: -9, north: 42, east: -7 });
  });

  it("includes points on every edge and rejects points outside", () => {
    const bounds: Bounds = { south: 40, west: -9, north: 42, east: -7 };

    expect(inBounds({ lat: 41, lon: -8 }, bounds)).toBe(true);
    expect(inBounds({ lat: 40, lon: -9 }, bounds)).toBe(true);
    expect(inBounds({ lat: 40, lon: -7 }, bounds)).toBe(true);
    expect(inBounds({ lat: 42, lon: -9 }, bounds)).toBe(true);
    expect(inBounds({ lat: 42, lon: -7 }, bounds)).toBe(true);
    expect(inBounds({ lat: 39.99, lon: -8 }, bounds)).toBe(false);
    expect(inBounds({ lat: 42.01, lon: -8 }, bounds)).toBe(false);
    expect(inBounds({ lat: 41, lon: -9.01 }, bounds)).toBe(false);
    expect(inBounds({ lat: 41, lon: -6.99 }, bounds)).toBe(false);
  });
});

describe("nearestTo", () => {
  const places = [
    { id: "braga", ...braga },
    { id: "porto", ...porto },
    { id: "matosinhos", ...matosinhos },
  ];

  it("orders places by estimated road distance and applies the limit", () => {
    const nearby = nearestTo(porto, places, 2);

    expect(nearby.map(({ item }) => item.id)).toEqual(["porto", "matosinhos"]);
    expect(nearby[0]?.km).toBe(0);
    expect(nearby[1]?.km).toBeCloseTo(roadKm(porto, matosinhos), 10);
  });

  it("returns all places in nearest-first order when the limit is large enough", () => {
    expect(nearestTo(porto, places, 20).map(({ item }) => item.id)).toEqual([
      "porto",
      "matosinhos",
      "braga",
    ]);
  });

  it.each([0, -1])("returns no places for a non-positive limit of %i", (limit) => {
    expect(nearestTo(porto, places, limit)).toEqual([]);
  });
});
