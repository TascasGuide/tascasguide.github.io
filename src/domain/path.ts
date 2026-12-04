import type { LatLon } from "./geo.ts";
import { haversineKm } from "./geo.ts";

/** Where a point sits relative to a path: how far off it is, and how far along. */
export interface Along {
  /** Shortest distance from the point to the path, in km. */
  offKm: number;
  /** Distance from the start of the path to the nearest point on it, in km. */
  atKm: number;
}

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON = 111.32;

/** Length of the path up to each of its points; the last value is the whole length. */
export function cumulativeKm(path: readonly LatLon[]): number[] {
  const out: number[] = [];
  let total = 0;
  path.forEach((point, index) => {
    const previous = path[index - 1];
    if (previous) total += haversineKm(previous, point);
    out.push(total);
  });
  return out;
}

export function pathKm(path: readonly LatLon[]): number {
  return cumulativeKm(path).at(-1) ?? 0;
}

/**
 * Projects `point` onto the nearest stretch of `path`. Segments are short, so each one is
 * treated as flat ground around its start; that is accurate to a few metres at these latitudes.
 * `cumulative` is `cumulativeKm(path)`, passed in so many points can share it.
 */
export function locateOnPath(
  path: readonly LatLon[],
  cumulative: readonly number[],
  point: LatLon,
): Along | null {
  const first = path[0];
  if (!first) return null;
  if (path.length === 1) return { offKm: haversineKm(first, point), atKm: 0 };

  let best: Along = { offKm: Infinity, atKm: 0 };
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (!a || !b) continue;
    const lonScale = KM_PER_DEG_LON * Math.cos((a.lat * Math.PI) / 180);
    const bx = (b.lon - a.lon) * lonScale;
    const by = (b.lat - a.lat) * KM_PER_DEG_LAT;
    const px = (point.lon - a.lon) * lonScale;
    const py = (point.lat - a.lat) * KM_PER_DEG_LAT;
    const lengthSq = bx * bx + by * by;
    const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, (px * bx + py * by) / lengthSq));
    const offKm = Math.hypot(px - t * bx, py - t * by);
    if (offKm < best.offKm) {
      const startKm = cumulative[i - 1] ?? 0;
      const endKm = cumulative[i] ?? startKm;
      best = { offKm, atKm: startKm + t * (endKm - startKm) };
    }
  }
  return best;
}

export interface OnTheWay<T> extends Along {
  item: T;
}

/** The items within `maxOffKm` of the path, in the order you would pass them. */
export function alongPath<T extends LatLon>(
  path: readonly LatLon[],
  items: readonly T[],
  maxOffKm: number,
): OnTheWay<T>[] {
  const cumulative = cumulativeKm(path);
  const found: OnTheWay<T>[] = [];
  for (const item of items) {
    const at = locateOnPath(path, cumulative, item);
    if (at && at.offKm <= maxOffKm) found.push({ item, ...at });
  }
  return found.sort((a, b) => a.atKm - b.atKm || a.offKm - b.offKm);
}

/**
 * Douglas–Peucker: drops points that sit within `toleranceKm` of the line between their
 * neighbours. Routing services return thousands of points; the map and the corridor search need
 * a few hundred.
 */
export function simplifyPath<T extends LatLon>(path: readonly T[], toleranceKm: number): T[] {
  if (path.length < 3 || toleranceKm <= 0) return [...path];
  const keep = new Array<boolean>(path.length).fill(false);
  keep[0] = true;
  keep[path.length - 1] = true;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length > 0) {
    const span = stack.pop();
    if (!span) break;
    const [from, to] = span;
    const a = path[from];
    const b = path[to];
    if (!a || !b || to - from < 2) continue;
    const chord = [a, b];
    const chordKm = [0, haversineKm(a, b)];
    let worst = -1;
    let worstOff = toleranceKm;
    for (let i = from + 1; i < to; i += 1) {
      const point = path[i];
      if (!point) continue;
      const off = locateOnPath(chord, chordKm, point)?.offKm ?? 0;
      if (off > worstOff) {
        worst = i;
        worstOff = off;
      }
    }
    if (worst !== -1) {
      keep[worst] = true;
      stack.push([from, worst], [worst, to]);
    }
  }
  return path.filter((_, index) => keep[index]);
}

/** Decodes Google's encoded polyline format (Valhalla uses it with six decimals). */
export function decodePolyline(encoded: string, precision = 6): LatLon[] {
  const factor = 10 ** precision;
  const points: LatLon[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (index >= encoded.length) return null;
      const byte = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
      if (byte < 0x20) break;
    }
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    const dLat = next();
    const dLon = next();
    if (dLat === null || dLon === null) break;
    lat += dLat;
    lon += dLon;
    points.push({ lat: lat / factor, lon: lon / factor });
  }
  return points;
}
