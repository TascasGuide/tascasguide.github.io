import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type {
  Browser,
  BrowserContext,
  Download,
  Locator,
  Page,
  Route,
  TestInfo,
} from "@playwright/test";
import { z } from "zod";
import type { Place } from "./guide-data.ts";
import { mapsText } from "./guide-data.ts";

export { place, places } from "./guide-data.ts";
import { expect, isPhone } from "./support/app.ts";

export const ORIGIN = "http://localhost:8080";
export const STORAGE_KEY = "tascas-do-norte:v1";

/* ---------- Phone and desktop: the map is a screen of its own on a phone ---------- */

export async function showMap(page: Page): Promise<void> {
  const map = page.locator(".map");
  if (isPhone(page) && !(await map.isVisible())) {
    await page.getByRole("button", { name: /^Mapa/ }).click();
  }
  await expect(map).toBeVisible();
}

export async function showList(page: Page): Promise<void> {
  if (isPhone(page) && (await page.locator(".map").isVisible())) {
    await page.getByRole("button", { name: "Lista", exact: true }).click();
  }
  await expect(page.locator(".panel__scroll")).toBeVisible();
}

/* ---------- The page's own lists ---------- */

/** Rows of a list of houses (a route, a road, a ride), in the order they are drawn. */
export function rowsIn(scope: Locator | Page): Locator {
  return scope.locator(".list--route > .row");
}

export function rowNames(scope: Locator | Page): Locator {
  return rowsIn(scope).locator(".row__name");
}

export function toasts(page: Page): Locator {
  return page.locator(".toasts");
}

export function openHouseHeading(page: Page): Locator {
  return page.locator(".detail h1");
}

/* ---------- The map: DOM pins and marks, and a line drawn on a canvas ---------- */

const HIDE_MAP_OVERLAYS =
  ".maplibregl-marker,.maplibregl-ctrl,.map__tools,.map__follow,.map-card,.map-toggle,.toasts{visibility:hidden!important}";

/** Centre of an element on the page, in CSS pixels. */
async function centreOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error("Map element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The line a map draws is canvas artwork, not DOM. Take one screenshot of the canvas with the
 * pins hidden and count the guide's blue pixels near the middle of each given element, which are
 * the places the line has to pass through. Also returns how many blue pixels the canvas holds.
 */
export async function blueLineNear(
  page: Page,
  anchors: readonly Locator[],
  radius = 16,
): Promise<{ near: number[]; total: number }> {
  const canvas = page.locator(".maplibregl-canvas");
  const canvasBox = await canvas.boundingBox();
  if (!canvasBox) throw new Error("The map has no canvas");
  const centres = await Promise.all(
    anchors.map(async (anchor) => {
      const centre = await centreOf(anchor);
      return { x: centre.x - canvasBox.x, y: centre.y - canvasBox.y };
    }),
  );
  const style = await page.addStyleTag({ content: HIDE_MAP_OVERLAYS });
  try {
    const png = await canvas.screenshot();
    return await page.evaluate(
      async ({ base64, points, reach, width }) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const copy = document.createElement("canvas");
        copy.width = bitmap.width;
        copy.height = bitmap.height;
        const context = copy.getContext("2d");
        if (!context) return { near: points.map(() => 0), total: 0 };
        context.drawImage(bitmap, 0, 0);
        const scale = bitmap.width / width;
        const { data } = context.getImageData(0, 0, copy.width, copy.height);
        const isBlue = (offset: number): boolean => {
          const r = data[offset] ?? 0;
          const g = data[offset + 1] ?? 0;
          const b = data[offset + 2] ?? 0;
          return b > 120 && r < 120 && g < 140 && b > r * 1.6;
        };
        let total = 0;
        for (let i = 0; i < data.length; i += 4) if (isBlue(i)) total += 1;
        const near = points.map((point) => {
          let count = 0;
          const cx = point.x * scale;
          const cy = point.y * scale;
          const r = reach * scale;
          for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(copy.height, cy + r); y++) {
            for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(copy.width, cx + r); x++) {
              if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && isBlue((y * copy.width + x) * 4)) {
                count += 1;
              }
            }
          }
          return count;
        });
        return { near, total };
      },
      { base64: png.toString("base64"), points: centres, reach: radius, width: canvasBox.width },
    );
  } finally {
    await style.evaluate((node: Element) => node.remove());
  }
}

/** The line passes through every anchor (a stop, an end of a ride) and is more than a speck. */
export async function expectLineThrough(
  page: Page,
  anchors: readonly Locator[],
  minTotal = 40,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const { near, total } = await blueLineNear(page, anchors);
        return near.every((count) => count >= 3) && total >= minTotal ? "line" : { near, total };
      },
      { message: "the blue line runs through the stops", timeout: 10_000 },
    )
    .toBe("line");
}

export async function expectNoLine(page: Page): Promise<void> {
  await expect
    .poll(async () => (await blueLineNear(page, [])).total, { message: "no line is drawn" })
    .toBeLessThan(10);
}

/** The map's numbered pins: one per stop, with the number of its place in the route. */
export function numberedPins(page: Page): Locator {
  return page.locator(".map .pin--num");
}

export function pinOf(page: Page, name: string): Locator {
  return page.locator(".map").getByRole("button", { name, exact: true });
}

export async function expectNumberedPins(page: Page, stops: readonly Place[]): Promise<void> {
  await showMap(page);
  await expect(numberedPins(page)).toHaveCount(stops.length);
  for (const [index, stop] of stops.entries()) {
    await expect(pinOf(page, stop.name).locator(".pin--num")).toHaveText(String(index + 1));
  }
}

/* ---------- Google Maps links ---------- */

/** Splits a long route the way the page does: 11 points to a link, each starting where the last ended. */
export function expectedMapsChunks<T>(stops: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < stops.length - 1; start += 10) {
    chunks.push(stops.slice(start, start + 11));
  }
  return chunks;
}

export function expectDirectionsUrl(
  actualUrl: string,
  stops: readonly Place[],
  mode: "car" | "foot",
): void {
  const url = new URL(actualUrl);
  expect(url.origin).toBe("https://www.google.com");
  expect(url.pathname).toBe("/maps/dir/");
  expect(url.searchParams.get("api")).toBe("1");
  expect(url.searchParams.get("hl")).toBe("pt-PT");
  expect(url.searchParams.get("travelmode")).toBe(mode === "car" ? "driving" : "walking");
  const first = stops[0];
  const last = stops.at(-1);
  if (!first || !last) throw new Error("A directions URL needs at least two stops");
  expect(url.searchParams.get("origin")).toBe(mapsText(first));
  expect(url.searchParams.get("destination")).toBe(mapsText(last));
  const waypoints = url.searchParams.get("waypoints");
  expect(waypoints === null ? [] : waypoints.split("|")).toEqual(stops.slice(1, -1).map(mapsText));
}

/** A Google Maps link opens a new tab, and that tab must not get hold of the guide's window. */
export async function expectExternalLink(link: Locator): Promise<void> {
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /(^|\s)noopener(\s|$)/);
}

/** Checks every Google Maps button on a route so that, read in order, they cover the stops. */
export async function expectMapsLinks(
  scope: Locator,
  stops: readonly Place[],
  mode: "car" | "foot",
  label: string | RegExp,
): Promise<void> {
  const links = scope.getByRole("link", { name: label });
  const chunks = expectedMapsChunks(stops);
  await expect(links).toHaveCount(chunks.length);
  for (const [index, chunk] of chunks.entries()) {
    const link = links.nth(index);
    await expectExternalLink(link);
    expectDirectionsUrl((await link.getAttribute("href")) ?? "", chunk, mode);
    if (chunks.length > 1) {
      await expect(link).toContainText(`(parte ${index + 1} de ${chunks.length})`);
    }
  }
}

/* ---------- GPX downloads ---------- */

export interface GpxPoint {
  name: string;
  desc: string;
  lat: number;
  lon: number;
}

export interface GpxSummary {
  xml: string;
  fileName: string;
  wellFormed: boolean;
  root: string;
  version: string;
  creator: string;
  namespace: string;
  metadataName: string;
  waypoints: GpxPoint[];
  routeNames: string[];
  routePoints: GpxPoint[];
  trackPoints: { lat: number; lon: number }[];
}

/** Runs the action that starts a download, then reads and parses the file it produced. */
export async function downloadGpx(page: Page, action: () => Promise<void>): Promise<GpxSummary> {
  const [download] = await Promise.all([page.waitForEvent("download"), action()]);
  return readGpx(page, download);
}

export async function readGpx(page: Page, download: Download): Promise<GpxSummary> {
  const path = await download.path();
  const xml = await readFile(path, "utf8");
  const parsed = await page.evaluate((source) => {
    const document = new DOMParser().parseFromString(source, "application/xml");
    const root = document.documentElement;
    const point = (element: Element) => ({
      name: element.getElementsByTagName("name")[0]?.textContent ?? "",
      desc: element.getElementsByTagName("desc")[0]?.textContent ?? "",
      lat: Number(element.getAttribute("lat")),
      lon: Number(element.getAttribute("lon")),
    });
    return {
      wellFormed: document.getElementsByTagName("parsererror").length === 0,
      root: root.tagName,
      version: root.getAttribute("version") ?? "",
      creator: root.getAttribute("creator") ?? "",
      namespace: root.namespaceURI ?? "",
      metadataName:
        document.getElementsByTagName("metadata")[0]?.getElementsByTagName("name")[0]
          ?.textContent ?? "",
      waypoints: Array.from(document.getElementsByTagName("wpt"), point),
      routeNames: Array.from(document.getElementsByTagName("rte"), (rte) => {
        return rte.getElementsByTagName("name")[0]?.textContent ?? "";
      }),
      routePoints: Array.from(document.getElementsByTagName("rtept"), point),
      trackPoints: Array.from(document.getElementsByTagName("trkpt"), (element) => ({
        lat: Number(element.getAttribute("lat")),
        lon: Number(element.getAttribute("lon")),
      })),
    };
  }, xml);
  return { xml, fileName: download.suggestedFilename(), ...parsed };
}

/** Well-formed GPX 1.1 with the guide's namespace, a named file and the expected title. */
export function expectGpxEnvelope(gpx: GpxSummary, title: string, fileName: string): void {
  expect(gpx.fileName).toBe(fileName);
  expect(gpx.xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  expect(gpx.wellFormed, "the GPX parses as XML").toBe(true);
  expect(gpx.root).toBe("gpx");
  expect(gpx.version).toBe("1.1");
  expect(gpx.creator).toBe("Tascas do Norte");
  expect(gpx.namespace).toBe("http://www.topografix.com/GPX/1/1");
  expect(gpx.metadataName).toBe(title);
}

export function expectGpxPoints(actual: readonly GpxPoint[], expected: readonly Place[]): void {
  expect(actual.map((point) => point.name)).toEqual(expected.map((stop) => stop.name));
  for (const [index, point] of actual.entries()) {
    const stop = expected[index];
    if (!stop) throw new Error("Missing expected GPX stop");
    expect(point.lat, `latitude of ${stop.name}`).toBeCloseTo(stop.lat, 5);
    expect(point.lon, `longitude of ${stop.name}`).toBeCloseTo(stop.lon, 5);
    expect(point.desc, `description of ${stop.name}`).toBe(
      `${stop.city}. ${stop.dishes.join(", ")}`,
    );
  }
}

/* ---------- What the page does with share, clipboard and storage ---------- */

type ShareMode = "share" | "clipboard" | "clipboard-denied";

/**
 * Replaces the system share sheet and the clipboard with recorders, before the page loads:
 * "share" has a share sheet, "clipboard" has none (the page then copies the link) and
 * "clipboard-denied" has none and the browser refuses to copy.
 */
export async function stubSharing(page: Page, mode: ShareMode): Promise<void> {
  await page.addInitScript((chosen) => {
    const shared: unknown[] = [];
    const copied: string[] = [];
    Object.defineProperty(window, "__shared", { value: shared });
    Object.defineProperty(window, "__copied", { value: copied });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value:
        chosen === "share"
          ? (data: unknown) => {
              shared.push(data);
              return Promise.resolve();
            }
          : undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (chosen === "clipboard-denied") return Promise.reject(new Error("denied"));
          copied.push(text);
          return Promise.resolve();
        },
      },
    });
  }, mode);
}

export interface SharedData {
  title?: string | undefined;
  url?: string | undefined;
}

export async function sharedCalls(page: Page): Promise<SharedData[]> {
  const calls = await page.evaluate(() => {
    const target = window as unknown as { __shared?: unknown[] };
    return target.__shared ?? [];
  });
  return z
    .array(z.object({ title: z.string().optional(), url: z.string().optional() }))
    .parse(calls);
}

export const stubClipboard = (page: Page): Promise<void> => stubSharing(page, "clipboard");

export async function copiedTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const target = window as unknown as { __copied?: string[] };
    return target.__copied ?? [];
  });
}

interface StoredShape {
  route?: readonly string[];
  saved?: readonly string[];
  visited?: readonly string[];
}

/** Starts the page with these lists already on the device (only on its very first load). */
export async function seedStorage(page: Page, value: StoredShape): Promise<void> {
  await page.addInitScript(
    ({ key, stored }) => {
      if (window.localStorage.getItem(key) !== null) return;
      window.localStorage.setItem(
        key,
        JSON.stringify({
          route: stored.route ?? [],
          saved: stored.saved ?? [],
          visited: stored.visited ?? [],
          theme: "light",
        }),
      );
    },
    { key: STORAGE_KEY, stored: value },
  );
}

export async function storedLists(page: Page): Promise<{ route: string[]; saved: string[] }> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  return z
    .object({ route: z.array(z.string()), saved: z.array(z.string()) })
    .parse(JSON.parse(raw ?? "{}"));
}

/* ---------- Recorded answers from the routing server and the town search ---------- */

const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`./mocks/${name}`, import.meta.url)), "utf8"));

export const VALHALLA_ANSWER = recorded("valhalla-porto-vila-real.json");
export const PHOTON_ANSWER = recorded("photon-lisboa.json");

const VALHALLA = /^https:\/\/valhalla1\.openstreetmap\.de\/route\?/;
const PHOTON = /^https:\/\/photon\.komoot\.io\/api\/\?/;

const valhallaQuerySchema = z.object({
  locations: z.array(z.object({ lat: z.number(), lon: z.number() })),
  costing: z.string(),
  costing_options: z.record(z.string(), z.record(z.string(), z.unknown())),
  units: z.string(),
  directions_type: z.string(),
});
export type ValhallaQuery = z.infer<typeof valhallaQuerySchema>;

export function parseValhallaQuery(url: string): ValhallaQuery {
  const json = new URL(url).searchParams.get("json");
  return valhallaQuerySchema.parse(JSON.parse(json ?? "null"));
}

export type RoutingBehaviour =
  "recorded" | "unavailable" | "not-json" | "wrong-shape" | "network-error";

/**
 * Answers the routing server from the recording, or fails in one of the ways a free public
 * server does. `gate` holds every answer back until it resolves. Returns the queries received.
 */
export async function routeRouting(
  target: Page | BrowserContext,
  behaviour: RoutingBehaviour = "recorded",
  gate?: Promise<void>,
): Promise<ValhallaQuery[]> {
  const received: ValhallaQuery[] = [];
  await target.route(VALHALLA, async (route: Route) => {
    received.push(parseValhallaQuery(route.request().url()));
    if (gate) await gate;
    switch (behaviour) {
      case "recorded":
        return route.fulfill({ json: VALHALLA_ANSWER });
      case "unavailable":
        return route.fulfill({ status: 503, json: { error: "stubbed in tests" } });
      case "not-json":
        return route.fulfill({ status: 200, contentType: "text/html", body: "<html>busy</html>" });
      case "wrong-shape":
        return route.fulfill({ json: { trip: { summary: { length: 0, time: 0 }, legs: [] } } });
      case "network-error":
        return route.abort("failed");
    }
  });
  return received;
}

export type SearchBehaviour = "recorded" | "empty" | "server-error" | "not-json" | "network-error";

/** Answers the town search, and returns the addresses it was asked for. */
export async function routeTownSearch(
  target: Page | BrowserContext,
  behaviour: SearchBehaviour = "recorded",
): Promise<URL[]> {
  const received: URL[] = [];
  await target.route(PHOTON, (route: Route) => {
    received.push(new URL(route.request().url()));
    switch (behaviour) {
      case "recorded":
        return route.fulfill({ json: PHOTON_ANSWER });
      case "empty":
        return route.fulfill({ json: { type: "FeatureCollection", features: [] } });
      case "server-error":
        return route.fulfill({ status: 500, body: "boom" });
      case "not-json":
        return route.fulfill({ status: 200, contentType: "text/html", body: "<html></html>" });
      case "network-error":
        return route.abort("failed");
    }
  });
  return received;
}

/* ---------- Somebody else's browser: a link opened where nothing is stored ---------- */

const BLANK_STYLE = {
  version: 8,
  name: "blank",
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#e8e8e4" } }],
};

interface FreshOptions {
  /** Answer the routing server from the recording (default: "unavailable", as in every test). */
  routing?: RoutingBehaviour;
}

/**
 * Opens an address in a brand new browser context of the same kind as the test's (same size,
 * touch, language), with nothing stored and the public services stubbed. The run callback gets
 * that page; afterwards the page must not have thrown or logged an error.
 */
export async function withFreshPage(
  browser: Browser,
  testInfo: TestInfo,
  url: string,
  run: (page: Page) => Promise<void>,
  options: FreshOptions = {},
): Promise<void> {
  const use = testInfo.project.use;
  const context = await browser.newContext({
    baseURL: ORIGIN,
    locale: "pt-PT",
    timezoneId: "Europe/Lisbon",
    ...(use.viewport ? { viewport: use.viewport } : {}),
    ...(use.hasTouch !== undefined ? { hasTouch: use.hasTouch } : {}),
    ...(use.isMobile !== undefined ? { isMobile: use.isMobile } : {}),
  });
  try {
    await context.route("https://tiles.openfreemap.org/**", (route) => {
      if (/\/styles\/[a-z]+$/.test(route.request().url())) {
        return route.fulfill({ json: BLANK_STYLE });
      }
      return route.fulfill({ status: 204, body: "" });
    });
    await routeRouting(context, options.routing ?? "unavailable");
    await routeTownSearch(context, "empty");
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
        errors.push(`console.error: ${message.text()}`);
      }
    });
    await page.goto(url);
    await expect(page.locator(".app .panel__scroll")).toBeVisible();
    await run(page);
    expect(errors, "the fresh page logged errors").toEqual([]);
  } finally {
    await context.close();
  }
}

export const copiedLinks = copiedTexts;

/** The route's dotted line is drawn on the map (a few dozen blue pixels, whatever the stops). */
export const expectBlueMapLine = (page: Page): Promise<void> => expectLineThrough(page, []);
