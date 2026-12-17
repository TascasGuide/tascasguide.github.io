import { describe, expect, it } from "vitest";
import type { Filters } from "../src/domain/filter.ts";
import {
  activeCount,
  applyFilters,
  DEFAULT_FILTERS,
  fold,
  matches,
  matchesQuery,
  priceMidpoint,
  score,
  sortPlaces,
  toggleIn,
  typeCounts,
} from "../src/domain/filter.ts";
import type { Place, PlaceType } from "../src/domain/schema.ts";

function makePlace(overrides: Partial<Place> = {}): Place {
  return {
    id: "casa-teste",
    name: "Casa da Aldeia",
    city: "Braga",
    region: "Braga",
    type: "tasca",
    price: 2,
    lat: 41.55,
    lon: -8.42,
    dishes: ["Petiscos", "Bacalhau"],
    note: "Comida caseira",
    checked: "2026-11",
    ...overrides,
  };
}

function makeFilters(overrides: Partial<Filters> = {}): Filters {
  return { ...DEFAULT_FILTERS, ...overrides };
}

const ids = (places: readonly Place[]): string[] => places.map((place) => place.id);

describe("text folding and queries", () => {
  it("lowercases text and removes accents", () => {
    expect(fold("BRAGANÇA, À Mesa")).toBe("braganca, a mesa");
  });

  it("finds Bragança with case-insensitive, unaccented input", () => {
    const place = makePlace({ city: "Bragança", region: "Bragança" });

    expect(matchesQuery(place, "braganca")).toBe(true);
    expect(matchesQuery(place, "BRAGANCA")).toBe(true);
    expect(matchesQuery(place, "Bragança")).toBe(true);
  });

  it("requires every word, even when the words occur in different fields", () => {
    const place = makePlace({
      name: "Tasca da Sé",
      city: "Bragança",
      dishes: ["Posta à transmontana"],
    });

    expect(matchesQuery(place, "braganca tasca")).toBe(true);
    expect(matchesQuery(place, "braganca posta")).toBe(true);
    expect(matchesQuery(place, "braganca peixe")).toBe(false);
    expect(matchesQuery(place, "  \t ")).toBe(true);
  });
});

describe("matches", () => {
  it("filters by type, with an empty type list meaning all types", () => {
    const tasca = makePlace({ type: "tasca" });
    const regional = makePlace({ type: "regional" });

    expect(matches(tasca, makeFilters({ types: ["tasca"] }))).toBe(true);
    expect(matches(regional, makeFilters({ types: ["tasca"] }))).toBe(false);
    expect(matches(regional, makeFilters({ types: [] }))).toBe(true);
  });

  it("filters by exact region, with an empty region meaning all regions", () => {
    const place = makePlace({ region: "Bragança" });

    expect(matches(place, makeFilters({ region: "Bragança" }))).toBe(true);
    expect(matches(place, makeFilters({ region: "Braga" }))).toBe(false);
    expect(matches(place, makeFilters({ region: "" }))).toBe(true);
  });

  it("filters by price, with an empty price list meaning all prices", () => {
    const place = makePlace({ price: 2 });

    expect(matches(place, makeFilters({ prices: [1, 2] }))).toBe(true);
    expect(matches(place, makeFilters({ prices: [1] }))).toBe(false);
    expect(matches(place, makeFilters({ prices: [] }))).toBe(true);
  });

  it("keeps only houses known to open today when asked", () => {
    const restsMonday = makePlace({ closedDays: "Segunda" });
    const unknown = makePlace();
    const on = makeFilters({ openToday: true });

    expect(matches(restsMonday, on, 1)).toBe(false);
    expect(matches(restsMonday, on, 2)).toBe(true);
    expect(matches(unknown, on, 2)).toBe(false);
    expect(matches(restsMonday, makeFilters(), 1)).toBe(true);
    expect(ids(applyFilters([restsMonday, unknown], on, { today: 3 }))).toEqual([restsMonday.id]);
    expect(typeCounts([restsMonday, unknown], on, 1).tasca).toBe(0);
    expect(activeCount(on)).toBe(1);
  });

  it("filters special places only when requested", () => {
    const ordinary = makePlace();
    const special = makePlace({ special: true });

    expect(matches(ordinary, makeFilters({ special: true }))).toBe(false);
    expect(matches(special, makeFilters({ special: true }))).toBe(true);
    expect(matches(ordinary, makeFilters({ special: false }))).toBe(true);
  });

  it("enforces the minimum rating inclusively and excludes unrated places", () => {
    const unrated = makePlace();
    const below = makePlace({ rating: 4.4, reviews: 100 });
    const threshold = makePlace({ rating: 4.5, reviews: 100 });
    const minimum = makeFilters({ minRating: 4.5 });

    expect(matches(unrated, minimum)).toBe(false);
    expect(matches(below, minimum)).toBe(false);
    expect(matches(threshold, minimum)).toBe(true);
    expect(matches(unrated, makeFilters({ minRating: 0 }))).toBe(true);
  });

  it("combines every filter field", () => {
    const filters = makeFilters({
      q: "petiscos braganca",
      types: ["tasca"],
      region: "Bragança",
      prices: [2],
      special: true,
      minRating: 4.5,
    });
    const matching = makePlace({
      city: "Bragança",
      region: "Bragança",
      special: true,
      rating: 4.6,
      reviews: 200,
    });

    expect(matches(matching, filters)).toBe(true);
    expect(matches(makePlace({ ...matching, region: "Braga" }), filters)).toBe(false);
    expect(matches(makePlace({ ...matching, type: "peixe" }), filters)).toBe(false);
    expect(matches(makePlace({ ...matching, price: 1 }), filters)).toBe(false);
    const withoutSpecial = { ...matching };
    delete withoutSpecial.special;
    expect(matches(makePlace(withoutSpecial), filters)).toBe(false);
  });
});

describe("Bayesian score", () => {
  it("ranks a well-reviewed 4.8 above a 4.9 with only 30 reviews", () => {
    const smallSample = makePlace({ rating: 4.9, reviews: 30 });
    const popular = makePlace({ rating: 4.8, reviews: 2300 });

    expect(score(smallSample)).toBeLessThan(score(popular));
  });

  it("gives unrated places a score of 4.0", () => {
    expect(score(makePlace())).toBe(4);
  });
});

describe("sortPlaces", () => {
  const smallSample = makePlace({
    id: "small-sample",
    name: "Amostra Pequena",
    rating: 4.9,
    reviews: 30,
  });
  const popular = makePlace({
    id: "popular",
    name: "Casa Popular",
    rating: 4.8,
    reviews: 2300,
  });
  const unrated = makePlace({ id: "unrated", name: "Sem Classificação" });

  it("sorts recommended places by Bayesian score", () => {
    expect(ids(sortPlaces([smallSample, unrated, popular], "recommended"))).toEqual([
      "popular",
      "small-sample",
      "unrated",
    ]);
  });

  it("sorts names alphabetically", () => {
    const places = [
      makePlace({ id: "ze", name: "Zé do Pão" }),
      makePlace({ id: "alfa", name: "Alfa" }),
      makePlace({ id: "casa", name: "Casa Nova" }),
    ];

    expect(ids(sortPlaces(places, "name"))).toEqual(["alfa", "casa", "ze"]);
  });

  it("sorts by price and then by score", () => {
    const cheapLow = makePlace({ id: "cheap-low", price: 1, rating: 4.1, reviews: 1000 });
    const cheapHigh = makePlace({ id: "cheap-high", price: 1, rating: 4.6, reviews: 1000 });
    const expensive = makePlace({ id: "expensive", price: 2, rating: 5, reviews: 2000 });

    expect(ids(sortPlaces([expensive, cheapLow, cheapHigh], "price"))).toEqual([
      "cheap-high",
      "cheap-low",
      "expensive",
    ]);
  });

  it("sorts by the middle of the real price range before the tier", () => {
    const wideMeal = makePlace({
      id: "wide",
      price: 2,
      priceRange: [10, 30],
      rating: 5,
      reviews: 9,
    });
    const cheapRange = makePlace({ id: "cheap-range", price: 2, priceRange: [12, 14] });
    const tierOnly = makePlace({ id: "tier-only", price: 1 });
    const dearTier = makePlace({ id: "dear-tier", price: 2 });

    expect(ids(sortPlaces([dearTier, wideMeal, tierOnly, cheapRange], "price"))).toEqual([
      "tier-only",
      "cheap-range",
      "dear-tier",
      "wide",
    ]);
  });

  it("breaks price ties by tier, then score, then name", () => {
    const twoAtNine = makePlace({ id: "two", name: "Beta", price: 2, priceRange: [8, 10] });
    const oneAtNine = makePlace({ id: "one", name: "Zeta", price: 1 });
    const oneAtNineRated = makePlace({
      id: "rated",
      name: "Gama",
      price: 1,
      rating: 4.8,
      reviews: 500,
    });

    expect(ids(sortPlaces([twoAtNine, oneAtNine, oneAtNineRated], "price"))).toEqual([
      "rated",
      "one",
      "two",
    ]);
  });

  it("gives every house a price midpoint", () => {
    expect(priceMidpoint({ price: 1 })).toBe(9);
    expect(priceMidpoint({ price: 2 })).toBe(18);
    expect(priceMidpoint({ price: 2, priceRange: [15, 20] })).toBe(17.5);
  });

  it("sorts near places by distance when an origin is supplied", () => {
    const origin = { lat: 41.15, lon: -8.61 };
    const near = makePlace({ id: "near", lat: 41.151, lon: -8.611 });
    const middle = makePlace({ id: "middle", lat: 41.3, lon: -8.5 });
    const far = makePlace({ id: "far", lat: 41.8, lon: -6.8 });

    expect(ids(sortPlaces([far, middle, near], "near", origin))).toEqual(["near", "middle", "far"]);
  });

  it("falls back to recommended ordering for near without an origin", () => {
    expect(ids(sortPlaces([smallSample, unrated, popular], "near"))).toEqual([
      "popular",
      "small-sample",
      "unrated",
    ]);
    expect(ids(sortPlaces([smallSample, unrated, popular], "near", null))).toEqual([
      "popular",
      "small-sample",
      "unrated",
    ]);
  });
});

describe("applyFilters", () => {
  it("keeps only places inside the supplied bounds, including the edges", () => {
    const places = [
      makePlace({ id: "inside", name: "Dentro", lat: 40.5, lon: -8.5 }),
      makePlace({ id: "edge", name: "Borda", lat: 40, lon: -9 }),
      makePlace({ id: "south", name: "Sul", lat: 39.99, lon: -8.5 }),
      makePlace({ id: "east", name: "Este", lat: 40.5, lon: -7.99 }),
    ];
    const filters = makeFilters({ sort: "name" });

    expect(
      ids(
        applyFilters(places, filters, {
          bounds: { south: 40, west: -9, north: 41, east: -8 },
        }),
      ),
    ).toEqual(["edge", "inside"]);
    expect(ids(applyFilters(places, filters))).toEqual(["edge", "inside", "east", "south"]);
  });
});

describe("typeCounts", () => {
  it("ignores the type filter but honours every other filter", () => {
    const eligible: Partial<Place> = {
      region: "Braga",
      price: 1,
      special: true,
      rating: 4.6,
      reviews: 100,
      note: "Petiscos locais",
    };
    const ordinary = { ...eligible };
    delete ordinary.special;
    const unrated = { ...eligible };
    delete unrated.rating;
    delete unrated.reviews;
    const places = [
      makePlace({ ...eligible, id: "tasca", type: "tasca" }),
      makePlace({ ...eligible, id: "peixe", type: "peixe" }),
      makePlace({ ...eligible, id: "other-region", type: "carne", region: "Porto" }),
      makePlace({ ...eligible, id: "other-price", type: "sandes", price: 2 }),
      makePlace({
        ...eligible,
        id: "other-query",
        type: "regional",
        dishes: ["Outra especialidade"],
        note: "Outra comida",
      }),
      makePlace({ ...ordinary, id: "ordinary", type: "cachorro" }),
      makePlace({ ...unrated, id: "unrated" }),
    ];
    const filters = makeFilters({
      q: "petiscos",
      types: ["peixe"],
      region: "Braga",
      prices: [1],
      special: true,
      minRating: 4.5,
    });

    expect(typeCounts(places, filters)).toEqual({
      tasca: 1,
      sandes: 0,
      cachorro: 0,
      peixe: 1,
      carne: 0,
      regional: 0,
    });
  });
});

describe("filter state helpers", () => {
  it("counts narrowing filters but not sorting or blank text", () => {
    expect(activeCount(makeFilters())).toBe(0);
    expect(activeCount(makeFilters({ sort: "name" }))).toBe(0);
    expect(activeCount(makeFilters({ q: "   " }))).toBe(0);

    const oneOfEach = [
      makeFilters({ q: "bacalhau" }),
      makeFilters({ types: ["tasca"] }),
      makeFilters({ region: "Braga" }),
      makeFilters({ prices: [1] }),
      makeFilters({ special: true }),
      makeFilters({ minRating: 4.5 }),
    ];
    expect(oneOfEach.map(activeCount)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(
      activeCount(
        makeFilters({
          q: "bacalhau",
          types: ["tasca"],
          region: "Braga",
          prices: [1],
          special: true,
          minRating: 4.5,
          sort: "near",
        }),
      ),
    ).toBe(6);
  });

  it("toggles values in and out without losing the other values", () => {
    expect(toggleIn<PlaceType>(["tasca"], "peixe")).toEqual(["tasca", "peixe"]);
    expect(toggleIn<PlaceType>(["tasca", "peixe"], "tasca")).toEqual(["peixe"]);
  });
});
