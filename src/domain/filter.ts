import type { Bounds, LatLon } from "./geo.ts";
import { haversineKm, inBounds } from "./geo.ts";
import type { Weekday } from "./hours.ts";
import { isOpenOn, lisbonWeekday } from "./hours.ts";
import type { Place, PlaceType, Price } from "./schema.ts";
import { PLACE_TYPES, TYPE_LABEL } from "./schema.ts";

export const SORT_KEYS = ["recommended", "near", "price", "name"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABEL: Record<SortKey, string> = {
  recommended: "Recomendadas",
  near: "Mais perto de mim",
  price: "Mais baratas",
  name: "A–Z",
};

export interface Filters {
  /** Free text: every word must match the name, town, region, dishes, note or type. */
  q: string;
  /** Empty means every type. */
  types: PlaceType[];
  /** Empty means every region. */
  region: string;
  /** Empty means every price tier. */
  prices: Price[];
  /** Only the "experiências diferentes". */
  special: boolean;
  /** Only houses known not to rest today. */
  openToday: boolean;
  /** 0 means no minimum. */
  minRating: number;
  sort: SortKey;
}

export const DEFAULT_FILTERS: Filters = {
  q: "",
  types: [],
  region: "",
  prices: [],
  special: false,
  openToday: false,
  minRating: 0,
  sort: "recommended",
};

/** Lowercase and strip accents, so "braganca" finds "Bragança". */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const haystacks = new WeakMap<Place, string>();

function haystackOf(place: Place): string {
  let hay = haystacks.get(place);
  if (hay === undefined) {
    hay = fold(
      [place.name, place.city, place.region, place.country ?? "", TYPE_LABEL[place.type]]
        .concat(place.dishes)
        .concat(place.note)
        .join(" "),
    );
    haystacks.set(place, hay);
  }
  return hay;
}

export function matchesQuery(place: Place, q: string): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = haystackOf(place);
  return words.every((word) => hay.includes(word));
}

/** `today` is the weekday "open today" is checked against; it defaults to today in Portugal. */
export function matches(place: Place, f: Filters, today?: Weekday): boolean {
  if (f.types.length > 0 && !f.types.includes(place.type)) return false;
  if (f.region !== "" && place.region !== f.region) return false;
  if (f.prices.length > 0 && !f.prices.includes(place.price)) return false;
  if (f.special && place.special !== true) return false;
  if (f.openToday && isOpenOn(place, today ?? lisbonWeekday()) !== true) return false;
  if (f.minRating > 0 && (place.rating ?? 0) < f.minRating) return false;
  return matchesQuery(place, f.q);
}

/**
 * Bayesian average: the rating is pulled towards 4.0 with the weight of 100 reviews, so a house
 * with 4.9 from 30 reviews does not outrank one with 4.8 from 2300. Unrated houses score 4.0.
 */
export function score(place: Pick<Place, "rating" | "reviews">): number {
  const reviews = place.reviews ?? 0;
  const rating = place.rating ?? 0;
  return (rating * reviews + 4 * 100) / (reviews + 100);
}

const byName = (a: Place, b: Place): number => a.name.localeCompare(b.name, "pt");

/** Middle of the typical bill per person; the middle of the tier where we have no range. */
export function priceMidpoint(place: Pick<Place, "price" | "priceRange">): number {
  if (place.priceRange) return (place.priceRange[0] + place.priceRange[1]) / 2;
  return place.price === 1 ? 9 : 18;
}

export function sortPlaces(
  places: readonly Place[],
  sort: SortKey,
  origin?: LatLon | null,
): Place[] {
  const out = [...places];
  switch (sort) {
    case "name":
      return out.sort(byName);
    case "price":
      return out.sort(
        (a, b) =>
          priceMidpoint(a) - priceMidpoint(b) ||
          a.price - b.price ||
          score(b) - score(a) ||
          byName(a, b),
      );
    case "near":
      if (origin) {
        const km = new Map(out.map((p) => [p, haversineKm(origin, p)]));
        return out.sort((a, b) => (km.get(a) ?? 0) - (km.get(b) ?? 0) || byName(a, b));
      }
      return out.sort((a, b) => score(b) - score(a) || byName(a, b));
    case "recommended":
      return out.sort(
        (a, b) => score(b) - score(a) || (b.reviews ?? 0) - (a.reviews ?? 0) || byName(a, b),
      );
  }
}

export interface ApplyOptions {
  origin?: LatLon | null;
  /** When given, keep only the places inside these bounds. */
  bounds?: Bounds | null;
  /** The weekday "open today" means. Defaults to today in Portugal. */
  today?: Weekday;
}

export function applyFilters(
  places: readonly Place[],
  f: Filters,
  options: ApplyOptions = {},
): Place[] {
  const { bounds, origin } = options;
  const today = options.today ?? lisbonWeekday();
  const kept = places.filter((p) => matches(p, f, today) && (!bounds || inBounds(p, bounds)));
  return sortPlaces(kept, f.sort, origin);
}

/** Places per type under every filter except the type filter itself — for the counts on the tabs. */
export function typeCounts(
  places: readonly Place[],
  f: Filters,
  today: Weekday = lisbonWeekday(),
): Record<PlaceType, number> {
  const counts = Object.fromEntries(PLACE_TYPES.map((t) => [t, 0])) as Record<PlaceType, number>;
  const withoutTypes: Filters = { ...f, types: [] };
  for (const place of places) {
    if (matches(place, withoutTypes, today)) counts[place.type] += 1;
  }
  return counts;
}

/** How many filters narrow the list (sort order does not count). */
export function activeCount(f: Filters): number {
  return (
    (f.q.trim() !== "" ? 1 : 0) +
    (f.types.length > 0 ? 1 : 0) +
    (f.region !== "" ? 1 : 0) +
    (f.prices.length > 0 ? 1 : 0) +
    (f.special ? 1 : 0) +
    (f.openToday ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0)
  );
}

export function toggleIn<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}
