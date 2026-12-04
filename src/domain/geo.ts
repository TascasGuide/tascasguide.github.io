export interface LatLon {
  lat: number;
  lon: number;
}

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance in km. */
export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Roads in the north of Portugal wind: on average the drive is about 28% longer than the straight
 * line. This is an estimate for planning, not a routed distance.
 */
export const ROAD_FACTOR = 1.28;

export function roadKm(a: LatLon, b: LatLon): number {
  return haversineKm(a, b) * ROAD_FACTOR;
}

/** "850 m", "4,2 km", "37 km" — Portuguese decimal comma. */
export function formatKm(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/** "25 min", "1 h", "2 h 40". */
export function formatDuration(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

export function boundsOf(points: readonly LatLon[]): Bounds | null {
  const first = points[0];
  if (!first) return null;
  const bounds: Bounds = { south: first.lat, north: first.lat, west: first.lon, east: first.lon };
  for (const p of points) {
    bounds.south = Math.min(bounds.south, p.lat);
    bounds.north = Math.max(bounds.north, p.lat);
    bounds.west = Math.min(bounds.west, p.lon);
    bounds.east = Math.max(bounds.east, p.lon);
  }
  return bounds;
}

export function inBounds(p: LatLon, b: Bounds): boolean {
  return p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;
}

export interface Nearby<T> {
  item: T;
  km: number;
}

/** The `limit` items closest to `origin` by estimated road distance, nearest first. */
export function nearestTo<T extends LatLon>(
  origin: LatLon,
  items: readonly T[],
  limit: number,
): Nearby<T>[] {
  return items
    .map((item) => ({ item, km: roadKm(origin, item) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, Math.max(0, limit));
}
