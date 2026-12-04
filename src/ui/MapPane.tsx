import { effect, useSignal } from "@preact/signals";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap, Marker } from "maplibre-gl";
import maplibregl from "maplibre-gl";
import { LocateFixed, Minus, Plus, Scan, X } from "lucide-preact";
import { useEffect, useRef } from "preact/hooks";
import type { LatLon } from "../domain/geo.ts";
import { boundsOf } from "../domain/geo.ts";
import type { Place } from "../domain/schema.ts";
import { TYPE_LABEL } from "../domain/schema.ts";
import {
  base,
  boundsOnly,
  closePlace,
  focusMap,
  hoveredId,
  isDark,
  locate,
  locating,
  mapBounds,
  mapFocus,
  mapModel,
  mobileMapOpen,
  openPlace,
  savedSet,
  selectedPlace,
  userLocation,
  visitedSet,
} from "../state/store.ts";
import { formatRating, PriceMark } from "./bits.tsx";

/** OpenFreeMap: OpenStreetMap vector tiles, free to use without a key or an account. */
const STYLE = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

/** The basemap is grey on purpose; only the water takes a tint of the guide's blue. */
const WATER = { light: "#d3dbf3", dark: "#141a33" };
const LINE = { light: "#1d3bb3", dark: "#8ea5ff" };

/** The guide's territory: Pombal to the Galician border, coast to Miranda do Douro. */
const HOME: LngLatBoundsLike = [
  [-8.95, 39.85],
  [-6.2, 42.2],
];
const LIMITS: LngLatBoundsLike = [
  [-13, 37.5],
  [-2.5, 44.5],
];
const CLOSE_ZOOM = 15;
const LINES_ID = "route-lines";
const PATHS_ID = "road-paths";
const CASING_ID = "road-paths-casing";
const CASING = { light: "#ffffff", dark: "#101214" };

interface Entry {
  marker: Marker;
  el: HTMLElement;
  label: string | undefined;
}

function pinElement(place: Place, label: string | undefined): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "pin-wrap";
  el.tabIndex = -1;
  el.setAttribute("aria-label", place.name);
  const dot = document.createElement("span");
  dot.className = label === undefined ? "pin" : "pin pin--num";
  if (label !== undefined) dot.textContent = label;
  const tip = document.createElement("span");
  tip.className = "pin-tip";
  tip.textContent = place.name;
  el.append(dot, tip);
  return el;
}

type LinesData = Parameters<GeoJSONSource["setData"]>[0];

function linesData(lines: readonly (readonly LatLon[])[]): LinesData {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "MultiLineString",
      coordinates: lines
        .filter((line) => line.length > 1)
        .map((line) => line.map((point) => [point.lon, point.lat])),
    },
  };
}

function setupMap(container: HTMLElement): { map: MapLibreMap; dispose: () => void } {
  const map = new maplibregl.Map({
    container,
    style: isDark.peek() ? STYLE.dark : STYLE.light,
    bounds: HOME,
    fitBoundsOptions: { padding: 24 },
    maxBounds: LIMITS,
    minZoom: 5.5,
    maxZoom: 18,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

  const entries = new Map<string, Entry>();
  let hereMarker: Marker | null = null;
  let markMarkers: Marker[] = [];
  let currentLines: LatLon[][] = [];
  let currentPaths: LatLon[][] = [];
  /** Everything the view should hold when it frames itself: pins, roads and ride ends. */
  let framed: LatLon[] = [];
  let lastFrameKey: string | null = null;
  let lastFocusTick = mapFocus.peek().tick;
  let lastSelectedId: string | null = null;
  let styledDark: boolean | null = null;

  const usable = (): boolean => container.clientWidth > 0 && container.clientHeight > 0;

  const frame = (animate: boolean): void => {
    if (!usable()) return;
    const bounds = boundsOf(framed);
    if (!bounds) {
      map.fitBounds(HOME, { padding: 24, animate });
      return;
    }
    map.fitBounds(
      [
        [bounds.west, bounds.south],
        [bounds.east, bounds.north],
      ],
      { padding: 64, maxZoom: 14, animate, duration: 600 },
    );
  };

  const inComfortableView = (place: LatLon): boolean => {
    const b = map.getBounds();
    const marginLat = (b.getNorth() - b.getSouth()) * 0.12;
    const marginLon = (b.getEast() - b.getWest()) * 0.12;
    return (
      place.lat > b.getSouth() + marginLat &&
      place.lat < b.getNorth() - marginLat &&
      place.lon > b.getWest() + marginLon &&
      place.lon < b.getEast() - marginLon
    );
  };

  const reportBounds = (): void => {
    if (!usable()) return;
    const b = map.getBounds();
    mapBounds.value = {
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    };
  };
  map.on("moveend", reportBounds);

  // Pins grow as you zoom in: small dots for the overview, full size at street level.
  const reportZoom = (): void => {
    const zoom = map.getZoom();
    container.dataset.zoom = zoom < 8.6 ? "far" : zoom < 11.5 ? "mid" : "near";
  };
  map.on("zoom", reportZoom);
  reportZoom();

  // Everything we add on top of the basemap has to be put back whenever the style (re)loads.
  const dress = (): void => {
    const dark = isDark.peek();
    if (map.getLayer("water")) {
      map.setPaintProperty("water", "fill-color", dark ? WATER.dark : WATER.light);
    }
    if (!map.getSource(PATHS_ID)) {
      map.addSource(PATHS_ID, { type: "geojson", data: linesData(currentPaths) });
      map.addLayer({
        id: CASING_ID,
        type: "line",
        source: PATHS_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": dark ? CASING.dark : CASING.light, "line-width": 7 },
      });
      map.addLayer({
        id: PATHS_ID,
        type: "line",
        source: PATHS_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": dark ? LINE.dark : LINE.light, "line-width": 3.5 },
      });
    }
    if (!map.getSource(LINES_ID)) {
      map.addSource(LINES_ID, { type: "geojson", data: linesData(currentLines) });
      map.addLayer({
        id: LINES_ID,
        type: "line",
        source: LINES_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": dark ? LINE.dark : LINE.light,
          "line-width": 3,
          "line-dasharray": [0.1, 2.2],
        },
      });
    }
  };
  map.on("style.load", dress);

  const disposers = [
    // Basemap follows the theme.
    effect(() => {
      const dark = isDark.value;
      if (styledDark !== null && styledDark !== dark) {
        map.setStyle(dark ? STYLE.dark : STYLE.light);
      }
      styledDark = dark;
    }),

    // Pins, route lines, and their state. One effect, so the classes are always painted after
    // the pins they belong to exist.
    effect(() => {
      const model = mapModel.value;
      const selected = selectedPlace.value;
      const hovered = hoveredId.value;
      const savedIds = savedSet.value;
      const visitedIds = visitedSet.value;

      const pins = [...model.pins];
      if (selected && !pins.some((pin) => pin.place.id === selected.id)) {
        pins.push({ place: selected });
      }
      const wanted = new Map(pins.map((pin) => [pin.place.id, pin]));

      for (const [id, entry] of entries) {
        const pin = wanted.get(id);
        if (!pin || pin.label !== entry.label) {
          entry.marker.remove();
          entries.delete(id);
        }
      }
      for (const pin of pins) {
        const { place } = pin;
        if (entries.has(place.id)) continue;
        const el = pinElement(place, pin.label);
        el.addEventListener("click", (event) => {
          event.stopPropagation();
          openPlace(place.id);
        });
        el.addEventListener("mouseenter", () => {
          hoveredId.value = place.id;
        });
        el.addEventListener("mouseleave", () => {
          if (hoveredId.peek() === place.id) hoveredId.value = null;
        });
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([place.lon, place.lat])
          .addTo(map);
        entries.set(place.id, { marker, el, label: pin.label });
      }

      for (const [id, entry] of entries) {
        const isSelected = selected?.id === id;
        const isHovered = hovered === id;
        const isSaved = savedIds.has(id);
        entry.el.classList.toggle("is-selected", isSelected);
        entry.el.classList.toggle("is-hover", isHovered);
        entry.el.classList.toggle("is-saved", isSaved);
        entry.el.classList.toggle("is-visited", visitedIds.has(id));
        entry.el.style.zIndex = isHovered ? "4" : isSelected ? "3" : isSaved ? "2" : "1";
      }

      currentLines = model.lines;
      map.getSource<GeoJSONSource>(LINES_ID)?.setData(linesData(currentLines));
      currentPaths = model.paths;
      map.getSource<GeoJSONSource>(PATHS_ID)?.setData(linesData(currentPaths));

      markMarkers.forEach((marker) => marker.remove());
      markMarkers = model.marks.map((mark) => {
        const el = document.createElement("span");
        el.className = "mark";
        el.textContent = mark.label;
        return new maplibregl.Marker({ element: el })
          .setLngLat([mark.at.lon, mark.at.lat])
          .addTo(map);
      });

      framed = [
        ...model.pins.map((pin) => pin.place),
        ...model.paths.flat(),
        ...model.marks.map((mark) => mark.at),
      ];
      if (model.frameKey !== lastFrameKey) {
        const first = lastFrameKey === null;
        lastFrameKey = model.frameKey;
        // While the list follows the map, or a house is open, the person is in charge of the view.
        // "Listar só o que está no mapa" only exists on Explore: elsewhere it must not hold the map still.
        const listFollowsMap = base.peek().view === "explore" && boundsOnly.peek();
        if (!listFollowsMap && !selected) frame(!first);
      }

      if (selected && selected.id !== lastSelectedId && usable()) {
        if (!(inComfortableView(selected) && map.getZoom() >= 13)) {
          map.flyTo({
            center: [selected.lon, selected.lat],
            zoom: Math.max(map.getZoom(), CLOSE_ZOOM),
            duration: 700,
          });
        }
      }
      lastSelectedId = selected?.id ?? null;
    }),

    // Explicit requests: "frame everything" or "go to this point".
    effect(() => {
      const focus = mapFocus.value;
      if (focus.tick === lastFocusTick) return;
      lastFocusTick = focus.tick;
      if (focus.kind === "fit") frame(true);
      else if (usable()) {
        map.flyTo({ center: [focus.at.lon, focus.at.lat], zoom: focus.zoom, duration: 700 });
      }
    }),

    effect(() => {
      const here = userLocation.value;
      hereMarker?.remove();
      hereMarker = null;
      if (here) {
        const el = document.createElement("span");
        el.className = "here";
        el.title = "Estás aqui";
        hereMarker = new maplibregl.Marker({ element: el })
          .setLngLat([here.lon, here.lat])
          .addTo(map);
      }
    }),
  ];

  // On phones the map starts hidden. When it gets a size, the view is set to whatever the
  // person was looking at.
  let hadSize = usable();
  const observer = new ResizeObserver(() => {
    const hasSize = usable();
    if (!hasSize) {
      hadSize = false;
      return;
    }
    map.resize();
    if (!hadSize) {
      const selected = selectedPlace.peek();
      if (selected) map.jumpTo({ center: [selected.lon, selected.lat], zoom: CLOSE_ZOOM });
      else frame(false);
    }
    hadSize = true;
  });
  observer.observe(container);

  return {
    map,
    dispose: () => {
      observer.disconnect();
      disposers.forEach((dispose) => dispose());
      map.remove();
    },
  };
}

function MapCard() {
  const place = selectedPlace.value;
  if (!place) return null;
  return (
    <div class="map-card">
      <button
        type="button"
        class="map-card__main"
        onClick={() => {
          mobileMapOpen.value = false;
        }}
      >
        <span class="row__name">{place.name}</span>
        <span class="row__meta">
          {place.city}
          <span class="sep" aria-hidden="true">
            /
          </span>
          {TYPE_LABEL[place.type]}
        </span>
        <span class="map-card__facts">
          {place.rating !== undefined && <span class="rating">{formatRating(place.rating)}</span>}
          <PriceMark price={place.price} />
          <span class="map-card__cta">Ver ficha</span>
        </span>
      </button>
      <button type="button" class="icon-btn" aria-label="Fechar" onClick={closePlace}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

export function MapPane() {
  const canvas = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const failed = useSignal(false);

  useEffect(() => {
    if (!canvas.current) return;
    try {
      const { map, dispose } = setupMap(canvas.current);
      mapRef.current = map;
      return () => {
        mapRef.current = null;
        dispose();
      };
    } catch {
      // No WebGL (very old devices, locked-down browsers): the guide still works as a list.
      failed.value = true;
      return undefined;
    }
  }, []);

  const exploring = base.value.view === "explore";

  return (
    <section class="map" aria-label="Mapa das casas">
      <div class="map__canvas" ref={canvas} />

      {failed.value ? (
        <p class="map__failed">
          O mapa não está disponível neste navegador. A lista e as ligações ao Google Maps funcionam
          na mesma.
        </p>
      ) : (
        <>
          {exploring && (
            <label class="map__follow">
              <input
                type="checkbox"
                checked={boundsOnly.value}
                onChange={(event) => {
                  boundsOnly.value = event.currentTarget.checked;
                }}
              />
              <span>Listar só o que está no mapa</span>
            </label>
          )}

          <div class="map__tools" role="group" aria-label="Controlos do mapa">
            <button
              type="button"
              aria-label="Aproximar"
              title="Aproximar"
              onClick={() => mapRef.current?.zoomIn()}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Afastar"
              title="Afastar"
              onClick={() => mapRef.current?.zoomOut()}
            >
              <Minus size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Enquadrar todas as casas listadas"
              title="Enquadrar tudo"
              onClick={() => focusMap({ kind: "fit" })}
            >
              <Scan size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              class={locating.value ? "is-busy" : ""}
              aria-label="Mostrar onde estou"
              title="Onde estou"
              onClick={() => {
                void locate().then((here) => {
                  if (here) focusMap({ kind: "point", at: here, zoom: 13 });
                });
              }}
            >
              <LocateFixed size={18} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      <MapCard />
    </section>
  );
}
