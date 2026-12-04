import { z } from "zod";
import type { Spot } from "../domain/moto.ts";
import { isValidSpot } from "../domain/moto.ts";
import { request } from "./http.ts";

/**
 * Town search from Photon (komoot's free geocoder over OpenStreetMap). Used only to complete
 * what the person types in the ride planner; towns already in the guide are matched offline.
 */
const ENDPOINT = "https://photon.komoot.io/api/";
const IBERIA = "-10.5,35.5,4.5,44.5";

export function searchUrl(query: string): string {
  const params = new URLSearchParams({ q: query, limit: "6", bbox: IBERIA });
  for (const layer of ["city", "district", "locality"]) params.append("layer", layer);
  return `${ENDPOINT}?${params.toString()}`;
}

const photonSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({
        name: z.string().optional(),
        county: z.string().optional(),
        state: z.string().optional(),
        countrycode: z.string().optional(),
      }),
    }),
  ),
});

const COUNTRY: Record<string, string> = { ES: "Espanha", FR: "França" };

/** Turns Photon's answer into spots labelled "Mirandela, Bragança". Unusable rows are dropped. */
export function parseSpots(json: unknown): Spot[] {
  const parsed = photonSchema.safeParse(json);
  if (!parsed.success) return [];
  const seen = new Set<string>();
  const spots: Spot[] = [];
  for (const feature of parsed.data.features) {
    const { name, county, state, countrycode } = feature.properties;
    if (!name) continue;
    const area = county && county !== name ? county : state && state !== name ? state : "";
    const country = countrycode ? (COUNTRY[countrycode.toUpperCase()] ?? "") : "";
    const label = [name, area, country].filter(Boolean).join(", ");
    const [lon, lat] = feature.geometry.coordinates;
    const spot = { name: label, lat, lon };
    if (seen.has(label) || !isValidSpot(spot)) continue;
    seen.add(label);
    spots.push(spot);
  }
  return spots;
}

export async function searchSpots(query: string, signal: AbortSignal): Promise<Spot[]> {
  return parseSpots(await request(searchUrl(query), { signal, timeoutMs: 8_000 }));
}
