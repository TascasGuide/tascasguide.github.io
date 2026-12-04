import type { LatLon } from "../domain/geo.ts";
import type { Road } from "../domain/moto.ts";
import { roadListSchema, roadPath } from "../domain/moto.ts";
import type { OnTheWay } from "../domain/path.ts";
import { alongPath, cumulativeKm, locateOnPath } from "../domain/path.ts";
import type { Place } from "../domain/schema.ts";
import { PLACES } from "./index.ts";
import raw from "./roads.json";

/** A house counts as "on" a road when it is within this many km of it. */
export const ROAD_REACH_KM = 5;

export interface RoadEntry {
  road: Road;
  path: LatLon[];
  /** Houses of the guide along the road, in riding order. */
  stops: OnTheWay<Place>[];
}

/** Riding roads, validated once at start-up, each with the houses along it. */
export const ROADS: readonly RoadEntry[] = roadListSchema.parse(raw).map((road) => {
  const path = roadPath(road);
  return { road, path, stops: alongPath(path, PLACES, ROAD_REACH_KM) };
});

export const ROAD_BY_ID: ReadonlyMap<string, RoadEntry> = new Map(
  ROADS.map((entry) => [entry.road.id, entry]),
);

/** The riding roads that pass close to a house. */
export function roadsNear(place: LatLon): RoadEntry[] {
  return ROADS.filter((entry) => {
    const at = locateOnPath(entry.path, cumulativeKm(entry.path), place);
    return at !== null && at.offKm <= ROAD_REACH_KM;
  });
}
