import { describe, expect, it } from "vitest";
import { ROAD_FACTOR } from "../src/domain/geo.ts";
import type { Plan, Road } from "../src/domain/moto.ts";
import {
  clockOf,
  DEFAULT_PLAN,
  groupMessage,
  isLunchtime,
  isValidSpot,
  minutesOfDay,
  minutesTo,
  planToQuery,
  queryToPlan,
  roadListSchema,
  roadPath,
  roadSchema,
  straightRide,
  whatsAppUrl,
} from "../src/domain/moto.ts";

const porto = { name: "Porto", lat: 41.14961, lon: -8.61099 };
const braga = { name: "Braga", lat: 41.5454, lon: -8.42651 };

function makeRoad(): Road {
  return {
    id: "n222-regua-pinhao",
    ref: "N222",
    title: "Régua → Pinhão",
    region: "Vila Real",
    summary: "Uma estrada junto ao Douro, com curvas e vistas sobre o rio.",
    waypoints: [
      { name: "Régua", lat: 41.16, lon: -7.79 },
      { name: "Pinhão", lat: 41.19, lon: -7.55 },
    ],
    km: 28,
    path: Array.from({ length: 20 }, (_, index): [number, number] => [
      -7.79 + index * 0.01,
      41.16 + index * 0.001,
    ]),
    sources: ["https://example.com/n222"],
  };
}

describe("plan query serialization", () => {
  it("round-trips a complete plan, including commas and accents in spot names", () => {
    const plan: Plan = {
      from: { name: "São Pedro, Porto", lat: 41.14961, lon: -8.61099 },
      to: { name: "Régua, São João", lat: 41.156, lon: -7.78723 },
      detour: 10,
      backRoads: false,
      depart: "23:45",
      lunchOnly: true,
    };

    expect(queryToPlan(planToQuery(plan))).toEqual(plan);
  });

  it("round-trips a partial plan", () => {
    const plan: Plan = { ...DEFAULT_PLAN, to: braga, detour: 2 };

    expect(queryToPlan(planToQuery(plan))).toEqual(plan);
  });

  it("omits every default option from the query", () => {
    expect(planToQuery(DEFAULT_PLAN)).toBe("");

    const params = new URLSearchParams(planToQuery({ ...DEFAULT_PLAN, from: porto, to: braga }));
    expect([...params.keys()]).toEqual(["de", "para"]);
  });

  it("ignores invalid spots, an unsupported detour and a malformed hour", () => {
    const query = "de=NaN,-8,Porto&para=91,-8,Fora&d=50&h=2400&a=1&ae=qualquer-coisa";

    expect(queryToPlan(query)).toEqual(DEFAULT_PLAN);
  });

  it("drops lunchOnly when there is no valid departure time", () => {
    expect(planToQuery({ ...DEFAULT_PLAN, depart: "24:00", lunchOnly: true })).toBe("");
    expect(queryToPlan("a=1").lunchOnly).toBe(false);
    expect(queryToPlan("h=0930&a=1").lunchOnly).toBe(true);
  });
});

describe("spot bounds", () => {
  it.each([
    { lat: 35.5, lon: -10.5 },
    { lat: 44.5, lon: 4.5 },
    { lat: 41, lon: -8 },
  ])("accepts an in-range or boundary spot: %o", (spot) => {
    expect(isValidSpot(spot)).toBe(true);
  });

  it.each([
    { lat: 35.49, lon: -8 },
    { lat: 44.51, lon: -8 },
    { lat: 41, lon: -10.51 },
    { lat: 41, lon: 4.51 },
    { lat: Number.NaN, lon: -8 },
    { lat: 41, lon: Number.POSITIVE_INFINITY },
  ])("rejects an out-of-range or non-finite spot: %o", (spot) => {
    expect(isValidSpot(spot)).toBe(false);
  });
});

describe("ride times", () => {
  it.each([
    ["00:00", 0],
    ["09:30", 570],
    ["23:59", 1439],
  ])("converts %s to minutes of day", (clock, minutes) => {
    expect(minutesOfDay(clock)).toBe(minutes);
  });

  it.each(["", "9:30", "24:00", "12:60", "12:30x"])(
    "rejects an invalid time of day: %s",
    (clock) => {
      expect(minutesOfDay(clock)).toBeNull();
    },
  );

  it.each([
    [0, "00:00"],
    [760, "12:40"],
    [1440, "00:00"],
    [1500, "01:00"],
    [-1, "23:59"],
  ])("formats %i minutes, wrapping past midnight", (minutes, clock) => {
    expect(clockOf(minutes)).toBe(clock);
  });

  it("apportions riding minutes and clamps both ends", () => {
    expect(minutesTo(-5, 100, 120)).toBe(0);
    expect(minutesTo(50, 100, 120)).toBe(60);
    expect(minutesTo(200, 100, 120)).toBe(120);
    expect(minutesTo(50, 0, 120)).toBe(0);
    expect(minutesTo(50, -1, 120)).toBe(0);
  });

  it("includes the opening and final kitchen minutes", () => {
    expect(isLunchtime(11 * 60 + 59)).toBe(false);
    expect(isLunchtime(12 * 60)).toBe(true);
    expect(isLunchtime(14 * 60 + 30)).toBe(true);
    expect(isLunchtime(14 * 60 + 31)).toBe(false);
  });
});

describe("straightRide", () => {
  it("returns two points and applies the road-distance factor", () => {
    const from = { lat: 0, lon: 0 };
    const to = { lat: 1, lon: 0 };
    const ride = straightRide(from, to);
    // One degree of latitude is 111.19492664455873 km; fallback speed is one km per minute.
    const expectedKm = 111.19492664455873 * ROAD_FACTOR;

    expect(ride.routed).toBe(false);
    expect(ride.path).toEqual([from, to]);
    expect(ride.path[0]).toBe(from);
    expect(ride.path[1]).toBe(to);
    expect(ride.km).toBeCloseTo(expectedKm, 8);
    expect(ride.minutes).toBeCloseTo(expectedKm, 8);
  });
});

describe("groupMessage", () => {
  it("includes every available logistical line and both links", () => {
    const message = groupMessage({
      place: {
        name: "Tasca da Sé",
        city: "Braga (Celeirós)",
        address: "Rua das Flores, 10",
        cashOnly: true,
        bookAhead: true,
      },
      url: "https://tascas.example/casa/tasca-da-se",
      arrival: "13:05",
    });
    const lines = message.split("\n");

    expect(lines.slice(0, 5)).toEqual([
      "Almoço do passeio: Tasca da Sé, Braga (Celeirós)",
      "Rua das Flores, 10",
      "Chegada prevista: 13:05",
      "Só aceita dinheiro.",
      "Convém reservar.",
    ]);
    expect(lines[5]).toBe("Ficha: https://tascas.example/casa/tasca-da-se");
    expect(lines[6]).toContain("Google Maps: https://www.google.com/maps/search/");
  });

  it("leaves out unavailable address, arrival and advisory lines", () => {
    const message = groupMessage({
      place: { name: "A Tasca", city: "Bragança" },
      url: "https://tascas.example/casa/a-tasca",
    });

    expect(message).not.toContain("Chegada prevista");
    expect(message).not.toContain("Só aceita dinheiro");
    expect(message).not.toContain("Convém reservar");
    expect(message.split("\n")).toHaveLength(3);
  });
});

describe("whatsAppUrl", () => {
  it("uses component encoding rather than form encoding", () => {
    expect(whatsAppUrl("Almoço & fotos: 13:00")).toBe(
      "https://wa.me/?text=Almo%C3%A7o%20%26%20fotos%3A%2013%3A00",
    );
  });
});

describe("road schemas and geometry", () => {
  it("accepts a valid road", () => {
    expect(roadSchema.safeParse(makeRoad()).success).toBe(true);
  });

  it("rejects a malformed id", () => {
    expect(roadSchema.safeParse({ ...makeRoad(), id: "N222 Régua" }).success).toBe(false);
  });

  it("rejects a path with fewer than twenty points", () => {
    expect(
      roadSchema.safeParse({ ...makeRoad(), path: makeRoad().path.slice(0, 19) }).success,
    ).toBe(false);
  });

  it("rejects out-of-range path coordinates", () => {
    const road = makeRoad();
    const path = road.path.map((pair) => [...pair] as [number, number]);
    path[0] = [-7.79, 42.61];

    expect(roadSchema.safeParse({ ...road, path }).success).toBe(false);
  });

  it("rejects duplicate road ids", () => {
    const road = makeRoad();
    const result = roadListSchema.safeParse([road, { ...road }]);

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual([1, "id"]);
  });

  it("maps GeoJSON longitude-latitude pairs to latitude-longitude objects", () => {
    expect(
      roadPath({
        path: [
          [-8.1, 41.2],
          [-7.3, 40.4],
        ],
      }),
    ).toEqual([
      { lat: 41.2, lon: -8.1 },
      { lat: 40.4, lon: -7.3 },
    ]);
  });
});
