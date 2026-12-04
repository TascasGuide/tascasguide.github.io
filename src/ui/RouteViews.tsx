import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Car,
  Download,
  Footprints,
  Share2,
  Wand2,
  X,
} from "lucide-preact";
import { Fragment } from "preact";
import { PLACES, PLACE_BY_ID, placesOf } from "../data/index.ts";
import type { CuratedRoute } from "../data/routes.ts";
import { ROUTE_BY_ID, ROUTES } from "../data/routes.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import type { LatLon } from "../domain/geo.ts";
import { formatDuration, formatKm } from "../domain/geo.ts";
import type { TravelMode } from "../domain/route.ts";
import { mapsRouteUrls, routeStats } from "../domain/route.ts";
import type { Place } from "../domain/schema.ts";
import {
  go,
  moveInRoute,
  myRoute,
  myRouteMode,
  notify,
  optimizeMyRoute,
  removeFromRoute,
  saved,
  setRoute,
} from "../state/store.ts";
import { Link, plural, share } from "./bits.tsx";
import { gpxPoint, saveGpx } from "./gpxExport.ts";
import { PlaceRow } from "./PlaceRow.tsx";

const MODE_LABEL: Record<TravelMode, string> = { car: "de carro", foot: "a pé" };
const MODE_VERB: Record<TravelMode, string> = { car: "ao volante", foot: "a andar" };

function daysLabel(route: CuratedRoute): string {
  if (route.mode === "foot") return "Uma tarde";
  return route.days.length === 1 ? "1 dia" : `${route.days.length} dias`;
}

function totals(route: CuratedRoute): { stops: number; km: number; minutes: number } {
  return route.days.reduce(
    (sum, day) => {
      const stats = routeStats(placesOf(day.stops), route.mode);
      return {
        stops: sum.stops + day.stops.length,
        km: sum.km + stats.km,
        minutes: sum.minutes + stats.minutes,
      };
    },
    { stops: 0, km: 0, minutes: 0 },
  );
}

/** A small drawing of the route's shape, straight from the coordinates of its stops. */
export function RouteGlyph({
  days,
  dots = true,
}: {
  days: readonly (readonly LatLon[])[];
  /** Mark every point (stops of a route) or only the two ends (the line of a road). */
  dots?: boolean;
}) {
  const points = days.flat();
  const width = 112;
  const height = 84;
  const pad = 10;
  if (points.length === 0) return <svg class="glyph" width={width} height={height} />;

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
  // Longitude degrees are shorter than latitude degrees this far north.
  const squash = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const spanX = Math.max((east - west) * squash, 1e-6);
  const spanY = Math.max(north - south, 1e-6);
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  const project = (p: LatLon): [number, number] => [
    offsetX + (p.lon - west) * squash * scale,
    offsetY + (north - p.lat) * scale,
  ];

  return (
    <svg
      class="glyph"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {days.map((day, index) => (
        <polyline
          key={index}
          points={day
            .map((p) =>
              project(p)
                .map((v) => v.toFixed(1))
                .join(","),
            )
            .join(" ")}
        />
      ))}
      {points.map((p, index) => {
        if (!dots && index !== 0 && index !== points.length - 1) return null;
        const [x, y] = project(p);
        return <circle key={index} cx={x.toFixed(1)} cy={y.toFixed(1)} r={index === 0 ? 4 : 2.6} />;
      })}
    </svg>
  );
}

export function RoutesView() {
  const mine = myRoute.value.length;
  return (
    <div class="page">
      <header class="page__head">
        <p class="overline">Rotas</p>
        <h1>Comer pelo caminho</h1>
        <p class="standfirst">
          Percursos montados com casas do guia, pela ordem em que fazem sentido na estrada. Usa-os
          como estão ou como ponto de partida para a tua própria rota.
        </p>
      </header>

      <Link to={{ view: "my-route", shared: null }} class="mine">
        <span class="mine__n">{mine}</span>
        <span>
          <b>A minha rota</b>
          <small>
            {mine === 0
              ? "Ainda vazia. Junta casas a partir da ficha de cada uma."
              : `${plural(mine, "paragem", "paragens")}. Reordena, encurta o caminho e abre no Google Maps.`}
          </small>
        </span>
        <ArrowUpRight size={18} aria-hidden="true" />
      </Link>

      <ol class="routes">
        {ROUTES.map((route) => {
          const sum = totals(route);
          return (
            <li key={route.id}>
              <Link to={{ view: "route", id: route.id }} class="route-card">
                <RouteGlyph days={route.days.map((day) => placesOf(day.stops))} />
                <span class="route-card__text">
                  <span class="overline">
                    {daysLabel(route)} · {MODE_LABEL[route.mode]}
                  </span>
                  <span class="route-card__title">{route.title}</span>
                  <span class="route-card__area">{route.area}</span>
                  <span class="route-card__facts">
                    {plural(sum.stops, "paragem", "paragens")} · ≈ {formatKm(sum.km)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Legs({ stops, mode, n }: { stops: readonly Place[]; mode: TravelMode; n: number }) {
  const leg = routeStats(stops, mode).legs[n];
  if (!leg) return null;
  return (
    <li class="leg" aria-label={`Trajeto até à paragem seguinte: ${formatKm(leg.km)}`}>
      ≈ {formatKm(leg.km)} · {formatDuration(leg.minutes)} {MODE_LABEL[mode]}
    </li>
  );
}

function MapsLinks({
  stops,
  mode,
  label,
}: {
  stops: readonly Place[];
  mode: TravelMode;
  label: string;
}) {
  const urls = mapsRouteUrls(stops, mode);
  if (urls.length === 0) return null;
  return (
    <div class="maps-links">
      {urls.map((url, index) => (
        <a key={url} class="btn btn--primary" href={url} target="_blank" rel="noopener">
          {label}
          {urls.length > 1 ? ` (parte ${index + 1} de ${urls.length})` : ""}
          <ArrowUpRight size={18} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

export function RouteDetailView({ id }: { id: string }) {
  const route = ROUTE_BY_ID.get(id);
  if (!route) {
    return (
      <div class="page">
        <div class="empty">
          <p class="empty__title">Rota não encontrada.</p>
          <Link to={{ view: "routes" }} class="btn">
            Ver todas as rotas
          </Link>
        </div>
      </div>
    );
  }
  const sum = totals(route);
  const allStops = route.days.flatMap((day) => day.stops);

  return (
    <div class="page">
      <Link to={{ view: "routes" }} class="back">
        <ArrowLeft size={18} aria-hidden="true" />
        Todas as rotas
      </Link>
      <header class="page__head">
        <p class="overline">
          {daysLabel(route)} · {MODE_LABEL[route.mode]}
        </p>
        <h1>{route.title}</h1>
        <p class="standfirst">{route.intro}</p>
      </header>

      <dl class="facts">
        <div>
          <dt>Paragens</dt>
          <dd>
            <b>{sum.stops}</b>
          </dd>
        </div>
        <div>
          <dt>Distância</dt>
          <dd>
            <b>≈ {formatKm(sum.km)}</b>
          </dd>
        </div>
        <div>
          <dt>{route.mode === "car" ? "Ao volante" : "A andar"}</dt>
          <dd>
            <b>≈ {formatDuration(sum.minutes)}</b>
          </dd>
        </div>
      </dl>

      {route.days.map((day, dayIndex) => {
        const stops = placesOf(day.stops);
        const before = route.days
          .slice(0, dayIndex)
          .reduce((sum, earlier) => sum + earlier.stops.length, 0);
        const stats = routeStats(stops, route.mode);
        return (
          <section class="day" key={day.title}>
            <h2 class="day__head">
              {route.days.length > 1 && <span>Dia {dayIndex + 1}</span>}
              {day.title}
            </h2>
            <ol class="list list--route">
              {stops.map((place, index) => (
                <Fragment key={place.id}>
                  <PlaceRow place={place} n={before + index + 1} />
                  {index < stops.length - 1 && <Legs stops={stops} mode={route.mode} n={index} />}
                </Fragment>
              ))}
            </ol>
            <p class="day__total">
              ≈ {formatKm(stats.km)} entre paragens · {formatDuration(stats.minutes)}{" "}
              {MODE_VERB[route.mode]}
            </p>
            <MapsLinks
              stops={stops}
              mode={route.mode}
              label={
                route.days.length > 1
                  ? `Abrir o dia ${dayIndex + 1} no Google Maps`
                  : "Abrir no Google Maps"
              }
            />
          </section>
        );
      })}

      <aside class="tip">
        <h2 class="label">Antes de arrancar</h2>
        <p>{route.tip}</p>
        <p class="smallprint">
          Distâncias e tempos são estimativas a partir da linha reta, para planear. O Google Maps dá
          o trajeto real.
        </p>
      </aside>

      <div class="actions">
        <button
          type="button"
          class="btn"
          onClick={() => {
            const before = myRoute.value;
            const modeBefore = myRouteMode.value;
            setRoute(allStops);
            myRouteMode.value = route.mode;
            go({ view: "my-route", shared: null });
            notify(
              "Copiada para a tua rota. Podes tirar, juntar e reordenar paragens.",
              // It replaces whatever route was there: offer the way back.
              before.length > 0
                ? {
                    label: "Anular",
                    run: () => {
                      setRoute(before);
                      myRouteMode.value = modeBefore;
                    },
                  }
                : undefined,
            );
          }}
        >
          Usar como base da minha rota
        </button>
        <button
          type="button"
          class="btn"
          onClick={() => void share(route.title, { view: "route", id: route.id })}
        >
          <Share2 size={16} aria-hidden="true" />
          Partilhar
        </button>
        {route.mode === "car" && (
          <button
            type="button"
            class="btn"
            onClick={() => saveGpx(route.title, { points: placesOf(allStops).map(gpxPoint) })}
          >
            <Download size={16} aria-hidden="true" />
            GPX para o GPS
          </button>
        )}
      </div>
    </div>
  );
}

export function MyRouteView({ shared }: { shared: string[] | null }) {
  const mode = myRouteMode.value;
  const isShared = shared !== null && shared.join() !== myRoute.value.join();
  const ids = isShared ? shared : myRoute.value;
  const stops = placesOf(ids);
  const stats = routeStats(stops, mode);
  const savedCount = saved.value.length;
  // A link whose houses have all left the guide: nothing to show, nothing to save.
  const noneKnown = isShared && stops.length === 0;

  return (
    <div class="page">
      <Link to={{ view: "routes" }} class="back">
        <ArrowLeft size={18} aria-hidden="true" />
        Todas as rotas
      </Link>
      <header class="page__head">
        <p class="overline">{isShared ? "Rota recebida por link" : "Feita por ti"}</p>
        <h1>{isShared ? "Uma rota para ti" : "A minha rota"}</h1>
        {stops.length > 0 && (
          <p class="standfirst">
            {plural(stops.length, "paragem", "paragens")}
            {stops.length > 1 &&
              ` · ≈ ${formatKm(stats.km)} · ${formatDuration(stats.minutes)} ${MODE_VERB[mode]}`}
          </p>
        )}
      </header>

      {isShared && !noneKnown && (
        <div class="banner">
          <p>Esta rota veio num link e ainda não está guardada neste dispositivo.</p>
          <button
            type="button"
            class="btn btn--primary"
            onClick={() => {
              const before = myRoute.value;
              const known = shared.filter((id) => PLACE_BY_ID.has(id));
              go({ view: "my-route", shared: null }, { replace: true });
              // A link to houses that have all left the guide must not empty the route
              // the person already has.
              if (known.length === 0) {
                notify("Nenhuma destas casas está no guia.");
                return;
              }
              setRoute(known);
              notify(
                "Guardada como a tua rota.",
                before.length > 0 ? { label: "Anular", run: () => setRoute(before) } : undefined,
              );
            }}
          >
            Guardar como a minha rota
          </button>
        </div>
      )}

      {noneKnown ? (
        <div class="empty">
          <p class="empty__title">Nenhuma destas casas está no guia.</p>
          <p>O link pode ser antigo, ou as casas fecharam e saíram da lista.</p>
          <div class="actions">
            <Link to={{ view: "my-route", shared: null }} class="btn btn--primary">
              Ir para a minha rota
            </Link>
          </div>
        </div>
      ) : stops.length === 0 ? (
        <div class="empty">
          <p class="empty__title">Ainda não tens paragens.</p>
          <p>
            Abre a ficha de uma casa e carrega em «Pôr na rota». Quando tiveres duas ou mais,
            organizamos a ordem e abrimos o trajeto no Google Maps.
          </p>
          <div class="actions">
            <Link
              to={{ view: "explore", filters: { ...DEFAULT_FILTERS } }}
              class="btn btn--primary"
            >
              Escolher casas
            </Link>
            {savedCount > 0 && (
              <button
                type="button"
                class="btn"
                onClick={() => {
                  setRoute(saved.value);
                  optimizeMyRoute();
                }}
              >
                Partir dos {savedCount} guardados
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {!isShared && (
            <div class="toolbar">
              <div class="seg" role="group" aria-label="Como vais">
                <button
                  type="button"
                  aria-pressed={mode === "car"}
                  onClick={() => {
                    myRouteMode.value = "car";
                  }}
                >
                  <Car size={16} aria-hidden="true" /> De carro
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "foot"}
                  onClick={() => {
                    myRouteMode.value = "foot";
                  }}
                >
                  <Footprints size={16} aria-hidden="true" /> A pé
                </button>
              </div>
              <button
                type="button"
                class="btn btn--small"
                disabled={stops.length < 3}
                title="Mantém a primeira paragem e reordena as restantes"
                onClick={optimizeMyRoute}
              >
                <Wand2 size={15} aria-hidden="true" />
                Encurtar caminho
              </button>
            </div>
          )}

          <ol class="list list--route">
            {stops.map((place, index) => (
              <Fragment key={place.id}>
                <PlaceRow
                  place={place}
                  n={index + 1}
                  tools={
                    isShared ? undefined : (
                      <>
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label={`Subir ${place.name}`}
                          title="Subir"
                          disabled={index === 0}
                          onClick={() => moveInRoute(place.id, -1)}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label={`Descer ${place.name}`}
                          title="Descer"
                          disabled={index === stops.length - 1}
                          onClick={() => moveInRoute(place.id, 1)}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label={`Tirar ${place.name} da rota`}
                          title="Tirar da rota"
                          onClick={() => removeFromRoute(place.id)}
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </>
                    )
                  }
                />
                {index < stops.length - 1 && <Legs stops={stops} mode={mode} n={index} />}
              </Fragment>
            ))}
          </ol>

          {stops.length === 1 && (
            <p class="smallprint">Junta pelo menos mais uma casa para ter um trajeto.</p>
          )}

          <MapsLinks stops={stops} mode={mode} label="Abrir o trajeto no Google Maps" />

          {!isShared && (
            <div class="actions">
              <button
                type="button"
                class="btn"
                onClick={() =>
                  void share("A minha rota de tascas", { view: "my-route", shared: ids })
                }
              >
                <Share2 size={16} aria-hidden="true" />
                Partilhar rota
              </button>
              {stops.length > 1 && (
                <button
                  type="button"
                  class="btn"
                  onClick={() => saveGpx("A minha rota de tascas", { points: stops.map(gpxPoint) })}
                >
                  <Download size={16} aria-hidden="true" />
                  GPX para o GPS
                </button>
              )}
              <button
                type="button"
                class="btn btn--quiet"
                onClick={() => {
                  const before = myRoute.value;
                  setRoute([]);
                  notify("Rota esvaziada.", { label: "Anular", run: () => setRoute(before) });
                }}
              >
                Esvaziar
              </button>
            </div>
          )}
          <p class="smallprint">
            Distâncias e tempos são estimativas para planear ({PLACES.length} casas no guia; o
            Google Maps dá o trajeto real).
          </p>
        </>
      )}
    </div>
  );
}
