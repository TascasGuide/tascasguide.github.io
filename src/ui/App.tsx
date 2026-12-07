import {
  Bookmark,
  Compass,
  Info,
  List,
  Map as MapIcon,
  Moon,
  Motorbike,
  Plus,
  Route,
  Sun,
} from "lucide-preact";
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { PLACE_BY_ID } from "../data/index.ts";
import { ROAD_BY_ID } from "../data/roads.ts";
import { ROUTE_BY_ID } from "../data/routes.ts";
import type { Loc } from "../domain/url.ts";
import type { BaseLoc, Section } from "../state/store.ts";
import { communityEnabled } from "../api/community.ts";
import {
  base,
  closePlace,
  dismissToast,
  filters,
  isDark,
  loc,
  mobileMapOpen,
  plan,
  results,
  saved,
  sectionOf,
  takeOpener,
  toast,
  toggleTheme,
} from "../state/store.ts";
import { AboutView } from "./AboutView.tsx";
import { Link, Tile } from "./bits.tsx";
import { ExploreView } from "./ExploreView.tsx";
import { MapPane } from "./MapPane.tsx";
import { MotoView, RoadDetailView } from "./MotoView.tsx";
import { PlaceDetail, PlaceMissing } from "./PlaceDetail.tsx";
import { MyRouteView, RouteDetailView, RoutesView } from "./RouteViews.tsx";
import { SavedView } from "./SavedView.tsx";
import { SuggestView } from "./SuggestView.tsx";

function sectionLoc(section: Section): Loc {
  switch (section) {
    case "explore":
      return { view: "explore", filters: filters.value };
    case "routes":
      return { view: "routes" };
    case "moto":
      return { view: "moto", plan: plan.value };
    case "saved":
      return { view: "saved" };
    case "about":
      return { view: "about" };
  }
}

const SECTIONS: { key: Section; label: string; icon: ComponentChildren }[] = [
  { key: "explore", label: "Explorar", icon: <Compass size={20} aria-hidden="true" /> },
  { key: "routes", label: "Rotas", icon: <Route size={20} aria-hidden="true" /> },
  { key: "moto", label: "Moto", icon: <Motorbike size={20} aria-hidden="true" /> },
  { key: "saved", label: "Guardados", icon: <Bookmark size={20} aria-hidden="true" /> },
  { key: "about", label: "Sobre", icon: <Info size={20} aria-hidden="true" /> },
];

function NavLinks({ withIcons }: { withIcons: boolean }) {
  // A house that is no longer in the guide belongs to no section: nothing is highlighted. The
  // suggestion form has its own button in the masthead, so it does not light up "Sobre" either.
  const missing = loc.value.view === "place" && !PLACE_BY_ID.has(loc.value.id);
  const current = missing || base.value.view === "suggest" ? null : sectionOf(base.value.view);
  const savedCount = saved.value.length;
  return (
    <>
      {SECTIONS.map((section) => (
        <Link
          key={section.key}
          to={sectionLoc(section.key)}
          class="nav__item"
          aria-current={current === section.key ? "page" : undefined}
          onClick={() => {
            mobileMapOpen.value = false;
          }}
        >
          {withIcons && section.icon}
          <span>
            {section.label}
            {section.key === "saved" && savedCount > 0 && <sup>{savedCount}</sup>}
          </span>
        </Link>
      ))}
    </>
  );
}

function Masthead() {
  return (
    <header class="masthead">
      <Link to={sectionLoc("explore")} class="brand" aria-label="Tascas do Norte — início">
        <Tile size={30} />
        <span class="brand__name">Tascas do Norte</span>
      </Link>
      <nav class="nav nav--top" aria-label="Secções">
        <NavLinks withIcons={false} />
      </nav>
      {communityEnabled && (
        <Link
          to={{ view: "suggest" }}
          class="masthead__suggest"
          aria-current={base.value.view === "suggest" ? "page" : undefined}
          onClick={() => {
            mobileMapOpen.value = false;
          }}
        >
          <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
          <span>Sugerir</span>
        </Link>
      )}
      <button
        type="button"
        class="icon-btn"
        aria-label={isDark.value ? "Mudar para tema claro" : "Mudar para tema escuro"}
        title={isDark.value ? "Tema claro" : "Tema escuro"}
        onClick={toggleTheme}
      >
        {isDark.value ? (
          <Sun size={18} aria-hidden="true" />
        ) : (
          <Moon size={18} aria-hidden="true" />
        )}
      </button>
    </header>
  );
}

function BaseView({ at }: { at: BaseLoc }) {
  switch (at.view) {
    case "explore":
      return <ExploreView />;
    case "routes":
      return <RoutesView />;
    case "route":
      return <RouteDetailView id={at.id} />;
    case "my-route":
      return <MyRouteView shared={at.shared} />;
    case "moto":
      return <MotoView />;
    case "road":
      return <RoadDetailView id={at.id} />;
    case "saved":
      return <SavedView />;
    case "suggest":
      // Keyed by the pre-filled name, so arriving from another failed search starts a fresh form.
      return <SuggestView key={at.prefill ?? ""} prefill={at.prefill} />;
    case "about":
      return <AboutView />;
  }
}

function titleOf(current: Loc): string {
  const site = "Tascas do Norte";
  switch (current.view) {
    case "place": {
      const place = PLACE_BY_ID.get(current.id);
      return place ? `${place.name}, ${place.city} — ${site}` : `Casa não encontrada — ${site}`;
    }
    case "routes":
      return `Rotas — ${site}`;
    case "route":
      return `${ROUTE_BY_ID.get(current.id)?.title ?? "Rota"} — ${site}`;
    case "my-route":
      return `A minha rota — ${site}`;
    case "moto":
      return `Moto: almoço a caminho — ${site}`;
    case "road": {
      const road = ROAD_BY_ID.get(current.id)?.road;
      return `${road ? `${road.ref} ${road.title}` : "Estrada"} — ${site}`;
    }
    case "saved":
      return `Guardados — ${site}`;
    case "suggest":
      return `Sugerir uma casa — ${site}`;
    case "about":
      return `Sobre — ${site}`;
    case "explore":
      return `${site} — comer bem e barato, de Coimbra para cima`;
  }
}

function ToastHost() {
  const current = toast.value;
  return (
    <div class="toasts" role="status" aria-live="polite">
      {current && (
        <div class="toast" key={current.key}>
          <span>{current.text}</span>
          {current.action && (
            <button
              type="button"
              onClick={() => {
                current.action?.run();
                dismissToast();
              }}
            >
              {current.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function App() {
  const current = loc.value;
  const at = base.value;
  const mapOpen = mobileMapOpen.value;
  const place = current.view === "place" ? PLACE_BY_ID.get(current.id) : undefined;

  useEffect(() => {
    document.title = titleOf(current);
  }, [current]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && loc.peek().view === "place") closePlace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Closing a house returns keyboard focus to what opened it (a list row, a map pin, the "ao
  // acaso" button). Only when focus was lost with the page: if the person moved on to another
  // section by its link, that link keeps the focus.
  const wasPlace = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const isPlace = current.view === "place";
    if (wasPlace.current && !isPlace && !mobileMapOpen.peek()) {
      const active = document.activeElement;
      if (active === null || active === document.body) {
        const opener = takeOpener();
        const target = opener?.isConnected ? opener : panel.current;
        target?.focus({ preventScroll: true });
      }
    }
    if (!isPlace) takeOpener();
    wasPlace.current = isPlace;
  }, [current.view]);

  // Each screen keeps its own scroll position; a different route or list starts at the top.
  const scrollKey = at.view === "route" || at.view === "road" ? `${at.view}:${at.id}` : at.view;

  return (
    <div class={`app${mapOpen ? " is-map" : ""}${current.view === "place" ? " has-detail" : ""}`}>
      <Masthead />
      <div class="frieze" aria-hidden="true" />
      <div class="stage">
        <main class="panel">
          {/* A house page covers the list: keep the list out of reach of Tab and screen readers
              (`inert` is not in Preact's typings yet). */}
          <div
            class="panel__scroll"
            key={scrollKey}
            ref={panel}
            tabIndex={-1}
            {...{ inert: current.view === "place" }}
          >
            <BaseView at={at} />
          </div>
          {current.view === "place" && (place ? <PlaceDetail place={place} /> : <PlaceMissing />)}
        </main>
        <MapPane />
      </div>
      <button
        type="button"
        class="map-toggle"
        onClick={() => {
          mobileMapOpen.value = !mapOpen;
        }}
      >
        {mapOpen ? (
          <>
            <List size={16} aria-hidden="true" /> Lista
          </>
        ) : (
          <>
            <MapIcon size={16} aria-hidden="true" /> Mapa
            {at.view === "explore" && <sup>{results.value.length}</sup>}
          </>
        )}
      </button>
      <nav class="nav nav--tabs" aria-label="Secções">
        <NavLinks withIcons={true} />
      </nav>
      <ToastHost />
    </div>
  );
}
