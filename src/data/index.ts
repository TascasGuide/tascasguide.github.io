import type { Place } from "../domain/schema.ts";
import { placeListSchema, townOf } from "../domain/schema.ts";
import raw from "./places.json";

/** Every house in the guide, validated once at start-up. */
export const PLACES: readonly Place[] = placeListSchema.parse(raw);

export const PLACE_BY_ID: ReadonlyMap<string, Place> = new Map(PLACES.map((p) => [p.id, p]));

export const PLACE_IDS: ReadonlySet<string> = new Set(PLACE_BY_ID.keys());

/** Regions in alphabetical order, with the Galician neighbours last. */
export const REGIONS: readonly string[] = [...new Set(PLACES.map((p) => p.region))].sort(
  (a, b) => Number(a === "Galiza") - Number(b === "Galiza") || a.localeCompare(b, "pt"),
);

export const REGION_COUNT: ReadonlyMap<string, number> = PLACES.reduce(
  (counts, p) => counts.set(p.region, (counts.get(p.region) ?? 0) + 1),
  new Map<string, number>(),
);

export const TOWN_COUNT: number = new Set(PLACES.map((p) => `${townOf(p)}|${p.region}`)).size;

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-11" → "novembro de 2026". */
export function monthLabel(checked: string): string {
  const [year = "", month = ""] = checked.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} de ${year}` : checked;
}

/** The most recent verification month across the guide. */
export const EDITION: string = PLACES.reduce(
  (latest, p) => (p.checked > latest ? p.checked : latest),
  "",
);

export function placesOf(ids: readonly string[]): Place[] {
  return ids.flatMap((id) => {
    const place = PLACE_BY_ID.get(id);
    return place ? [place] : [];
  });
}
