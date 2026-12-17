import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Map as MapIcon,
  MessageCircle,
  Navigation,
  Phone,
  Route,
  Share2,
} from "lucide-preact";
import { useEffect, useRef } from "preact/hooks";
import { communityEnabled } from "../api/community.ts";
import { monthLabel, PLACES } from "../data/index.ts";
import { roadsNear } from "../data/roads.ts";
import { routesThrough } from "../data/routes.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import { isOpenOn } from "../domain/hours.ts";
import { nearestTo } from "../domain/geo.ts";
import { clockOf, groupMessage, whatsAppUrl } from "../domain/moto.ts";
import { mapsDirectionsToUrl, mapsSearchUrl } from "../domain/route.ts";
import type { Place } from "../domain/schema.ts";
import {
  formatPriceRange,
  PRICE_BAND,
  scheduleLabel,
  telHref,
  townOf,
  TYPE_LABEL,
} from "../domain/schema.ts";
import {
  base,
  boundsOnly,
  closePlace,
  go,
  mobileMapOpen,
  rideStops,
  routeSet,
  savedSet,
  toggleInRoute,
  toggleSaved,
  toggleVisited,
  visitedSet,
  today,
} from "../state/store.ts";
import { absoluteUrl, formatCount, formatRating, Link, share } from "./bits.tsx";
import { PlaceRow } from "./PlaceRow.tsx";
import { ReportForm } from "./ReportForm.tsx";
import { Reviews } from "./Reviews.tsx";

const BACK_LABEL: Record<string, string> = {
  explore: "Lista",
  routes: "Rotas",
  route: "Rota",
  "my-route": "A minha rota",
  moto: "Moto",
  road: "Estrada",
  suggest: "Sugerir",
  saved: "Guardados",
  about: "Sobre",
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function PlaceDetail({ place }: { place: Place }) {
  const el = useRef<HTMLElement>(null);
  const isSaved = savedSet.value.has(place.id);
  const isVisited = visitedSet.value.has(place.id);
  const inRoute = routeSet.value.has(place.id);
  const nearby = nearestTo(
    place,
    PLACES.filter((p) => p.id !== place.id),
    4,
  );
  const through = routesThrough(place.id);
  const roads = roadsNear(place);
  // When the house is on the ride being planned, the message carries the expected arrival.
  const onRide =
    base.value.view === "moto"
      ? rideStops.value.shown.find((stop) => stop.place.id === place.id)
      : undefined;
  const note = groupMessage({
    place,
    url: absoluteUrl({ view: "place", id: place.id }),
    ...(onRide && onRide.arrival !== null ? { arrival: clockOf(onRide.arrival) } : {}),
  });

  // A new house starts at the top, with focus on its name for keyboard and screen-reader users.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    node.scrollTop = 0;
    node.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [place.id]);

  return (
    <article class="detail" ref={el} aria-labelledby="detail-title">
      <div class="detail__bar">
        <button type="button" class="back" onClick={closePlace}>
          <ArrowLeft size={18} aria-hidden="true" />
          {BACK_LABEL[base.value.view] ?? "Voltar"}
        </button>
        <div class="detail__bar-tools">
          <button
            type="button"
            class="icon-btn only-mobile"
            aria-label="Ver no mapa"
            title="Ver no mapa"
            onClick={() => {
              mobileMapOpen.value = true;
            }}
          >
            <MapIcon size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            class="icon-btn"
            aria-label="Partilhar esta casa"
            title="Partilhar"
            onClick={() => void share(place.name, { view: "place", id: place.id })}
          >
            <Share2 size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <header class="detail__head">
        <p class="overline">{TYPE_LABEL[place.type]}</p>
        <h1 id="detail-title" tabIndex={-1}>
          {place.name}
        </h1>
        <p class="detail__where">
          {place.city}
          {townOf(place) !== place.region && (
            <>
              <span class="sep" aria-hidden="true">
                /
              </span>
              {place.region === "Galiza" ? "Galiza, Espanha" : `Distrito de ${place.region}`}
            </>
          )}
        </p>
        {place.address && <p class="detail__address">{place.address}</p>}
        {(place.closedDays || place.phone) && (
          <p class="detail__practical">
            {place.closedDays && (
              <span>
                {scheduleLabel(place.closedDays)}
                {isOpenOn(place, today.value) === false && <b class="row__rest"> (hoje)</b>}
              </span>
            )}
            {place.closedDays && place.phone && (
              <span class="sep" aria-hidden="true">
                /
              </span>
            )}
            {place.phone && (
              <a class="textlink" href={telHref(place.phone)}>
                {place.phone}
              </a>
            )}
          </p>
        )}
        {place.special && <span class="tag tag--yellow">Experiência diferente</span>}
      </header>

      <dl class="facts">
        <div>
          <dt>Nota</dt>
          {place.rating !== undefined ? (
            <dd>
              <b>{formatRating(place.rating)}</b>
              <small>{formatCount(place.reviews ?? 0)} críticas no Google</small>
            </dd>
          ) : (
            <dd>
              <b>—</b>
              <small>sem nota registada</small>
            </dd>
          )}
        </div>
        <div>
          <dt>Preço</dt>
          {place.priceRange ? (
            <dd>
              <b class="is-range">{formatPriceRange(place.priceRange)}</b>
              <small>por pessoa, sem vinho</small>
            </dd>
          ) : (
            <dd>
              <b>{"€".repeat(place.price)}</b>
              <small>{PRICE_BAND[place.price]} por pessoa</small>
            </dd>
          )}
        </div>
        <div>
          <dt>Verificada</dt>
          <dd>
            <small class="facts__date">{monthLabel(place.checked)}</small>
          </dd>
        </div>
      </dl>

      <p class="detail__note">{place.note}</p>

      <section class="block">
        <h2 class="label">O que pedir</h2>
        <ul class="menu">
          {place.dishes.map((dish) => (
            <li key={dish}>{dish}</li>
          ))}
        </ul>
      </section>

      {(place.lunchOnly || place.cashOnly || place.bookAhead || place.approx) && (
        <ul class="notices">
          {place.lunchOnly && (
            <li>
              <b>Só almoços.</b> Não serve jantares.
            </li>
          )}
          {place.cashOnly && (
            <li>
              <b>Só dinheiro.</b> Não contes com multibanco.
            </li>
          )}
          {place.bookAhead && (
            <li>
              <b>Reserva.</b> Convém marcar mesa antes de ir.
            </li>
          )}
          {place.approx && (
            <li>
              <b>Localização aproximada.</b> O ponto no mapa marca a rua, não a porta.
            </li>
          )}
        </ul>
      )}

      <div class="actions">
        <a class="btn btn--primary" href={mapsSearchUrl(place)} target="_blank" rel="noopener">
          Abrir no Google Maps
          <ArrowUpRight size={18} aria-hidden="true" />
        </a>
        <a class="btn" href={mapsDirectionsToUrl(place)} target="_blank" rel="noopener">
          <Navigation size={16} aria-hidden="true" />
          Direções
        </a>
        {place.phone && (
          <a
            class="btn"
            href={telHref(place.phone)}
            aria-label={`Ligar para ${place.name}: ${place.phone}`}
          >
            <Phone size={16} aria-hidden="true" />
            Ligar
          </a>
        )}
        <a
          class="btn"
          href={whatsAppUrl(note)}
          target="_blank"
          rel="noopener"
          title="Abre o WhatsApp com a morada, a ficha e o link do mapa prontos a enviar"
        >
          <MessageCircle size={16} aria-hidden="true" />
          Enviar ao grupo
        </a>
      </div>

      <div class="toggles" role="group" aria-label="As tuas listas">
        <button
          type="button"
          class="toggle"
          aria-pressed={isSaved}
          onClick={() => toggleSaved(place.id)}
        >
          <Bookmark size={16} aria-hidden="true" />
          Quero ir
        </button>
        <button
          type="button"
          class="toggle"
          aria-pressed={isVisited}
          onClick={() => toggleVisited(place.id)}
        >
          <Check size={16} aria-hidden="true" />
          Já fui
        </button>
        <button
          type="button"
          class="toggle"
          aria-pressed={inRoute}
          onClick={() => toggleInRoute(place.id)}
        >
          <Route size={16} aria-hidden="true" />
          {inRoute ? "Na minha rota" : "Pôr na rota"}
        </button>
      </div>

      <p class="smallprint">
        Horário, folga e férias mudam sem aviso: confirma no Google Maps antes de fazer quilómetros.
        Muitas destas casas só servem almoços.
      </p>

      {/* Keyed by house, like the reviews: a half-written report must not move to the next one. */}
      {communityEnabled && <ReportForm key={place.id} place={place} />}

      {/* Keyed by house: a review still being sent belongs to the house it was written for, and
          must not leave its "Obrigado" (or its half-written form) on the next one. */}
      <Reviews key={place.id} place={place} />

      {(through.length > 0 || roads.length > 0) && (
        <section class="block">
          <h2 class="label">Faz parte de</h2>
          <ul class="through">
            {through.map((route) => (
              <li key={route.id}>
                <Link to={{ view: "route", id: route.id }} class="textlink">
                  {route.title}
                </Link>
                <span> — {route.area}</span>
              </li>
            ))}
            {roads.map(({ road }) => (
              <li key={road.id}>
                <Link to={{ view: "road", id: road.id }} class="textlink">
                  {road.ref} {road.title}
                </Link>
                <span> — estrada de moto, {road.region}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="block">
        <h2 class="label">Perto daqui</h2>
        <ol class="list list--inset">
          {nearby.map(({ item, km }) => (
            <PlaceRow key={item.id} place={item} km={km} />
          ))}
        </ol>
      </section>

      {place.sources && place.sources.length > 0 && (
        <section class="block">
          <h2 class="label">Fontes</h2>
          <ul class="sources">
            {place.sources.map((url) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noopener" class="textlink">
                  {hostOf(url)}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

export function PlaceMissing() {
  const title = useRef<HTMLParagraphElement>(null);
  // Same as a real house: focus lands on the page's heading so it is announced.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

  return (
    <article class="detail" aria-labelledby="detail-missing">
      <div class="detail__bar">
        <button type="button" class="back" onClick={closePlace}>
          <ArrowLeft size={18} aria-hidden="true" />
          Voltar
        </button>
      </div>
      <div class="empty">
        <p class="empty__title" id="detail-missing" ref={title} tabIndex={-1}>
          Esta casa já não está no guia.
        </p>
        <p>O link pode ser antigo, ou a casa fechou e saiu da lista.</p>
        <button
          type="button"
          class="btn btn--primary"
          onClick={() => {
            boundsOnly.value = false;
            mobileMapOpen.value = false;
            go({ view: "explore", filters: { ...DEFAULT_FILTERS } }, { replace: true });
          }}
        >
          Ver todas as casas
        </button>
      </div>
    </article>
  );
}
