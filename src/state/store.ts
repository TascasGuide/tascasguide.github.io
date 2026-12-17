import { computed, effect, signal } from "@preact/signals";
import { fetchRide } from "../api/routing.ts";
import { PLACE_BY_ID, PLACE_IDS, PLACES, placesOf } from "../data/index.ts";
import { ROAD_BY_ID, ROADS } from "../data/roads.ts";
import type { CuratedRoute } from "../data/routes.ts";
import { ROUTE_BY_ID, ROUTES } from "../data/routes.ts";
import type { Filters } from "../domain/filter.ts";
import { applyFilters, DEFAULT_FILTERS } from "../domain/filter.ts";
import type { Bounds, LatLon } from "../domain/geo.ts";
import { haversineKm } from "../domain/geo.ts";
import type { Weekday } from "../domain/hours.ts";
import { lisbonWeekday } from "../domain/hours.ts";
import type { Plan, Ride } from "../domain/moto.ts";
import {
  DEFAULT_PLAN,
  GROUP_PACE,
  isLunchtime,
  minutesOfDay,
  minutesTo,
  planToQuery,
  straightRide,
} from "../domain/moto.ts";
import { alongPath, pathKm } from "../domain/path.ts";
import { positionAge } from "../domain/position.ts";
import type { Stored, Theme } from "../domain/persist.ts";
import { parseStored, serializeStored, STORAGE_KEY } from "../domain/persist.ts";
import type { TravelMode } from "../domain/route.ts";
import { optimizeOrder } from "../domain/route.ts";
import type { Place } from "../domain/schema.ts";
import type { Loc } from "../domain/url.ts";
import { filtersToQuery, parseHash, toHash } from "../domain/url.ts";

/* ---------- Location (hash router) ---------- */

export type BaseLoc = Exclude<Loc, { view: "place" }>;

const initialLoc = parseHash(window.location.hash);

export const loc = signal<Loc>(initialLoc);

export const filters = signal<Filters>(
  initialLoc.view === "explore" ? initialLoc.filters : { ...DEFAULT_FILTERS },
);

/** Phones show either the list or the map. */
export const mobileMapOpen = signal(false);

export type Section = "explore" | "routes" | "moto" | "saved" | "about";

/** The top-level section a screen belongs to: what the navigation highlights. */
export function sectionOf(view: BaseLoc["view"]): Section {
  if (view === "route" || view === "my-route") return "routes";
  if (view === "road") return "moto";
  if (view === "suggest") return "about";
  return view;
}

/** The ride being planned. Kept while the person looks at other screens. */
export const plan = signal<Plan>(
  initialLoc.view === "moto" ? initialLoc.plan : { ...DEFAULT_PLAN },
);

/** The screen underneath an open house: where "back" returns to. */
export const base = signal<BaseLoc>(
  initialLoc.view === "place" ? { view: "explore", filters: filters.value } : initialLoc,
);

/**
 * Each history entry we create carries its depth inside the guide, so "back" from a house knows
 * whether the previous entry is still ours (depth > 0) or would leave the site.
 */
function depth(): number {
  const state: unknown = window.history.state;
  if (typeof state === "object" && state !== null && "depth" in state) {
    return typeof state.depth === "number" ? state.depth : 0;
  }
  return 0;
}

function accept(next: Loc): void {
  // Arriving in another section (also by the back button) leaves the phone map behind. A missing
  // house also clears map mode so its recovery controls are never hidden behind the mobile map.
  if (
    (next.view !== "place" && sectionOf(next.view) !== sectionOf(base.value.view)) ||
    (next.view === "place" && !PLACE_BY_ID.has(next.id))
  ) {
    mobileMapOpen.value = false;
  }
  loc.value = next;
  if (next.view !== "place") base.value = next;
  if (next.view === "explore" && filtersToQuery(next.filters) !== filtersToQuery(filters.value)) {
    filters.value = next.filters;
  }
  if (next.view === "moto" && planToQuery(next.plan) !== planToQuery(plan.value)) {
    plan.value = next.plan;
  }
}

const syncFromUrl = (): void => accept(parseHash(window.location.hash));
window.addEventListener("popstate", syncFromUrl);
window.addEventListener("hashchange", syncFromUrl);

export function go(next: Loc, options: { replace?: boolean } = {}): void {
  // Any deliberate move to another screen (the brand link, a toast action, the section links)
  // brings the phone back to the list. `replace` is how a house closes onto its own screen.
  if (!options.replace && next.view !== "place") mobileMapOpen.value = false;
  const hash = toHash(next);
  if (options.replace) {
    window.history.replaceState({ depth: depth() }, "", hash);
  } else if (hash !== (window.location.hash || "#/")) {
    window.history.pushState({ depth: depth() + 1 }, "", hash);
  }
  accept(next);
}

export function goExplore(): void {
  go({ view: "explore", filters: filters.value });
}

/** The control that opened the house page, so closing it can put keyboard focus back there. */
let opener: HTMLElement | null = null;

/** Hands over (once) the control that opened the current house page, if there was one. */
export function takeOpener(): HTMLElement | null {
  const found = opener;
  opener = null;
  return found;
}

export function openPlace(id: string): void {
  // Only the first house of a visit counts: "Perto daqui" hops should still return to the list row.
  if (loc.value.view !== "place") {
    const focused = document.activeElement;
    opener = focused instanceof HTMLElement && focused !== document.body ? focused : null;
  }
  // Moving between houses replaces the entry, so "back" always returns to the list underneath.
  go({ view: "place", id }, { replace: loc.value.view === "place" });
}

export function closePlace(): void {
  if (depth() > 0) {
    window.history.back();
  } else {
    go(base.value, { replace: true });
  }
}

export function setFilters(patch: Partial<Filters>): void {
  filters.value = { ...filters.value, ...patch };
  if (loc.value.view === "explore") {
    const next: Loc = { view: "explore", filters: filters.value };
    window.history.replaceState({ depth: depth() }, "", toHash(next));
    loc.value = next;
    base.value = next;
  }
}

export function resetFilters(): void {
  setFilters({ ...DEFAULT_FILTERS, sort: filters.value.sort });
}

export function setPlan(patch: Partial<Plan>): void {
  const merged = { ...plan.value, ...patch };
  plan.value = { ...merged, lunchOnly: merged.lunchOnly && merged.depart !== "" };
  if (loc.value.view === "moto") {
    const next: Loc = { view: "moto", plan: plan.value };
    window.history.replaceState({ depth: depth() }, "", toHash(next));
    loc.value = next;
    base.value = next;
  }
}

/* ---------- Remembered on this device ---------- */

function readStored(): Stored {
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY), PLACE_IDS);
  } catch {
    return parseStored(null, PLACE_IDS);
  }
}

const stored = readStored();

export const saved = signal<string[]>(stored.saved);
export const visited = signal<string[]>(stored.visited);
export const myRoute = signal<string[]>(stored.route);
export const theme = signal<Theme>(stored.theme);

effect(() => {
  const snapshot: Stored = {
    saved: saved.value,
    visited: visited.value,
    route: myRoute.value,
    theme: theme.value,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeStored(snapshot));
  } catch {
    // Private mode or a full disk: the guide still works, it just forgets on reload.
  }
});

export const isDark = computed(() => theme.value === "dark");

effect(() => {
  document.documentElement.dataset.theme = isDark.value ? "dark" : "light";
  // The browser's own bars take the page colour, not the device's setting.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", isDark.value ? "#101214" : "#ffffff");
});

export function toggleTheme(): void {
  theme.value = isDark.value ? "light" : "dark";
}

/* ---------- Toasts ---------- */

export interface Toast {
  key: number;
  text: string;
  action?: { label: string; run: () => void };
}

export const toast = signal<Toast | null>(null);
let toastTimer: number | undefined;
let toastKey = 0;

export function notify(text: string, action?: Toast["action"]): void {
  toastKey += 1;
  toast.value = action ? { key: toastKey, text, action } : { key: toastKey, text };
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.value = null;
  }, 4200);
}

export function dismissToast(): void {
  window.clearTimeout(toastTimer);
  toast.value = null;
}

/* ---------- Lists ---------- */

export const savedSet = computed(() => new Set(saved.value));
export const visitedSet = computed(() => new Set(visited.value));
export const routeSet = computed(() => new Set(myRoute.value));

export function toggleSaved(id: string): void {
  if (savedSet.value.has(id)) {
    saved.value = saved.value.filter((x) => x !== id);
    notify("Retirada dos guardados.");
  } else {
    saved.value = [...saved.value, id];
    notify("Guardada em Quero ir.", { label: "Ver guardados", run: () => go({ view: "saved" }) });
  }
}

export function toggleVisited(id: string): void {
  if (visitedSet.value.has(id)) {
    visited.value = visited.value.filter((x) => x !== id);
    notify("Desmarcada de Já fui.");
  } else {
    visited.value = [...visited.value, id];
    notify(`Marcada como visitada — já vais em ${visited.value.length} de ${PLACES.length}.`);
  }
}

/* ---------- My route ---------- */

export const myRouteMode = signal<TravelMode>("car");

export function toggleInRoute(id: string): void {
  if (routeSet.value.has(id)) {
    myRoute.value = myRoute.value.filter((x) => x !== id);
    notify("Retirada da tua rota.");
  } else {
    myRoute.value = [...myRoute.value, id];
    notify(`Adicionada à tua rota (${myRoute.value.length}).`, {
      label: "Ver rota",
      run: () => go({ view: "my-route", shared: null }),
    });
  }
}

export function removeFromRoute(id: string): void {
  myRoute.value = myRoute.value.filter((x) => x !== id);
}

export function moveInRoute(id: string, delta: -1 | 1): void {
  const list = [...myRoute.value];
  const from = list.indexOf(id);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= list.length) return;
  list.splice(to, 0, ...list.splice(from, 1));
  myRoute.value = list;
}

export function setRoute(ids: readonly string[]): void {
  myRoute.value = [...new Set(ids)].filter((id) => PLACE_IDS.has(id));
}

export function optimizeMyRoute(): void {
  const before = myRoute.value;
  const after = optimizeOrder(placesOf(before)).map((p) => p.id);
  myRoute.value = after;
  notify(
    after.join() === before.join()
      ? "A ordem já era a mais curta que encontrámos."
      : "Ordem reorganizada para encurtar o caminho.",
    after.join() === before.join()
      ? undefined
      : {
          label: "Anular",
          run: () => {
            myRoute.value = before;
          },
        },
  );
}

/* ---------- Geolocation ---------- */

export const userLocation = signal<LatLon | null>(null);
export const locating = signal(false);

/** When `userLocation` was taken (epoch ms); only read together with it. */
let locationTakenAt = 0;
let locateRequest: Promise<LatLon | null> | null = null;

export function locate(): Promise<LatLon | null> {
  const known = userLocation.value;
  // A position is only good for a few minutes: the rider may be 100 km away by now.
  if (known && positionAge(locationTakenAt, Date.now()) === "fresh") return Promise.resolve(known);
  if (!("geolocation" in navigator)) {
    notify("Este navegador não dá acesso à localização.");
    return Promise.resolve(null);
  }
  // One question at a time: a second tap while the device is still looking joins the first.
  if (locateRequest) return locateRequest;
  locating.value = true;
  locateRequest = new Promise<LatLon | null>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const here = { lat: position.coords.latitude, lon: position.coords.longitude };
        userLocation.value = here;
        locationTakenAt = Date.now();
        locating.value = false;
        locateRequest = null;
        resolve(here);
      },
      (error) => {
        locating.value = false;
        locateRequest = null;
        const previous = userLocation.value;
        // A recent fix survives a failed refresh, and the person is told it is the old one.
        if (previous && positionAge(locationTakenAt, Date.now()) !== "stale") {
          notify("Não foi possível atualizar a tua localização. Fica a última que tínhamos.");
          resolve(previous);
          return;
        }
        userLocation.value = null;
        notify(
          error.code === error.PERMISSION_DENIED
            ? "Sem permissão para usar a localização. Podes ativá-la nas definições do navegador."
            : "Não foi possível obter a tua localização.",
        );
        resolve(null);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 30_000 },
    );
  });
  return locateRequest;
}

export async function sortByNearest(): Promise<void> {
  const here = await locate();
  if (here) {
    setFilters({ sort: "near" });
    focusMap({ kind: "point", at: here, zoom: 12 });
  } else if (filters.value.sort === "near") {
    setFilters({ sort: "recommended" });
  }
}

/* ---------- A ride, and where to eat on it ---------- */

export type RideState =
  { status: "idle" } | { status: "same" } | { status: "loading" } | { status: "ready"; ride: Ride };

export const ride = signal<RideState>({ status: "idle" });

const rideKey = computed(() => {
  const { from, to, backRoads } = plan.value;
  return from && to ? `${from.lat},${from.lon};${to.lat},${to.lon};${backRoads}` : "";
});

let rideRequest: AbortController | null = null;

/** Asks for the ride of the current plan, dropping any request still in the air. */
function startRide(): void {
  rideRequest?.abort();
  rideRequest = null;
  const { from, to, backRoads } = plan.peek();
  if (!from || !to) {
    ride.value = { status: "idle" };
    return;
  }
  if (haversineKm(from, to) < 1) {
    ride.value = { status: "same" };
    return;
  }
  const controller = new AbortController();
  rideRequest = controller;
  ride.value = { status: "loading" };
  fetchRide(from, to, backRoads, controller.signal)
    .catch(() => straightRide(from, to))
    .then((found) => {
      if (!controller.signal.aborted) ride.value = { status: "ready", ride: found };
    })
    .catch(() => undefined);
}

effect(() => {
  // Only a change of start, end or road type asks again; the rest of the plan is read untracked.
  void rideKey.value;
  startRide();
});

/** "Tentar de novo": the routing server did not answer, ask it once more. */
export function retryRide(): void {
  startRide();
}

export interface RideStop {
  place: Place;
  /** Distance from the start, along the route, in km. */
  atKm: number;
  /** How far the house is from the route, in km. */
  offKm: number;
  /** Expected arrival as a minute of the day, when a departure time was given. */
  arrival: number | null;
}

export interface RideStops {
  /** What the list shows. */
  shown: RideStop[];
  /** Houses within reach, before the lunchtime filter. */
  total: number;
}

export const rideStops = computed<RideStops>(() => {
  const state = ride.value;
  if (state.status !== "ready") return { shown: [], total: 0 };
  const { detour, depart, lunchOnly } = plan.value;
  const drawnKm = pathKm(state.ride.path);
  const start = minutesOfDay(depart);
  const all = alongPath(state.ride.path, PLACES, detour).map(({ item, atKm, offKm }) => ({
    place: item,
    // The drawn line is a simplification of the road: scale positions to the routed length.
    atKm: drawnKm > 0 ? (atKm / drawnKm) * state.ride.km : atKm,
    offKm,
    arrival:
      start === null ? null : start + minutesTo(atKm, drawnKm, state.ride.minutes * GROUP_PACE),
  }));
  const shown =
    lunchOnly && start !== null
      ? all.filter((stop) => stop.arrival !== null && isLunchtime(stop.arrival))
      : all;
  return { shown, total: all.length };
});

/* ---------- Map ↔ list ---------- */

export const hoveredId = signal<string | null>(null);

/** When on, the list only shows what is inside the visible map. */
export const boundsOnly = signal(false);
export const mapBounds = signal<Bounds | null>(null);

export type MapFocus =
  { kind: "fit"; tick: number } | { kind: "point"; at: LatLon; zoom: number; tick: number };

export const mapFocus = signal<MapFocus>({ kind: "fit", tick: 0 });
let focusTick = 0;

export function focusMap(
  target: { kind: "fit" } | { kind: "point"; at: LatLon; zoom: number },
): void {
  focusTick += 1;
  mapFocus.value = { ...target, tick: focusTick };
}

/** Today's weekday in Portugal. Checked again whenever the app comes back to the front. */
export const today = signal<Weekday>(lisbonWeekday());

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") today.value = lisbonWeekday();
});

export const results = computed<Place[]>(() =>
  applyFilters(PLACES, filters.value, {
    today: today.value,
    origin: userLocation.value,
    bounds: boundsOnly.value ? mapBounds.value : null,
  }),
);

export const selectedPlace = computed<Place | null>(() => {
  const current = loc.value;
  return current.view === "place" ? (PLACE_BY_ID.get(current.id) ?? null) : null;
});

/** A route shown on screen: a curated one, the person's own, or one received by link. */
export interface ShownRoute {
  title: string;
  mode: TravelMode;
  days: { title: string; stops: Place[] }[];
}

export function shownRouteOf(route: CuratedRoute): ShownRoute {
  return {
    title: route.title,
    mode: route.mode,
    days: route.days.map((day) => ({ title: day.title, stops: placesOf(day.stops) })),
  };
}

export interface MapPin {
  place: Place;
  /** Stop number, for routes. */
  label?: string;
}

/** A lettered marker for the ends of a ride. */
export interface MapMark {
  at: LatLon;
  label: string;
}

export interface MapModel {
  pins: MapPin[];
  /** One polyline per route day: straight hops between stops, drawn dotted. */
  lines: LatLon[][];
  /** Real road geometry, drawn solid. */
  paths: LatLon[][];
  marks: MapMark[];
  /** Changes whenever the map should re-frame itself around the pins. */
  frameKey: string;
}

function routeModel(days: readonly { stops: readonly Place[] }[], key: string): MapModel {
  // Stops are numbered straight through the days, so every number appears once on the map.
  const pins: MapPin[] = [];
  let n = 0;
  days.forEach((day) => {
    day.stops.forEach((place) => {
      n += 1;
      if (!pins.some((pin) => pin.place.id === place.id)) {
        pins.push({ place, label: String(n) });
      }
    });
  });
  return { pins, lines: days.map((day) => [...day.stops]), paths: [], marks: [], frameKey: key };
}

export const mapModel = computed<MapModel>(() => {
  const current = base.value;
  switch (current.view) {
    case "explore": {
      const f = filters.value;
      return {
        pins: results.value.map((place) => ({ place })),
        lines: [],
        paths: [],
        marks: [],
        // Re-frame when the filters change, but not when the list merely follows the map.
        frameKey: boundsOnly.value
          ? "explore:bounds"
          : `explore:${filtersToQuery({ ...f, sort: "recommended" })}`,
      };
    }
    case "route": {
      const route = ROUTE_BY_ID.get(current.id);
      return route
        ? routeModel(shownRouteOf(route).days, `route:${route.id}`)
        : { pins: [], lines: [], paths: [], marks: [], frameKey: "route:none" };
    }
    case "my-route": {
      const ids = current.shared ?? myRoute.value;
      return routeModel([{ stops: placesOf(ids) }], `my-route:${ids.join(",")}`);
    }
    case "routes": {
      const lines = ROUTES.flatMap((route) => route.days.map((day) => placesOf(day.stops)));
      const stops = [...new Set(lines.flat())];
      return {
        pins: stops.map((place) => ({ place })),
        lines,
        paths: [],
        marks: [],
        frameKey: "routes",
      };
    }
    case "moto": {
      const state = ride.value;
      const { from, to } = plan.value;
      const marks: MapMark[] = [];
      if (from) marks.push({ at: from, label: "A" });
      if (to) marks.push({ at: to, label: "B" });
      if (state.status === "ready") {
        return {
          pins: rideStops.value.shown.map((stop) => ({ place: stop.place })),
          lines: [],
          paths: [state.ride.path],
          marks,
          frameKey: `moto:${rideKey.value}:${plan.value.detour}:${plan.value.lunchOnly}`,
        };
      }
      // Nothing planned yet: show the riding roads and the houses along them.
      const near = [...new Set(ROADS.flatMap((entry) => entry.stops.map((stop) => stop.item)))];
      return {
        pins: near.map((place) => ({ place })),
        lines: [],
        paths: ROADS.map((entry) => entry.path),
        marks,
        frameKey: `moto:roads:${marks.length}`,
      };
    }
    case "road": {
      const entry = ROAD_BY_ID.get(current.id);
      if (!entry) return { pins: [], lines: [], paths: [], marks: [], frameKey: "road:none" };
      return {
        pins: entry.stops.map((stop, index) => ({ place: stop.item, label: String(index + 1) })),
        lines: [],
        paths: [entry.path],
        marks: [],
        frameKey: `road:${entry.road.id}`,
      };
    }
    case "saved": {
      const ids = [...new Set([...saved.value, ...visited.value])];
      return {
        pins: placesOf(ids).map((place) => ({ place })),
        lines: [],
        paths: [],
        marks: [],
        frameKey: `saved:${ids.length}`,
      };
    }
    case "suggest":
    case "about":
      return {
        pins: PLACES.map((place) => ({ place })),
        lines: [],
        paths: [],
        marks: [],
        frameKey: "all",
      };
  }
});
