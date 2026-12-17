import type { Filters, SortKey } from "./filter.ts";
import { DEFAULT_FILTERS, SORT_KEYS } from "./filter.ts";
import type { Plan } from "./moto.ts";
import { planToQuery, queryToPlan } from "./moto.ts";
import type { PlaceType, Price } from "./schema.ts";
import { PLACE_TYPES, PRICES } from "./schema.ts";

/** Where the person is in the guide. Lives in the URL hash so every screen can be shared. */
export type Loc =
  | { view: "explore"; filters: Filters }
  | { view: "place"; id: string }
  | { view: "routes" }
  | { view: "route"; id: string }
  | { view: "my-route"; shared: string[] | null }
  | { view: "moto"; plan: Plan }
  | { view: "road"; id: string }
  | { view: "saved" }
  | { view: "suggest"; prefill?: string | undefined }
  | { view: "about" };

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MIN_RATINGS = [4.5, 4.7];

function parseList(value: string | null): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function queryToFilters(query: string): Filters {
  const params = new URLSearchParams(query);
  const types = parseList(params.get("t")).filter((t): t is PlaceType =>
    (PLACE_TYPES as readonly string[]).includes(t),
  );
  const prices = parseList(params.get("p"))
    .map(Number)
    .filter((p): p is Price => (PRICES as readonly number[]).includes(p));
  const sortParam = params.get("s") ?? "";
  const sort = (SORT_KEYS as readonly string[]).includes(sortParam)
    ? (sortParam as SortKey)
    : DEFAULT_FILTERS.sort;
  const minRating = Number(params.get("m"));
  return {
    q: (params.get("q") ?? "").slice(0, 80),
    types: [...new Set(types)],
    region: (params.get("r") ?? "").slice(0, 40),
    prices: [...new Set(prices)].sort(),
    special: params.get("x") === "1",
    openToday: params.get("o") === "1",
    minRating: MIN_RATINGS.includes(minRating) ? minRating : 0,
    sort,
  };
}

export function filtersToQuery(f: Filters): string {
  const params = new URLSearchParams();
  if (f.q.trim() !== "") params.set("q", f.q.trim());
  if (f.types.length > 0) params.set("t", f.types.join(","));
  if (f.region !== "") params.set("r", f.region);
  if (f.prices.length > 0) params.set("p", [...f.prices].sort().join(","));
  if (f.special) params.set("x", "1");
  if (f.openToday) params.set("o", "1");
  if (f.minRating > 0) params.set("m", String(f.minRating));
  if (f.sort !== DEFAULT_FILTERS.sort) params.set("s", f.sort);
  return params.toString();
}

export function parseHash(hash: string): Loc {
  const raw = hash.replace(/^#/, "");
  const queryStart = raw.indexOf("?");
  const path = (queryStart === -1 ? raw : raw.slice(0, queryStart)).replace(/^\/+|\/+$/g, "");
  const query = queryStart === -1 ? "" : raw.slice(queryStart + 1);
  const [head = "", tail = ""] = path.split("/");

  if (head === "casa" && ID_PATTERN.test(tail)) return { view: "place", id: tail };
  if (head === "rotas" && tail === "minha") {
    // A house listed twice in a hand-made link is still one stop.
    const shared = [
      ...new Set(
        parseList(new URLSearchParams(query).get("s")).filter((id) => ID_PATTERN.test(id)),
      ),
    ];
    return { view: "my-route", shared: shared.length > 0 ? shared : null };
  }
  if (head === "rotas" && ID_PATTERN.test(tail)) return { view: "route", id: tail };
  if (head === "rotas") return { view: "routes" };
  if (head === "moto" && ID_PATTERN.test(tail)) return { view: "road", id: tail };
  if (head === "moto") return { view: "moto", plan: queryToPlan(query) };
  if (head === "guardados") return { view: "saved" };
  if (head === "sugerir") {
    // A search that found nothing hands its words over as the name of the house to suggest.
    const prefill = (new URLSearchParams(query).get("q") ?? "").trim().slice(0, 80).trim();
    return prefill === "" ? { view: "suggest" } : { view: "suggest", prefill };
  }
  if (head === "sobre") return { view: "about" };
  return { view: "explore", filters: queryToFilters(query) };
}

export function toHash(loc: Loc): string {
  switch (loc.view) {
    case "explore": {
      const query = filtersToQuery(loc.filters);
      return query === "" ? "#/" : `#/?${query}`;
    }
    case "place":
      return `#/casa/${loc.id}`;
    case "routes":
      return "#/rotas";
    case "route":
      return `#/rotas/${loc.id}`;
    case "my-route":
      return loc.shared && loc.shared.length > 0
        ? `#/rotas/minha?s=${loc.shared.join(",")}`
        : "#/rotas/minha";
    case "moto": {
      const query = planToQuery(loc.plan);
      return query === "" ? "#/moto" : `#/moto?${query}`;
    }
    case "road":
      return `#/moto/${loc.id}`;
    case "saved":
      return "#/guardados";
    case "suggest": {
      const prefill = loc.prefill?.trim() ?? "";
      return prefill === "" ? "#/sugerir" : `#/sugerir?${new URLSearchParams({ q: prefill })}`;
    }
    case "about":
      return "#/sobre";
  }
}
