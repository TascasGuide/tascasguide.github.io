import type { LatLon } from "./geo.ts";
import { haversineKm, roadKm } from "./geo.ts";
import type { Place } from "./schema.ts";
import { townOf } from "./schema.ts";

export type TravelMode = "car" | "foot";

/** Planning speeds: mixed national roads and motorway by car, an unhurried walk on foot. */
const SPEED_KMH: Record<TravelMode, number> = { car: 68, foot: 4.5 };
const MIN_LEG_MINUTES: Record<TravelMode, number> = { car: 2, foot: 1 };

export interface Leg {
  km: number;
  minutes: number;
}

export function legBetween(a: LatLon, b: LatLon, mode: TravelMode): Leg {
  const km = roadKm(a, b);
  const minutes = Math.max(MIN_LEG_MINUTES[mode], Math.round((km / SPEED_KMH[mode]) * 60));
  return { km, minutes };
}

export interface RouteStats {
  /** One leg per consecutive pair of stops: `legs[i]` goes from stop i to stop i + 1. */
  legs: Leg[];
  km: number;
  minutes: number;
}

export function routeStats(stops: readonly LatLon[], mode: TravelMode): RouteStats {
  const legs: Leg[] = [];
  for (let i = 1; i < stops.length; i += 1) {
    const from = stops[i - 1];
    const to = stops[i];
    if (from && to) legs.push(legBetween(from, to, mode));
  }
  return {
    legs,
    km: legs.reduce((sum, leg) => sum + leg.km, 0),
    minutes: legs.reduce((sum, leg) => sum + leg.minutes, 0),
  };
}

function pathLength(stops: readonly LatLon[]): number {
  let total = 0;
  for (let i = 1; i < stops.length; i += 1) {
    const from = stops[i - 1];
    const to = stops[i];
    if (from && to) total += haversineKm(from, to);
  }
  return total;
}

/**
 * Reorders stops into a short open path that still starts at the first stop: nearest-neighbour
 * to build it, then 2-opt to untangle crossings. Good enough for a dozen lunch stops; it is not
 * an exact solver.
 */
export function optimizeOrder<T extends LatLon>(stops: readonly T[]): T[] {
  const start = stops[0];
  if (!start || stops.length < 3) return [...stops];

  const remaining = stops.slice(1);
  const path: T[] = [start];
  let current: T = start;
  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestKm = Infinity;
    remaining.forEach((candidate, index) => {
      const km = haversineKm(current, candidate);
      if (km < bestKm) {
        bestKm = km;
        bestIndex = index;
      }
    });
    const [next] = remaining.splice(bestIndex, 1);
    if (!next) break;
    path.push(next);
    current = next;
  }

  let best = path;
  let bestLength = pathLength(best);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < best.length - 1; i += 1) {
      for (let j = i + 1; j < best.length; j += 1) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        const length = pathLength(candidate);
        if (length < bestLength - 1e-9) {
          best = candidate;
          bestLength = length;
          improved = true;
        }
      }
    }
  }
  return best;
}

type Nameable = Pick<Place, "name" | "city" | "country">;

/** What we hand to Google Maps to find the house: its name, town and country. */
export function mapsQuery(place: Nameable): string {
  return `${place.name}, ${townOf(place)}, ${place.country ?? "Portugal"}`;
}

/** Google Maps search page for the house — no API key involved. */
export function mapsSearchUrl(place: Nameable): string {
  const params = new URLSearchParams({ api: "1", query: mapsQuery(place), hl: "pt-PT" });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

const TRAVEL_PARAM: Record<TravelMode, string> = { car: "driving", foot: "walking" };

/** Directions from wherever the person is to this house. */
export function mapsDirectionsToUrl(place: Nameable, mode: TravelMode = "car"): string {
  const params = new URLSearchParams({
    api: "1",
    destination: mapsQuery(place),
    travelmode: TRAVEL_PARAM[mode],
    hl: "pt-PT",
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Google Maps accepts an origin, a destination and up to 9 waypoints in one link. */
export const MAX_POINTS_PER_LINK = 11;

/**
 * Multi-stop directions through every stop, in order. Routes longer than one link can hold are
 * split into consecutive links; each link starts where the previous one ended.
 */
export function mapsRouteUrls(stops: readonly Nameable[], mode: TravelMode = "car"): string[] {
  if (stops.length < 2) return [];
  const urls: string[] = [];
  for (let start = 0; start < stops.length - 1; start += MAX_POINTS_PER_LINK - 1) {
    const chunk = stops.slice(start, start + MAX_POINTS_PER_LINK);
    const origin = chunk[0];
    const destination = chunk[chunk.length - 1];
    if (!origin || !destination || chunk.length < 2) break;
    const params = new URLSearchParams({
      api: "1",
      origin: mapsQuery(origin),
      destination: mapsQuery(destination),
      travelmode: TRAVEL_PARAM[mode],
      hl: "pt-PT",
    });
    const waypoints = chunk.slice(1, -1).map(mapsQuery);
    if (waypoints.length > 0) params.set("waypoints", waypoints.join("|"));
    urls.push(`https://www.google.com/maps/dir/?${params.toString()}`);
  }
  return urls;
}

/**
 * Directions along a road given as coordinates rather than house names. Google takes at most
 * nine waypoints, so longer lists are thinned evenly, keeping both ends.
 */
export function mapsPathUrl(points: readonly LatLon[]): string | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;
  const middle = points.slice(1, -1);
  const room = MAX_POINTS_PER_LINK - 2;
  const vias =
    middle.length <= room
      ? middle
      : Array.from(
          { length: room },
          (_, i) => middle[Math.round((i * (middle.length - 1)) / (room - 1))],
        ).filter((p): p is LatLon => p !== undefined);
  const at = (p: LatLon): string => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const params = new URLSearchParams({
    api: "1",
    origin: at(first),
    destination: at(last),
    travelmode: "driving",
    hl: "pt-PT",
  });
  if (vias.length > 0) params.set("waypoints", vias.map(at).join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
