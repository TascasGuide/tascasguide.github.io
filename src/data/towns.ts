import { fold } from "../domain/filter.ts";
import type { Spot } from "../domain/moto.ts";
import { townOf } from "../domain/schema.ts";
import { PLACES } from "./index.ts";

/** One spot per town in the guide, placed at the middle of its houses. Works with no network. */
export const TOWN_SPOTS: readonly Spot[] = [
  ...PLACES.reduce((towns, place) => {
    const town = townOf(place);
    const area = place.country ?? place.region;
    const name = town === area ? town : `${town}, ${area}`;
    const entry = towns.get(name) ?? { lat: 0, lon: 0, n: 0 };
    towns.set(name, { lat: entry.lat + place.lat, lon: entry.lon + place.lon, n: entry.n + 1 });
    return towns;
  }, new Map<string, { lat: number; lon: number; n: number }>()),
]
  .map(([name, sum]) => ({ name, lat: sum.lat / sum.n, lon: sum.lon / sum.n }))
  .sort((a, b) => a.name.localeCompare(b.name, "pt"));

/** Towns of the guide whose name starts with, or contains, what was typed. */
export function matchTowns(query: string, limit: number): Spot[] {
  const q = fold(query).trim();
  if (q === "") return [];
  const starts = TOWN_SPOTS.filter((spot) => fold(spot.name).startsWith(q));
  const contains = TOWN_SPOTS.filter(
    (spot) => !fold(spot.name).startsWith(q) && fold(spot.name).includes(q),
  );
  return [...starts, ...contains].slice(0, Math.max(0, limit));
}
