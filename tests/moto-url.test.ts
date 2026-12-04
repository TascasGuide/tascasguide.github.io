import { describe, expect, it } from "vitest";
import type { Plan } from "../src/domain/moto.ts";
import { DEFAULT_PLAN } from "../src/domain/moto.ts";
import { mapsPathUrl } from "../src/domain/route.ts";
import { parseHash, toHash } from "../src/domain/url.ts";

const coordinate = (point: { lat: number; lon: number }): string =>
  `${point.lat.toFixed(5)},${point.lon.toFixed(5)}`;

describe("mapsPathUrl", () => {
  it("returns null for fewer than two points", () => {
    expect(mapsPathUrl([])).toBeNull();
    expect(mapsPathUrl([{ lat: 41, lon: -8 }])).toBeNull();
  });

  it("uses the first and last points with five decimals", () => {
    const rawUrl = mapsPathUrl([
      { lat: 41.1234567, lon: -8.1 },
      { lat: 40, lon: -7.5 },
    ]);

    expect(rawUrl).not.toBeNull();
    if (rawUrl === null) return;
    const url = new URL(rawUrl);
    expect(url.hostname).toBe("www.google.com");
    expect(url.pathname).toBe("/maps/dir/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api: "1",
      origin: "41.12346,-8.10000",
      destination: "40.00000,-7.50000",
      travelmode: "driving",
      hl: "pt-PT",
    });
    expect(url.searchParams.has("waypoints")).toBe(false);
  });

  it("thins thirty points to nine evenly spaced interior waypoints", () => {
    const points = Array.from({ length: 30 }, (_, index) => ({
      lat: 40 + index / 1000,
      lon: -8 - index / 1000,
    }));
    const rawUrl = mapsPathUrl(points);

    expect(rawUrl).not.toBeNull();
    if (rawUrl === null) return;
    const url = new URL(rawUrl);
    const waypoints = url.searchParams.get("waypoints")?.split("|") ?? [];
    // Among interior points, round(i * 27 / 8) selects these original indices.
    const expectedIndices = [1, 4, 8, 11, 15, 18, 21, 25, 28];

    expect(url.searchParams.get("origin")).toBe("40.00000,-8.00000");
    expect(url.searchParams.get("destination")).toBe("40.02900,-8.02900");
    expect(waypoints).toHaveLength(9);
    expect(waypoints).toEqual(
      expectedIndices.map((index) => {
        const point = points[index];
        if (!point) throw new Error("missing test fixture point");
        return coordinate(point);
      }),
    );
  });
});

describe("motorcycle and suggestion hash views", () => {
  it("parses the default motorcycle planner", () => {
    expect(parseHash("#/moto")).toEqual({ view: "moto", plan: DEFAULT_PLAN });
  });

  it("parses origin and destination query parameters", () => {
    expect(parseHash("#/moto?de=41.14961,-8.61099,Porto&para=41.54540,-8.42650,Braga")).toEqual({
      view: "moto",
      plan: {
        ...DEFAULT_PLAN,
        from: { name: "Porto", lat: 41.14961, lon: -8.61099 },
        to: { name: "Braga", lat: 41.5454, lon: -8.4265 },
      },
    });
  });

  it("parses a riding-road detail and the suggestion form", () => {
    expect(parseHash("#/moto/n222-regua-pinhao")).toEqual({
      view: "road",
      id: "n222-regua-pinhao",
    });
    expect(parseHash("#/sugerir")).toEqual({ view: "suggest" });
  });

  it.each(["#/moto", "#/moto/n222-regua-pinhao", "#/sugerir"])(
    "round-trips the canonical hash %s",
    (hash) => {
      expect(toHash(parseHash(hash))).toBe(hash);
    },
  );

  it("round-trips a complete canonical motorcycle planner hash", () => {
    const hash =
      "#/moto?de=41.14961%2C-8.61099%2CPorto&para=41.54540%2C-8.42650%2CBraga&d=10&ae=1&h=0830&a=1";

    expect(toHash(parseHash(hash))).toBe(hash);
  });

  it("round-trips a programmatically constructed partial plan", () => {
    const plan: Plan = {
      ...DEFAULT_PLAN,
      to: { name: "São João da Pesqueira", lat: 41.1489, lon: -7.4012 },
      detour: 2,
    };
    const location = { view: "moto", plan } as const;

    expect(parseHash(toHash(location))).toEqual(location);
  });
});
