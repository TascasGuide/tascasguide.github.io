import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LatLon } from "../../src/domain/geo.ts";
import { haversineKm } from "../../src/domain/geo.ts";
import type { Road } from "../../src/domain/moto.ts";
import { roadListSchema } from "../../src/domain/moto.ts";
import type { Place } from "../../src/domain/schema.ts";
import { placeListSchema, townOf } from "../../src/domain/schema.ts";

export { ROUTES } from "../../src/data/routes.ts";
export type { CuratedRoute } from "../../src/data/routes.ts";
export type { Place, Road };

// The page's own data modules import their JSON the way only a bundler allows, so the browser
// tests read the same two files directly and run them through the page's own schemas.
function readJson(relative: string): unknown {
  return JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8"));
}

export const PLACES: readonly Place[] = placeListSchema.parse(
  readJson("../../src/data/places.json"),
);
export const PLACE_BY_ID: ReadonlyMap<string, Place> = new Map(PLACES.map((p) => [p.id, p]));
export const ROADS: readonly Road[] = roadListSchema.parse(readJson("../../src/data/roads.json"));

export function place(id: string): Place {
  const found = PLACE_BY_ID.get(id);
  if (!found) throw new Error(`Unknown test place: ${id}`);
  return found;
}

export function places(ids: readonly string[]): Place[] {
  return ids.map(place);
}

/** How the page hands a house to Google Maps: name, town, country. */
export function mapsText(p: Place): string {
  return `${p.name}, ${townOf(p)}, ${p.country ?? "Portugal"}`;
}

/** "N222 Régua → Pinhão" → "n222-regua-pinhao.gpx", written independently of the page. */
export function gpxName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug}.gpx`;
}

/* ---------- Geometry, written independently of src/domain/path.ts ---------- */

export interface Along {
  offKm: number;
  atKm: number;
}

function toLocalKm(origin: LatLon, p: LatLon): [number, number] {
  const kmPerDegLat = 111.19;
  const kmPerDegLon = 111.19 * Math.cos((origin.lat * Math.PI) / 180);
  return [(p.lon - origin.lon) * kmPerDegLon, (p.lat - origin.lat) * kmPerDegLat];
}

/** Where a point sits against a line: how far off it is and how far along (km from the start). */
export function alongLine(path: readonly LatLon[], point: LatLon): Along {
  let best: Along = { offKm: Infinity, atKm: 0 };
  let walked = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (!a || !b) continue;
    const length = haversineKm(a, b);
    const [bx, by] = toLocalKm(a, b);
    const [px, py] = toLocalKm(a, point);
    const squared = bx * bx + by * by;
    const t = squared === 0 ? 0 : Math.min(1, Math.max(0, (px * bx + py * by) / squared));
    const offKm = Math.hypot(px - t * bx, py - t * by);
    if (offKm < best.offKm) best = { offKm, atKm: walked + t * length };
    walked += length;
  }
  return best;
}

export function lineKm(path: readonly LatLon[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (a && b) total += haversineKm(a, b);
  }
  return total;
}

export interface Corridor {
  /** Houses certainly inside the corridor, in riding order. */
  sure: (Along & { place: Place })[];
  /** Houses so close to the edge that rounding on either side may decide. */
  edge: Set<string>;
}

/** The houses within `reachKm` of a line, in the order a rider meets them. */
export function corridor(path: readonly LatLon[], reachKm: number, margin = 0.15): Corridor {
  const sure: Corridor["sure"] = [];
  const edge = new Set<string>();
  for (const candidate of PLACES) {
    const at = alongLine(path, candidate);
    if (Math.abs(at.offKm - reachKm) <= margin) edge.add(candidate.id);
    else if (at.offKm < reachKm) sure.push({ ...at, place: candidate });
  }
  sure.sort((a, b) => a.atKm - b.atKm);
  return { sure, edge };
}

/** Standard encoded-polyline decoder (Valhalla uses six decimals). */
export function decodePolyline(encoded: string, precision = 6): LatLon[] {
  const factor = 10 ** precision;
  const points: LatLon[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = (): number => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    lon += next();
    points.push({ lat: lat / factor, lon: lon / factor });
  }
  return points;
}

/* ---------- The towns the planner offers with no network ---------- */

const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface Town extends LatLon {
  name: string;
}

export const TOWNS: readonly Town[] = [
  ...PLACES.reduce((towns, p) => {
    const town = townOf(p);
    const area = p.country ?? p.region;
    const name = town === area ? town : `${town}, ${area}`;
    const entry = towns.get(name) ?? { lat: 0, lon: 0, n: 0 };
    towns.set(name, { lat: entry.lat + p.lat, lon: entry.lon + p.lon, n: entry.n + 1 });
    return towns;
  }, new Map<string, { lat: number; lon: number; n: number }>()),
]
  .map(([name, sum]) => ({ name, lat: sum.lat / sum.n, lon: sum.lon / sum.n }))
  .sort((a, b) => a.name.localeCompare(b.name, "pt"));

export function town(name: string): Town {
  const found = TOWNS.find((t) => t.name === name);
  if (!found) throw new Error(`Unknown test town: ${name}`);
  return found;
}

/** Towns whose name starts with what was typed, then those that contain it: at most `limit`. */
export function townsMatching(query: string, limit = 5): string[] {
  const q = fold(query).trim();
  const starts = TOWNS.filter((t) => fold(t.name).startsWith(q));
  const contains = TOWNS.filter((t) => !fold(t.name).startsWith(q) && fold(t.name).includes(q));
  return [...starts, ...contains].slice(0, limit).map((t) => t.name);
}
