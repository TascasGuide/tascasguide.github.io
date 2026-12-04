import type { GpxDoc, GpxPoint } from "../domain/gpx.ts";
import { gpxFileName, toGpx } from "../domain/gpx.ts";
import type { Place } from "../domain/schema.ts";
import { download } from "./bits.tsx";

/** A house as a GPS point of interest: its name, and what to order as the description. */
export function gpxPoint(place: Place): GpxPoint {
  return {
    name: place.name,
    lat: place.lat,
    lon: place.lon,
    desc: `${place.city}. ${place.dishes.join(", ")}`,
  };
}

export function saveGpx(title: string, doc: Omit<GpxDoc, "name">): void {
  download(gpxFileName(title), toGpx({ name: title, ...doc }), "application/gpx+xml");
}
