import { useSignal } from "@preact/signals";
import { ArrowRight, Plus, Search, Shuffle, SlidersHorizontal, X } from "lucide-preact";
import { useEffect, useRef } from "preact/hooks";
import { communityEnabled } from "../api/community.ts";
import { EDITION, monthLabel, PLACES, REGION_COUNT, REGIONS, TOWN_COUNT } from "../data/index.ts";
import { ROUTES } from "../data/routes.ts";
import type { SortKey } from "../domain/filter.ts";
import {
  activeCount,
  DEFAULT_FILTERS,
  SORT_KEYS,
  SORT_LABEL,
  toggleIn,
  typeCounts,
} from "../domain/filter.ts";
import { haversineKm } from "../domain/geo.ts";
import { weekdayName } from "../domain/hours.ts";
import type { Price } from "../domain/schema.ts";
import { PLACE_TYPES, PRICES, TYPE_SHORT } from "../domain/schema.ts";
import {
  boundsOnly,
  filters,
  go,
  loc,
  locating,
  openPlace,
  plan,
  resetFilters,
  results,
  setFilters,
  sortByNearest,
  today,
  userLocation,
} from "../state/store.ts";
import { formatCount, Link, plural } from "./bits.tsx";
import { InstallNote } from "./Install.tsx";
import { PlaceRow } from "./PlaceRow.tsx";

/** The tier buttons carry their approximate euro band: "€ ≈ até 12 €", "€€ ≈ 12–25 €". */
const PRICE_SHORT: Record<Price, string> = { 1: "≈ até 12\u00a0€", 2: "≈ 12–25\u00a0€" };
const PRICE_ARIA: Record<Price, string> = {
  1: "Barato: cerca de até 12 euros por pessoa",
  2: "Médio: cerca de 12 a 25 euros por pessoa",
};

function Hero() {
  return (
    <header class="hero">
      <p class="overline">Edição de {monthLabel(EDITION)}</p>
      <h1 class="hero__title">Comer bem e barato, de Coimbra para cima.</h1>
      <p class="standfirst">
        Tascas, adegas e casas de bairro onde ainda se almoça por pouco — sem turistadas nem contas
        de 60&nbsp;€.
      </p>
      <ul class="stats">
        <li>
          <b>{PLACES.length}</b> casas
        </li>
        <li>
          <b>{TOWN_COUNT}</b> terras
        </li>
        <li>
          <b>{REGIONS.length}</b> regiões
        </li>
      </ul>
      <ul class="starts">
        <li>
          <button
            type="button"
            class="start"
            aria-label="Perto de mim: ordenar as casas pela distância a que estás"
            onClick={() => void sortByNearest()}
          >
            <span aria-live="polite">{locating.value ? "A localizar…" : "Perto de mim"}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </li>
        <li>
          <Link
            to={{ view: "routes" }}
            class="start"
            aria-label={`${ROUTES.length} rotas prontas, do Porto a pé a três dias em Trás-os-Montes`}
          >
            <span>{ROUTES.length} rotas</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <Link
            to={{ view: "moto", plan: plan.value }}
            class="start"
            aria-label="De moto: onde almoça o grupo, no percurso que vão fazer"
          >
            <span>De moto</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </li>
      </ul>
    </header>
  );
}

function FilterBar() {
  const f = filters.value;
  const counts = typeCounts(PLACES, f, today.value);
  const total = PLACE_TYPES.reduce((sum, t) => sum + counts[t], 0);
  const extra =
    (f.region !== "" ? 1 : 0) +
    (f.prices.length > 0 ? 1 : 0) +
    (f.special ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0);
  const open = useSignal(extra > 0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      // A house page covers the list: its search box is not there to be focused.
      if (event.key === "/" && !typing && loc.peek().view !== "place") {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section class={`filters${open.value ? " is-open" : ""}`} aria-label="Pesquisa e filtros">
      <div class="search">
        <Search size={20} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={f.q}
          placeholder="Procurar casa, terra ou prato"
          aria-label="Procurar casa, terra ou prato"
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          onInput={(event) => setFilters({ q: event.currentTarget.value })}
        />
        {f.q !== "" && (
          <button
            type="button"
            class="icon-btn"
            aria-label="Limpar pesquisa"
            onClick={() => {
              setFilters({ q: "" });
              input.current?.focus();
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          class={`more${open.value ? " is-open" : ""}`}
          aria-expanded={open.value}
          aria-controls="facets"
          onClick={() => {
            open.value = !open.value;
          }}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          Filtros
          {extra > 0 && <span class="more__n">{extra}</span>}
        </button>
      </div>

      <div class="types">
        <button
          type="button"
          class="type type--today"
          aria-pressed={f.openToday}
          title={`Só casas sem folga hoje, ${weekdayName(today.value)}. Confirma sempre o horário.`}
          onClick={() => setFilters({ openToday: !f.openToday })}
        >
          <span class="type__dot" aria-hidden="true" />
          Abertas hoje
        </button>
        <div class="types__group" role="group" aria-label="Tipo de casa">
          <button
            type="button"
            class="type"
            aria-pressed={f.types.length === 0}
            onClick={() => setFilters({ types: [] })}
          >
            Todas <sup>{total}</sup>
          </button>
          {PLACE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              class="type"
              aria-pressed={f.types.includes(type)}
              disabled={counts[type] === 0 && !f.types.includes(type)}
              onClick={() => setFilters({ types: toggleIn(f.types, type) })}
            >
              {TYPE_SHORT[type]} <sup>{counts[type]}</sup>
            </button>
          ))}
        </div>
      </div>

      {open.value && (
        <div class="facets" id="facets">
          <label class="field">
            <span class="field__label">Região</span>
            <select
              value={f.region}
              onChange={(event) => setFilters({ region: event.currentTarget.value })}
            >
              <option value="">Todas as regiões</option>
              {REGIONS.map((region) => (
                <option key={region} value={region}>
                  {region} ({REGION_COUNT.get(region) ?? 0})
                </option>
              ))}
            </select>
          </label>
          <div class="field" role="group" aria-labelledby="price-label">
            <span class="field__label" id="price-label">
              Preço por pessoa
            </span>
            <div class="seg seg--price">
              {PRICES.map((price) => (
                <button
                  key={price}
                  type="button"
                  aria-pressed={f.prices.includes(price)}
                  aria-label={PRICE_ARIA[price]}
                  onClick={() => setFilters({ prices: toggleIn(f.prices, price).sort() })}
                >
                  <b>{"€".repeat(price)}</b>
                  <small>{PRICE_SHORT[price]}</small>
                </button>
              ))}
            </div>
          </div>
          <label class="check">
            <input
              type="checkbox"
              checked={f.minRating > 0}
              onChange={(event) => setFilters({ minRating: event.currentTarget.checked ? 4.5 : 0 })}
            />
            <span>Nota 4,5 ou mais</span>
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={f.special}
              onChange={(event) => setFilters({ special: event.currentTarget.checked })}
            />
            <span>Experiências diferentes</span>
          </label>
        </div>
      )}
    </section>
  );
}

function ResultList() {
  const f = filters.value;
  const items = results.value;
  // A search that found nothing becomes the name of the house to suggest.
  const query = f.q.trim();
  const here = userLocation.value;
  const active = activeCount(f);
  const showKm = f.sort === "near" && here !== null;

  const onSort = (value: string): void => {
    const sort = (SORT_KEYS as readonly string[]).includes(value)
      ? (value as SortKey)
      : "recommended";
    if (sort === "near") void sortByNearest();
    else setFilters({ sort });
  };

  const surprise = (): void => {
    const pick = items[Math.floor(Math.random() * items.length)];
    if (pick) openPlace(pick.id);
  };

  return (
    <section class="results" aria-label="Casas">
      <div class="results__head">
        <h2 class="results__count" aria-live="polite">
          <b>{formatCount(items.length)}</b> {items.length === 1 ? "casa" : "casas"}
          {boundsOnly.value && <span> nesta zona do mapa</span>}
        </h2>
        <div class="results__tools">
          {(active > 0 || boundsOnly.value) && (
            <button
              type="button"
              class="textlink"
              onClick={() => {
                boundsOnly.value = false;
                resetFilters();
              }}
            >
              Limpar filtros
            </button>
          )}
          <label class="sort">
            <span class="sr-only">Ordenar por</span>
            <select value={f.sort} onChange={(event) => onSort(event.currentTarget.value)}>
              {SORT_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            class="icon-btn icon-btn--box"
            title="Surpreende-me: abre uma casa ao acaso"
            aria-label="Abrir uma casa ao acaso"
            disabled={items.length === 0}
            onClick={surprise}
          >
            <Shuffle size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {items.length > 0 ? (
        <ol class="list">
          {items.map((place) => (
            <PlaceRow
              key={place.id}
              place={place}
              km={showKm && here ? haversineKm(here, place) : null}
            />
          ))}
        </ol>
      ) : (
        <div class="empty">
          <p class="empty__title">Nada por aqui.</p>
          <p>
            Nenhuma casa corresponde a esta combinação
            {boundsOnly.value ? " dentro da zona visível do mapa" : ""}. Tira um filtro ou procura
            por outra terra.
          </p>
          {communityEnabled && <p>Conheces uma casa que devia estar aqui? Diz-nos qual.</p>}
          <div class="actions">
            {communityEnabled && (
              <Link to={{ view: "suggest", prefill: query || undefined }} class="btn btn--primary">
                <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                {query ? `Sugerir «${query}»` : "Sugerir uma casa"}
              </Link>
            )}
            <button
              type="button"
              class="btn"
              onClick={() => {
                boundsOnly.value = false;
                resetFilters();
              }}
            >
              Ver todas as casas
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Colophon() {
  return (
    <footer class="colophon">
      <p>
        {plural(PLACES.length, "casa", "casas")}, edição de {monthLabel(EDITION)}. Preços
        indicativos por pessoa, sem vinho. Confirma sempre o horário antes de ir.
      </p>
      <p>
        <Link to={{ view: "about" }} class="textlink">
          Como é feito este guia
        </Link>
        {communityEnabled && (
          <>
            {" · "}
            <Link to={{ view: "suggest" }} class="textlink">
              Sugerir uma casa
            </Link>
          </>
        )}
      </p>
    </footer>
  );
}

export function ExploreView() {
  return (
    <>
      <Hero />
      <FilterBar />
      <InstallNote />
      <ResultList />
      <Colophon />
    </>
  );
}

/** Used by the About page: jump to the list filtered to one region. */
export function exploreRegion(region: string): void {
  go({ view: "explore", filters: { ...DEFAULT_FILTERS, region } });
}
