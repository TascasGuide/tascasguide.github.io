import { describe, expect, it } from "vitest";
import type { LatLon } from "../src/domain/geo.ts";
import {
  alongPath,
  cumulativeKm,
  decodePolyline,
  locateOnPath,
  pathKm,
  simplifyPath,
} from "../src/domain/path.ts";

const equatorialSegment: LatLon[] = [
  { lat: 0, lon: 0 },
  { lat: 0, lon: 1 },
];

describe("path distances", () => {
  it("handles empty and single-point paths", () => {
    const point = { lat: 41.5, lon: -8.4 };

    expect(cumulativeKm([])).toEqual([]);
    expect(pathKm([])).toBe(0);
    expect(cumulativeKm([point])).toEqual([0]);
    expect(pathKm([point])).toBe(0);
  });

  it("accumulates one-degree latitude legs of about 111.2 km", () => {
    const path = [
      { lat: 0, lon: 0 },
      { lat: 1, lon: 0 },
      { lat: 2, lon: 0 },
    ];
    const cumulative = cumulativeKm(path);

    expect(cumulative).toHaveLength(3);
    expect(cumulative[0]).toBe(0);
    expect(cumulative[1]).toBeCloseTo(111.19493, 5);
    expect(cumulative[2]).toBeCloseTo(222.38985, 5);
    expect(pathKm(path)).toBeCloseTo(222.38985, 5);
  });

  it("measures one horizontal equatorial segment", () => {
    expect(pathKm(equatorialSegment)).toBeCloseTo(111.19493, 5);
  });
});

describe("locateOnPath", () => {
  it("finds a point directly on the line", () => {
    const located = locateOnPath(equatorialSegment, cumulativeKm(equatorialSegment), {
      lat: 0,
      lon: 0.25,
    });

    expect(located?.offKm).toBeCloseTo(0, 12);
    expect(located?.atKm).toBeCloseTo(27.79873, 5);
  });

  it("projects a point beside the middle of a segment", () => {
    const located = locateOnPath(equatorialSegment, cumulativeKm(equatorialSegment), {
      lat: 0.01,
      lon: 0.5,
    });

    expect(located?.offKm).toBeCloseTo(1.10574, 5);
    expect(located?.atKm).toBeCloseTo(55.59746, 5);
  });

  it("clamps points before the start and past the end", () => {
    const before = locateOnPath(equatorialSegment, cumulativeKm(equatorialSegment), {
      lat: 0,
      lon: -0.5,
    });
    const after = locateOnPath(equatorialSegment, cumulativeKm(equatorialSegment), {
      lat: 0,
      lon: 1.5,
    });

    expect(before).toEqual({ offKm: 55.66, atKm: 0 });
    expect(after?.offKm).toBeCloseTo(55.66, 12);
    expect(after?.atKm).toBeCloseTo(111.19493, 5);
  });

  it("returns the distance to a single-point path at distance zero along it", () => {
    const path = [{ lat: 1, lon: 2 }];

    expect(locateOnPath(path, [0], { lat: 1, lon: 2 })).toEqual({ offKm: 0, atKm: 0 });
    expect(locateOnPath([], [], { lat: 1, lon: 2 })).toBeNull();
  });

  it("picks the nearer of two path segments", () => {
    const path = [
      { lat: 0, lon: 0 },
      { lat: 0, lon: 1 },
      { lat: 1, lon: 1 },
    ];
    const located = locateOnPath(path, cumulativeKm(path), { lat: 0.75, lon: 0.9 });

    // The second, vertical segment is 11.132 km away; the first is 82.9305 km away.
    expect(located?.offKm).toBeCloseTo(11.132, 10);
    expect(located?.atKm).toBeCloseTo(194.59112, 5);
  });
});

describe("alongPath", () => {
  it("filters by distance, sorts along the path and preserves complete items", () => {
    const late = { id: "late", lat: 0, lon: 0.8, visits: 3 };
    const tooFar = { id: "too-far", lat: 1, lon: 0.5, visits: 0 };
    const early = { id: "early", lat: 0, lon: 0.2, visits: 1 };
    const beside = { id: "beside", lat: 0.01, lon: 0.5, visits: 2 };
    const result = alongPath(equatorialSegment, [late, tooFar, early, beside], 2);

    expect(result.map(({ item }) => item.id)).toEqual(["early", "beside", "late"]);
    expect(result[0]?.item).toBe(early);
    expect(result[1]?.item).toBe(beside);
    expect(result[1]?.item.visits).toBe(2);
    expect(
      result.every(({ atKm }, index) => index === 0 || atKm >= (result[index - 1]?.atKm ?? 0)),
    ).toBe(true);
  });

  it("excludes even a very small offset when maxOffKm is zero", () => {
    expect(alongPath(equatorialSegment, [{ lat: 0.00001, lon: 0.5 }], 0)).toEqual([]);
  });
});

describe("simplifyPath", () => {
  const collinear = Array.from({ length: 5 }, (_, index) => ({ lat: 0, lon: index }));

  it("collapses collinear points to the two ends", () => {
    expect(simplifyPath(collinear, 0.001)).toEqual([collinear[0], collinear[4]]);
  });

  it("keeps a sharp corner", () => {
    const corner = [
      { lat: 0, lon: 0 },
      { lat: 1, lon: 1 },
      { lat: 0, lon: 2 },
    ];

    expect(simplifyPath(corner, 0.01)).toEqual(corner);
  });

  it("returns a copy for zero tolerance or fewer than three points", () => {
    const short = collinear.slice(0, 2);
    const zeroTolerance = simplifyPath(collinear, 0);
    const shortResult = simplifyPath(short, 1);

    expect(zeroTolerance).toEqual(collinear);
    expect(zeroTolerance).not.toBe(collinear);
    expect(shortResult).toEqual(short);
    expect(shortResult).not.toBe(short);
  });

  it("always keeps the ends and never adds points", () => {
    const simplified = simplifyPath(collinear, 0.00001);

    expect(simplified[0]).toBe(collinear[0]);
    expect(simplified.at(-1)).toBe(collinear.at(-1));
    expect(simplified.length).toBeLessThanOrEqual(collinear.length);
  });
});

describe("decodePolyline", () => {
  const googleExample = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

  it("decodes Google's classic example at precision five", () => {
    expect(decodePolyline(googleExample, 5)).toEqual([
      { lat: 38.5, lon: -120.2 },
      { lat: 40.7, lon: -120.95 },
      { lat: 43.252, lon: -126.453 },
    ]);
  });

  it("scales the same encoded deltas at precision six", () => {
    expect(decodePolyline(googleExample, 6)).toEqual([
      { lat: 3.85, lon: -12.02 },
      { lat: 4.07, lon: -12.095 },
      { lat: 4.3252, lon: -12.6453 },
    ]);
  });

  it("returns no points for an empty string and tolerates truncation", () => {
    expect(decodePolyline("", 5)).toEqual([]);
    expect(() => decodePolyline("_p~iF~ps|U_", 5)).not.toThrow();
    expect(decodePolyline("_p~iF~ps|U_", 5)).toEqual([{ lat: 38.5, lon: -120.2 }]);
  });
});
