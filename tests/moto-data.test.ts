import { describe, expect, it } from "vitest";
import { ROAD_BY_ID, ROAD_REACH_KM, ROADS, roadsNear } from "../src/data/roads.ts";
import { matchTowns, TOWN_SPOTS } from "../src/data/towns.ts";
import { fold } from "../src/domain/filter.ts";
import { isValidSpot, roadPath } from "../src/domain/moto.ts";

describe("riding-road dataset invariants", () => {
  it("exposes every road by id with geometry matching its GeoJSON pairs", () => {
    expect(ROAD_BY_ID.size).toBe(ROADS.length);

    for (const entry of ROADS) {
      expect(ROAD_BY_ID.get(entry.road.id)).toBe(entry);
      expect(entry.path).toHaveLength(entry.road.path.length);
      expect(entry.path).toEqual(roadPath(entry.road));
    }
  });

  it("keeps every road stop within reach and in riding order", () => {
    for (const entry of ROADS) {
      expect(entry.stops.every(({ offKm }) => offKm >= 0 && offKm <= ROAD_REACH_KM)).toBe(true);

      for (let index = 1; index < entry.stops.length; index += 1) {
        expect(entry.stops[index]?.atKm).toBeGreaterThanOrEqual(entry.stops[index - 1]?.atKm ?? 0);
      }
    }
  });

  it("finds each road from every one of its stops", () => {
    for (const entry of ROADS) {
      for (const stop of entry.stops) {
        expect(roadsNear(stop.item)).toContain(entry);
      }
    }
  });
});

describe("offline town spots", () => {
  it("has unique, sorted and geographically valid spots", () => {
    const names = TOWN_SPOTS.map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
    expect(TOWN_SPOTS.every(isValidSpot)).toBe(true);
    for (let index = 1; index < TOWN_SPOTS.length; index += 1) {
      const previous = TOWN_SPOTS[index - 1];
      const current = TOWN_SPOTS[index];
      expect(
        previous && current ? previous.name.localeCompare(current.name, "pt") : 0,
      ).toBeLessThanOrEqual(0);
    }
  });

  it("matches Bragança without accents", () => {
    expect(matchTowns("braganca", 20).some(({ name }) => name.startsWith("Bragança"))).toBe(true);
  });

  it("puts prefix matches before substring matches", () => {
    const matches = matchTowns("braga", 1000);
    const ranks = matches.map(({ name }) => (fold(name).startsWith("braga") ? 0 : 1));

    expect(ranks).toContain(0);
    expect(ranks).toContain(1);
    expect(matches.every(({ name }) => fold(name).includes("braga"))).toBe(true);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it("respects the result limit and returns nothing for empty or non-positive searches", () => {
    const all = matchTowns("a", TOWN_SPOTS.length);

    expect(matchTowns("a", 3)).toEqual(all.slice(0, 3));
    expect(matchTowns("a", 3)).toHaveLength(3);
    expect(matchTowns("a", 0)).toEqual([]);
    expect(matchTowns("a", -2)).toEqual([]);
    expect(matchTowns("  \t ", 10)).toEqual([]);
  });
});
