import { z } from "zod";
import type { LatLon } from "./geo.ts";
import { roadKm } from "./geo.ts";
import { mapsSearchUrl } from "./route.ts";
import type { Place } from "./schema.ts";

/* ---------- A ride: from somewhere to somewhere, with lunch on the way ---------- */

/** A named point on the map: a town picked from the search, or "where I am". */
export interface Spot extends LatLon {
  name: string;
}

/** How far off the route a house may be, in km. */
export const DETOURS = [2, 5, 10] as const;
export type Detour = (typeof DETOURS)[number];

export interface Plan {
  from: Spot | null;
  to: Spot | null;
  detour: Detour;
  /** Keep the route off motorways (the default: nobody rides the A4 for fun). */
  backRoads: boolean;
  /** Departure time as "HH:MM", or "" when the person has not said. */
  depart: string;
  /** Only show houses the group reaches at lunchtime. Needs `depart`. */
  lunchOnly: boolean;
}

export const DEFAULT_PLAN: Plan = {
  from: null,
  to: null,
  detour: 5,
  backRoads: true,
  depart: "",
  lunchOnly: false,
};

// Rides start anywhere in Iberia, even if lunch is in the north.
const SPOT_LAT = { min: 35.5, max: 44.5 };
const SPOT_LON = { min: -10.5, max: 4.5 };
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidSpot(spot: LatLon): boolean {
  return (
    Number.isFinite(spot.lat) &&
    Number.isFinite(spot.lon) &&
    spot.lat >= SPOT_LAT.min &&
    spot.lat <= SPOT_LAT.max &&
    spot.lon >= SPOT_LON.min &&
    spot.lon <= SPOT_LON.max
  );
}

/** "41.14961,-8.61099,Porto" — the name comes last because it may contain commas. */
function spotToParam(spot: Spot): string {
  return `${spot.lat.toFixed(5)},${spot.lon.toFixed(5)},${spot.name}`;
}

function paramToSpot(value: string | null): Spot | null {
  if (!value) return null;
  const [lat = "", lon = "", ...rest] = value.split(",");
  const spot = {
    lat: Number(lat),
    lon: Number(lon),
    name: rest.join(",").trim().slice(0, 80) || "Ponto no mapa",
  };
  return lat !== "" && lon !== "" && isValidSpot(spot) ? spot : null;
}

export function planToQuery(plan: Plan): string {
  const params = new URLSearchParams();
  if (plan.from) params.set("de", spotToParam(plan.from));
  if (plan.to) params.set("para", spotToParam(plan.to));
  if (plan.detour !== DEFAULT_PLAN.detour) params.set("d", String(plan.detour));
  if (!plan.backRoads) params.set("ae", "1");
  if (CLOCK.test(plan.depart)) params.set("h", plan.depart.replace(":", ""));
  if (plan.lunchOnly && CLOCK.test(plan.depart)) params.set("a", "1");
  return params.toString();
}

export function queryToPlan(query: string): Plan {
  const params = new URLSearchParams(query);
  const detour = Number(params.get("d"));
  const hour = params.get("h") ?? "";
  const depart = /^\d{4}$/.test(hour) ? `${hour.slice(0, 2)}:${hour.slice(2)}` : "";
  const validDepart = CLOCK.test(depart) ? depart : "";
  return {
    from: paramToSpot(params.get("de")),
    to: paramToSpot(params.get("para")),
    detour: (DETOURS as readonly number[]).includes(detour)
      ? (detour as Detour)
      : DEFAULT_PLAN.detour,
    backRoads: params.get("ae") !== "1",
    depart: validDepart,
    lunchOnly: params.get("a") === "1" && validDepart !== "",
  };
}

/* ---------- Times ---------- */

/** "09:30" → 570. Returns null for anything that is not a time of day. */
export function minutesOfDay(clock: string): number | null {
  const match = CLOCK.exec(clock);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 760 → "12:40". Wraps past midnight. */
export function clockOf(minutes: number): string {
  const day = 24 * 60;
  const total = ((Math.round(minutes) % day) + day) % day;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Riding time to a point `atKm` along a route, assuming an even pace. */
export function minutesTo(atKm: number, totalKm: number, totalMinutes: number): number {
  if (totalKm <= 0) return 0;
  return totalMinutes * Math.min(1, Math.max(0, atKm / totalKm));
}

/** Groups stop for fuel, photos and stragglers: add ten minutes for every hour in the saddle. */
export const GROUP_PACE = 1 + 10 / 60;

/** Kitchens in these houses serve lunch from noon and are closing by half past two. */
export const LUNCH = { from: 12 * 60, until: 14 * 60 + 30 };

export function isLunchtime(minuteOfDay: number): boolean {
  return minuteOfDay >= LUNCH.from && minuteOfDay <= LUNCH.until;
}

/* ---------- When the routing service is unreachable ---------- */

const FALLBACK_KMH = 60;

export interface Ride {
  path: LatLon[];
  km: number;
  minutes: number;
  /** False when this is only a straight line between the two ends. */
  routed: boolean;
}

export function straightRide(from: LatLon, to: LatLon): Ride {
  const km = roadKm(from, to);
  return { path: [from, to], km, minutes: (km / FALLBACK_KMH) * 60, routed: false };
}

/* ---------- Telling the group ---------- */

export interface GroupNote {
  place: Pick<Place, "name" | "city" | "country" | "address" | "cashOnly" | "bookAhead">;
  /** Link to the house in the guide. */
  url: string;
  /** Expected arrival, as "HH:MM". */
  arrival?: string;
}

/** The message that goes into the group chat: where lunch is, and how to get there. */
export function groupMessage({ place, url, arrival }: GroupNote): string {
  const lines = [`Almoço do passeio: ${place.name}, ${place.city}`];
  if (place.address) lines.push(place.address);
  if (arrival) lines.push(`Chegada prevista: ${arrival}`);
  if (place.cashOnly) lines.push("Só aceita dinheiro.");
  if (place.bookAhead) lines.push("Convém reservar.");
  lines.push(`Ficha: ${url}`, `Google Maps: ${mapsSearchUrl(place)}`);
  return lines.join("\n");
}

export function whatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/* ---------- Riding roads ---------- */

const LAT = z.number().min(39.5).max(42.6);
const LON = z.number().min(-9.6).max(-6.0);

export const roadSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  /** Road number as signposted: "N222". */
  ref: z.string().min(1),
  /** "Régua → Pinhão". */
  title: z.string().min(1),
  region: z.string().min(1),
  summary: z.string().min(1).max(260),
  caution: z.string().min(1).max(260).optional(),
  waypoints: z.array(z.strictObject({ name: z.string().min(1), lat: LAT, lon: LON })).min(2),
  km: z.number().int().positive(),
  /** [longitude, latitude] pairs along the road. */
  path: z.array(z.tuple([LON, LAT])).min(20),
  sources: z.array(z.url()).min(1),
});

export type Road = z.infer<typeof roadSchema>;

export const roadListSchema = z.array(roadSchema).superRefine((roads, ctx) => {
  const seen = new Set<string>();
  roads.forEach((road, index) => {
    if (seen.has(road.id)) {
      ctx.addIssue({ code: "custom", message: `duplicate id "${road.id}"`, path: [index, "id"] });
    }
    seen.add(road.id);
  });
});

export function roadPath(road: Pick<Road, "path">): LatLon[] {
  return road.path.map(([lon, lat]) => ({ lat, lon }));
}
