import { z } from "zod";
import type { LatLon } from "../domain/geo.ts";
import type { Ride } from "../domain/moto.ts";
import { decodePolyline, simplifyPath } from "../domain/path.ts";
import { ApiError, request } from "./http.ts";

/**
 * Motorcycle routing from Valhalla, on the public server FOSSGIS runs for OpenStreetMap. It is
 * free, needs no key, and is offered without guarantees: when it does not answer, the planner
 * falls back to a straight line and says so.
 */
const ENDPOINT = "https://valhalla1.openstreetmap.de/route";

/** Keep roughly one point every 30 m of deviation: plenty for a 5 km corridor. */
const TOLERANCE_KM = 0.03;

export function routeUrl(from: LatLon, to: LatLon, backRoads: boolean): string {
  const query = {
    locations: [
      { lat: from.lat, lon: from.lon },
      { lat: to.lat, lon: to.lon },
    ],
    costing: "motorcycle",
    costing_options: { motorcycle: backRoads ? { use_highways: 0, use_tolls: 0 } : {} },
    units: "kilometers",
    directions_type: "none",
  };
  return `${ENDPOINT}?json=${encodeURIComponent(JSON.stringify(query))}`;
}

const routeSchema = z.object({
  trip: z.object({
    summary: z.object({ length: z.number().positive(), time: z.number().positive() }),
    legs: z.array(z.object({ shape: z.string().min(1) })).min(1),
  }),
});

export function parseRoute(json: unknown): Ride {
  const parsed = routeSchema.safeParse(json);
  if (!parsed.success) throw new ApiError("broken", "unexpected routing payload");
  const { summary, legs } = parsed.data.trip;
  const path = simplifyPath(
    legs.flatMap((leg) => decodePolyline(leg.shape, 6)),
    TOLERANCE_KM,
  );
  if (path.length < 2) throw new ApiError("broken", "route has no geometry");
  return { path, km: summary.length, minutes: summary.time / 60, routed: true };
}

export async function fetchRide(
  from: LatLon,
  to: LatLon,
  backRoads: boolean,
  signal: AbortSignal,
): Promise<Ride> {
  return parseRoute(await request(routeUrl(from, to, backRoads), { signal, timeoutMs: 20_000 }));
}
