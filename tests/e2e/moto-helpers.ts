import type { Locator, Page } from "@playwright/test";
import { z } from "zod";
import type { LatLon } from "../../src/domain/geo.ts";
import type { Corridor, Place, Town } from "./guide-data.ts";
import { corridor, decodePolyline, lineKm } from "./guide-data.ts";
import { VALHALLA_ANSWER } from "./route-helpers.ts";
import { expect } from "./support/app.ts";

/* ---------- The recorded routing answer: Porto → Vila Real ---------- */

const answerSchema = z.object({
  trip: z.object({
    summary: z.object({ length: z.number(), time: z.number() }),
    legs: z.array(z.object({ shape: z.string() })),
  }),
});
const recorded = answerSchema.parse(VALHALLA_ANSWER).trip;

/** The road line as the server drew it, before the page thins it out. */
export const RECORDED_PATH: LatLon[] = recorded.legs.flatMap((leg) => decodePolyline(leg.shape, 6));
export const RECORDED_KM = recorded.summary.length;
export const RECORDED_MINUTES = recorded.summary.time / 60;

/** Ten minutes of stops for every hour in the saddle, as the guide's own footnote says. */
export const GROUP_FACTOR = 1 + 10 / 60;

export function clock(minutes: number): string {
  const total = Math.round(minutes);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function minutesOf(hhmm: string): number {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
}

/** "3 h 59" or "42 min", written independently of the page. */
export function duration(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  if (total < 60) return `${total} min`;
  const rest = total % 60;
  const hours = Math.floor(total / 60);
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

/** "850 m", "4,2 km", "37 km": distances as the guide writes them, with a decimal comma. */
export function kmText(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/** Planning figures for a chain of stops, worked out here and not by the page. */
export function legFigures(
  stops: readonly LatLon[],
  mode: "car" | "foot",
): { legs: { km: number; minutes: number }[]; km: number; minutes: number } {
  const legs: { km: number; minutes: number }[] = [];
  for (let i = 1; i < stops.length; i += 1) {
    const a = stops[i - 1];
    const b = stops[i];
    if (!a || !b) continue;
    // Roads wind: 28% longer than the crow flies; 68 km/h by car, 4.5 km/h on foot.
    const km = lineKm([a, b]) * 1.28;
    const minutes = Math.max(
      mode === "car" ? 2 : 1,
      Math.round((km / (mode === "car" ? 68 : 4.5)) * 60),
    );
    legs.push({ km, minutes });
  }
  return {
    legs,
    km: legs.reduce((sum, leg) => sum + leg.km, 0),
    minutes: legs.reduce((sum, leg) => sum + leg.minutes, 0),
  };
}

/* ---------- The plan in the address ---------- */

export interface PlanOptions {
  from?: Town | { name: string; lat: number; lon: number };
  to?: Town | { name: string; lat: number; lon: number };
  detour?: 2 | 5 | 10;
  /** false puts "avoid motorways" off, which the address spells `ae=1`. */
  avoidMotorways?: boolean;
  depart?: string;
  lunchOnly?: boolean;
}

const spotParam = (spot: { name: string; lat: number; lon: number }): string =>
  `${spot.lat.toFixed(5)},${spot.lon.toFixed(5)},${spot.name}`;

export function planHash(options: PlanOptions = {}): string {
  const params = new URLSearchParams();
  if (options.from) params.set("de", spotParam(options.from));
  if (options.to) params.set("para", spotParam(options.to));
  if (options.detour && options.detour !== 5) params.set("d", String(options.detour));
  if (options.avoidMotorways === false) params.set("ae", "1");
  if (options.depart) params.set("h", options.depart.replace(":", ""));
  if (options.lunchOnly) params.set("a", "1");
  const query = params.toString();
  return query === "" ? "#/moto" : `#/moto?${query}`;
}

/** The query of a guide address, as a plain object: "#/moto?de=…&d=10" → { de: "…", d: "10" }. */
export function hashParams(address: string): Record<string, string> {
  const hash = address.includes("#") ? address.slice(address.indexOf("#")) : address;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  return Object.fromEntries(new URLSearchParams(query));
}

export function pageParams(page: Page): Record<string, string> {
  return hashParams(page.url());
}

/* ---------- Reading the list of houses on a ride or a road ---------- */

export interface RowFacts {
  id: string;
  name: string;
  /** "km 84", the rounded distance from the start. */
  km: number;
  /** Distance from the line in km, 0 for "à beira da estrada". */
  off: number;
  /** Arrival as minutes of the day, or null when the row shows none. */
  arrival: number | null;
  /** The bold arrival is highlighted as a lunchtime arrival. */
  lunch: boolean;
  number: number | null;
}

const rowSchema = z.object({
  href: z.string(),
  name: z.string(),
  ride: z.string(),
  lunch: z.boolean(),
  n: z.string(),
});

/** Rows of a ride or road, with what each one says about where it sits. */
export async function readRows(scope: Locator): Promise<RowFacts[]> {
  const raw = await scope.locator(".list--route > .row").evaluateAll((rows) =>
    rows.map((row) => ({
      href: row.querySelector(".row__main")?.getAttribute("href") ?? "",
      name: row.querySelector(".row__name")?.textContent ?? "",
      ride: row.querySelector(".row__ride")?.textContent ?? "",
      lunch: row.querySelector("b.is-lunch") !== null,
      n: row.querySelector(".row__n")?.textContent ?? "",
    })),
  );
  return z
    .array(rowSchema)
    .parse(raw)
    .map((row) => {
      const km = /km (\d+)/.exec(row.ride);
      const near = /a ([\d,]+) (km|m) d[oa] /.exec(row.ride);
      const arrival = /chegada (\d\d):(\d\d)/.exec(row.ride);
      let off = 0;
      if (near) {
        const value = Number((near[1] ?? "0").replace(",", "."));
        off = near[2] === "m" ? value / 1000 : value;
      } else {
        expect(row.ride, `${row.name} is either on the road or at a distance`).toContain(
          "à beira da estrada",
        );
      }
      return {
        id: row.href.replace(/^#\/casa\//, ""),
        name: row.name,
        km: Number(km?.[1] ?? Number.NaN),
        off,
        arrival: arrival ? Number(arrival[1]) * 60 + Number(arrival[2]) : null,
        lunch: row.lunch,
        number: row.n === "" ? null : Number(row.n),
      };
    });
}

export interface ExpectedStop {
  place: Place;
  /** Km from the start of the line, scaled to the length shown on the page. */
  km: number;
  off: number;
  arrival: number | null;
}

export interface ExpectedList {
  sure: ExpectedStop[];
  edge: Set<string>;
}

/**
 * The houses within `reach` km of a line, in riding order, worked out here and not by the page.
 * `shownKm` and `shownMinutes` are the figures the page puts on the ride (the line is drawn
 * from thinned-out points, so the page rescales positions to the routed length).
 */
export function expectedStops(
  line: readonly LatLon[],
  reach: number,
  shownKm: number,
  shownMinutes: number,
  depart: string | null,
  margin = 0.15,
): ExpectedList {
  const found: Corridor = corridor(line, reach, margin);
  const drawn = lineKm(line);
  const start = depart ? minutesOf(depart) : null;
  return {
    edge: found.edge,
    sure: found.sure.map((stop) => ({
      place: stop.place,
      km: (stop.atKm / drawn) * shownKm,
      off: stop.offKm,
      arrival: start === null ? null : start + (stop.atKm / drawn) * shownMinutes * GROUP_FACTOR,
    })),
  };
}

/**
 * The page's list must hold every house that is certainly inside the corridor, in the same
 * order, and nothing but those and the few that sit right on its edge. For each house the
 * figures the row shows must match.
 */
export function expectRowsMatch(
  actual: readonly RowFacts[],
  expected: ExpectedList,
  options: { arrivals: boolean; offTolerance?: number },
): void {
  const ids = actual.map((row) => row.id);
  const sureIds = expected.sure.map((stop) => stop.place.id);
  for (const id of sureIds) expect(ids, `${id} is missing from the list`).toContain(id);
  for (const id of ids) {
    expect(
      new Set([...sureIds, ...expected.edge]).has(id),
      `${id} is in the list but is not within reach`,
    ).toBe(true);
  }
  // Riding order. Houses in the same street are metres apart and may swap places, so only
  // pairs that are clearly apart along the road must come in the right order.
  const position = new Map(ids.map((id, index) => [id, index]));
  for (const [i, earlier] of expected.sure.entries()) {
    for (const later of expected.sure.slice(i + 1)) {
      if (later.km - earlier.km < 1) continue;
      expect(
        position.get(earlier.place.id) ?? -1,
        `${earlier.place.name} comes before ${later.place.name}`,
      ).toBeLessThan(position.get(later.place.id) ?? -1);
    }
  }
  for (let i = 1; i < actual.length; i += 1) {
    expect(actual[i]?.km ?? 0, "kilometres never go back").toBeGreaterThanOrEqual(
      actual[i - 1]?.km ?? 0,
    );
  }
  for (const stop of expected.sure) {
    const row = actual.find((entry) => entry.id === stop.place.id);
    if (!row) continue;
    expect(row.name).toBe(stop.place.name);
    expect(Math.abs(row.km - stop.km), `km of ${row.name}`).toBeLessThanOrEqual(1.01);
    // The page says "à beira da estrada" under 300 m and gives a distance above that.
    if (stop.off < 0.28) {
      expect(row.off, `${row.name} is at the roadside`).toBe(0);
    } else if (stop.off > 0.32) {
      expect(Math.abs(row.off - stop.off), `distance of ${row.name}`).toBeLessThanOrEqual(
        options.offTolerance ?? 0.1,
      );
    }
    if (options.arrivals) {
      expect(row.arrival, `arrival at ${row.name}`).not.toBeNull();
      expect(
        Math.abs((row.arrival ?? 0) - (stop.arrival ?? 0)),
        `arrival ${row.name}`,
      ).toBeLessThanOrEqual(2);
    } else {
      expect(row.arrival, `${row.name} shows no arrival without a departure time`).toBeNull();
    }
  }
}

/* ---------- The planner ---------- */

export function combo(page: Page, label: "De" | "Para"): Locator {
  return page.getByRole("combobox", { name: label, exact: true });
}

export function options(page: Page): Locator {
  return page.getByRole("option");
}

/** Types the start of a town and picks the named suggestion. */
export async function pickTown(
  page: Page,
  label: "De" | "Para",
  typed: string,
  suggestion: string,
): Promise<void> {
  await combo(page, label).fill(typed);
  await page.getByRole("option", { name: suggestion, exact: true }).click();
  await expect(combo(page, label)).toHaveValue(suggestion);
}

export function result(page: Page): Locator {
  return page.getByRole("region", { name: "Casas a caminho" });
}

/** The figure under "Percurso", "Em grupo" or "A caminho" at the top of a result. */
export function fact(scope: Locator, label: string): Locator {
  return scope.locator(".facts > div").filter({ hasText: label }).locator("dd");
}

/** The departure time box ("Hora de saída"); the lunch box's hint mentions it too. */
export function timeInput(page: Page): Locator {
  return page.getByLabel("Hora de saída", { exact: true });
}
