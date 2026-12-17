import { describe, expect, it } from "vitest";
import type { Filters } from "../src/domain/filter.ts";
import { DEFAULT_FILTERS } from "../src/domain/filter.ts";
import { filtersToQuery, parseHash, queryToFilters, toHash } from "../src/domain/url.ts";

const explore = (filters: Filters = DEFAULT_FILTERS) => ({ view: "explore", filters });

describe("parseHash", () => {
  it("parses every public view", () => {
    expect(parseHash("")).toEqual(explore());
    expect(parseHash("#/")).toEqual(explore());
    expect(parseHash("#/?q=bacalhau")).toEqual(explore({ ...DEFAULT_FILTERS, q: "bacalhau" }));
    expect(parseHash("#/casa/o-copinhos-braganca")).toEqual({
      view: "place",
      id: "o-copinhos-braganca",
    });
    expect(parseHash("#/rotas")).toEqual({ view: "routes" });
    expect(parseHash("#/rotas/classico")).toEqual({ view: "route", id: "classico" });
    expect(parseHash("#/rotas/minha")).toEqual({ view: "my-route", shared: null });
    expect(parseHash("#/rotas/minha?s=o-copinhos-braganca,tasca-noz-braganca")).toEqual({
      view: "my-route",
      shared: ["o-copinhos-braganca", "tasca-noz-braganca"],
    });
    expect(parseHash("#/guardados")).toEqual({ view: "saved" });
    expect(parseHash("#/sobre")).toEqual({ view: "about" });
  });

  it.each(["not-a-view", "#/desconhecido", "#/casa/", "#/casa/NOT_VALID"])(
    "falls back safely for garbage or an invalid place id: %s",
    (hash) => {
      expect(parseHash(hash)).toEqual(explore());
    },
  );

  it("falls back to the routes index for an invalid curated-route id", () => {
    expect(parseHash("#/rotas/NOT_VALID")).toEqual({ view: "routes" });
  });

  it("drops invalid shared-route ids and uses null when none remain", () => {
    expect(parseHash("#/rotas/minha?s=valid-place,NOT_VALID,also-valid")).toEqual({
      view: "my-route",
      shared: ["valid-place", "also-valid"],
    });
    expect(parseHash("#/rotas/minha?s=NOT_VALID,also%20bad")).toEqual({
      view: "my-route",
      shared: null,
    });
  });
});

describe("query filters", () => {
  it("drops unknown types, prices (the old third tier too), sort orders and minimum ratings", () => {
    expect(
      queryToFilters(
        "q=petiscos&t=tasca,desconhecido,peixe,tasca&p=3,9,1,foo,3&r=Braga&x=1&o=1&s=desconhecido&m=4.9",
      ),
    ).toEqual({
      q: "petiscos",
      types: ["tasca", "peixe"],
      region: "Braga",
      prices: [1],
      special: true,
      openToday: true,
      minRating: 0,
      sort: "recommended",
    });
  });

  it.each([4.5, 4.7])("accepts the supported minimum rating %f", (minRating) => {
    expect(queryToFilters(`m=${minRating}`).minRating).toBe(minRating);
  });

  it("round-trips several complete canonical filter objects", () => {
    const filters: Filters[] = [
      { ...DEFAULT_FILTERS },
      {
        q: "bacalhau à Braga",
        types: ["tasca", "regional"],
        region: "Braga",
        prices: [1],
        special: true,
        openToday: true,
        minRating: 4.7,
        sort: "near",
      },
      {
        q: "posta",
        types: ["carne"],
        region: "Bragança",
        prices: [2],
        special: false,
        openToday: false,
        minRating: 4.5,
        sort: "name",
      },
      {
        q: "",
        types: [],
        region: "Viseu",
        prices: [1, 2],
        special: true,
        openToday: true,
        minRating: 0,
        sort: "price",
      },
    ];

    for (const filter of filters) {
      expect(queryToFilters(filtersToQuery(filter))).toEqual(filter);
    }
  });
});

describe("toHash", () => {
  it.each([
    "#/",
    "#/?q=bacalhau",
    "#/casa/o-copinhos-braganca",
    "#/rotas",
    "#/rotas/classico",
    "#/rotas/minha",
    "#/rotas/minha?s=o-copinhos-braganca,tasca-noz-braganca",
    "#/guardados",
    "#/sugerir",
    "#/sugerir?q=Bem-Haja",
    "#/sugerir?q=Bem+Haja",
    "#/sugerir?q=Casa+%C2%ABXico%C2%BB+%26+Filhos",
    "#/sobre",
  ])("round-trips the canonical hash %s", (hash) => {
    expect(toHash(parseHash(hash))).toBe(hash);
  });
});

describe("suggest pre-fill", () => {
  it("reads the name to suggest from q, trimmed", () => {
    expect(parseHash("#/sugerir")).toEqual({ view: "suggest" });
    expect(parseHash("#/sugerir?q=Bem+Haja")).toEqual({ view: "suggest", prefill: "Bem Haja" });
    expect(parseHash("#/sugerir?q=%20%20Bem-Haja%20")).toEqual({
      view: "suggest",
      prefill: "Bem-Haja",
    });
  });

  it("leaves prefill out when q is empty or only spaces", () => {
    expect(parseHash("#/sugerir?q=")).toStrictEqual({ view: "suggest" });
    expect(parseHash("#/sugerir?q=%20%20")).toStrictEqual({ view: "suggest" });
    expect(parseHash("#/sugerir?x=1")).toStrictEqual({ view: "suggest" });
  });

  it("clips a pre-filled name to 80 characters", () => {
    const long = "a".repeat(120);
    expect(parseHash(`#/sugerir?q=${long}`)).toEqual({ view: "suggest", prefill: "a".repeat(80) });
  });

  it("writes the plain address when there is nothing to pre-fill", () => {
    expect(toHash({ view: "suggest" })).toBe("#/sugerir");
    expect(toHash({ view: "suggest", prefill: undefined })).toBe("#/sugerir");
    expect(toHash({ view: "suggest", prefill: "   " })).toBe("#/sugerir");
    expect(toHash({ view: "suggest", prefill: " Bem Haja " })).toBe("#/sugerir?q=Bem+Haja");
  });
});
