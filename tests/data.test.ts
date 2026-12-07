import { describe, expect, it } from "vitest";
import raw from "../src/data/places.json";
import { ROUTES } from "../src/data/routes.ts";
import type { Place } from "../src/domain/schema.ts";
import { placeListSchema, placeSchema } from "../src/domain/schema.ts";

function makePlace(overrides: Partial<Place> = {}): Place {
  return {
    id: "casa-teste",
    name: "Casa Teste",
    city: "Braga",
    region: "Braga",
    type: "tasca",
    price: 2,
    lat: 41.55,
    lon: -8.42,
    dishes: ["Petiscos"],
    note: "Comida caseira",
    checked: "2026-11",
    ...overrides,
  };
}

describe("places dataset", () => {
  it("parses with placeListSchema", () => {
    const parsed = placeListSchema.safeParse(raw);

    expect(parsed.success).toBe(true);
  });

  it("has only the two price tiers", () => {
    expect(raw.filter((place) => (place.price as number) === 3).map((place) => place.id)).toEqual(
      [],
    );
  });

  it("keeps every real price range inside its tier", () => {
    const places = placeListSchema.parse(raw);
    const outOfTier = places.filter(({ price, priceRange }) => {
      if (!priceRange) return false;
      const [low, high] = priceRange;
      return price === 1 ? low > 12 || high > 16 : high <= 12;
    });

    expect(outOfTier.map((place) => place.id)).toEqual([]);
  });

  it("has a real price range and sources for nearly every house", () => {
    const places = placeListSchema.parse(raw);

    expect(places.filter((place) => place.priceRange).length).toBeGreaterThanOrEqual(215);
    expect(places.filter((place) => place.sources).length).toBeGreaterThanOrEqual(220);
  });

  it("has unique place ids", () => {
    const placeIds = raw.map((place) => place.id);

    expect(new Set(placeIds).size).toBe(placeIds.length);
  });
});

describe("curated routes", () => {
  it("only references places that exist in the dataset", () => {
    const knownIds = new Set(raw.map((place) => place.id));
    const missing = ROUTES.flatMap((route) =>
      route.days.flatMap((day) =>
        day.stops.filter((id) => !knownIds.has(id)).map((id) => `${route.id}: ${id}`),
      ),
    );

    expect(missing).toEqual([]);
  });

  it("has at least two stops on every route day", () => {
    const shortDays = ROUTES.flatMap((route) =>
      route.days.filter((day) => day.stops.length < 2).map((day) => `${route.id}: ${day.title}`),
    );

    expect(shortDays).toEqual([]);
  });

  it("has unique route ids", () => {
    const routeIds = ROUTES.map((route) => route.id);

    expect(new Set(routeIds).size).toBe(routeIds.length);
  });
});

describe("place schema invariants", () => {
  it("rejects a rating without reviews and reviews without a rating", () => {
    expect(placeListSchema.safeParse([makePlace({ rating: 4.5 })]).success).toBe(false);
    expect(placeListSchema.safeParse([makePlace({ reviews: 100 })]).success).toBe(false);
    expect(placeListSchema.safeParse([makePlace({ rating: 4.5, reviews: 100 })]).success).toBe(
      true,
    );
  });

  it('requires region "Galiza" and country "Espanha" together', () => {
    expect(placeListSchema.safeParse([makePlace({ region: "Galiza" })]).success).toBe(false);
    expect(
      placeListSchema.safeParse([makePlace({ region: "Braga", country: "Espanha" })]).success,
    ).toBe(false);
    expect(
      placeListSchema.safeParse([makePlace({ region: "Galiza", country: "Espanha" })]).success,
    ).toBe(true);
  });

  it("rejects coordinates outside the guide area", () => {
    const invalidCoordinates: Partial<Place>[] = [
      { lat: 39.49 },
      { lat: 42.61 },
      { lon: -9.31 },
      { lon: -5.99 },
    ];

    for (const coordinates of invalidCoordinates) {
      expect(placeListSchema.safeParse([makePlace(coordinates)]).success).toBe(false);
    }
  });

  it("rejects a third price tier and a price range that runs backwards", () => {
    expect(placeSchema.safeParse({ ...makePlace(), price: 3 }).success).toBe(false);
    expect(placeSchema.safeParse(makePlace({ priceRange: [18, 12] })).success).toBe(false);
    expect(placeSchema.safeParse(makePlace({ priceRange: [12.5, 18] })).success).toBe(false);
    expect(placeSchema.safeParse(makePlace({ priceRange: [12, 12] })).success).toBe(true);
    expect(placeSchema.safeParse(makePlace({ priceRange: [12, 18] })).success).toBe(true);
  });

  it("rejects unknown keys", () => {
    const candidate = { ...makePlace(), unexpected: "not allowed" };

    expect(placeSchema.safeParse(candidate).success).toBe(false);
  });
});
