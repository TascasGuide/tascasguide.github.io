/* Link previews: the tags and the tiny static pages that let WhatsApp, Telegram, X, Slack and
   friends show a card for a shared house, route or riding road. The crawlers behind those cards
   do not run JavaScript and never see the URL hash, so each shareable screen gets a small page
   of its own at build time, with its own title, description and address, that redirects straight
   into the app.

   Pure module: no DOM, no Node APIs. The build plugin in scripts/share-pages.ts and the tests
   are the only callers so far; the share buttons in src/ui/ will move to `sharePageUrl` later. */

import type { Plan } from "./moto.ts";
import { planToQuery } from "./moto.ts";
import type { Place } from "./schema.ts";
import { TYPE_LABEL, townOf } from "./schema.ts";
import type { Loc } from "./url.ts";

/** The same slug rule as `parseHash` in url.ts: ids travel in paths, so they must be safe. */
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const SITE_NAME = "Tascas do Norte";
export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 630;
export const IMAGE_TYPE = "image/png";
export const IMAGE_ALT = "Capa do guia Tascas do Norte: comer bem e barato, de Coimbra para cima.";

/** Longest a card description should be; apps cut mid-sentence anyway, we cut at a word. */
export const DESCRIPTION_MAX = 160;

/** Throws on an id that could escape its path segment; returns the id untouched. */
export function assertShareId(id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error(`unsafe id for a share page: "${id}"`);
  return id;
}

/** Escapes text for use inside an HTML attribute or element. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Collapses whitespace and shortens to `max` characters, ending on a word boundary. */
export function trimText(text: string, max: number = DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  const head = (space > 0 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "");
  return `${head}…`;
}

export interface ShareTexts {
  title: string;
  description: string;
}

/** The structural minimum the share texts need; the real data types satisfy it. */
export interface ShareRoute {
  id: string;
  title: string;
  area: string;
  intro: string;
}

export interface ShareRoad {
  id: string;
  ref: string;
  title: string;
  region: string;
  summary: string;
  km: number;
}

export function placeShareTexts(
  place: Pick<Place, "name" | "city" | "region" | "type" | "dishes">,
): ShareTexts {
  const town = townOf(place);
  const where = town === place.region ? town : `${town}, ${place.region}`;
  return {
    title: `${place.name}, ${town} — ${SITE_NAME}`,
    description: trimText(
      `${TYPE_LABEL[place.type]} em ${where}. ${place.dishes.slice(0, 3).join(", ")}.`,
    ),
  };
}

export function routeShareTexts(route: ShareRoute): ShareTexts {
  return {
    title: `${route.title} — ${SITE_NAME}`,
    description: trimText(`${route.area}. ${route.intro}`),
  };
}

export function routesShareTexts(): ShareTexts {
  return {
    title: `Rotas prontas — ${SITE_NAME}`,
    description: trimText(
      "Rotas de tasca em tasca pelo Norte: dois ou três dias de balcões, petiscos e cozinha regional, com mapa, instruções e GPX.",
    ),
  };
}

export function roadShareTexts(road: ShareRoad): ShareTexts {
  return {
    title: `${road.ref} ${road.title} — ${SITE_NAME}`,
    description: trimText(`${road.km} km, ${road.region}. ${road.summary}`),
  };
}

export function motoShareTexts(): ShareTexts {
  return {
    title: `Almoço a caminho — ${SITE_NAME}`,
    description: trimText(
      "Planeia o passeio de moto de um ponto a outro e vê as tascas do Norte que ficam no caminho, em ordem de marcha e com horas de chegada.",
    ),
  };
}

/**
 * Path of the small static page for a screen, relative to the site root, with a trailing slash:
 * "casa/<id>/". Screens with no page of their own (the explore list, a personal route, the saved
 * list) return null: their links keep the plain address of the guide.
 */
export function sharePath(loc: Loc): string | null {
  switch (loc.view) {
    case "place":
      return `casa/${assertShareId(loc.id)}/`;
    case "route":
      return `rotas/${assertShareId(loc.id)}/`;
    case "routes":
      return "rotas/";
    case "moto":
      return "moto/";
    case "road":
      return `moto/${assertShareId(loc.id)}/`;
    default:
      return null;
  }
}

/**
 * Relative redirect from the small page at `path` (as `sharePath` returns it, e.g. "rotas/" or
 * "casa/<id>/") back to the main page of the guide, landing on `hash`. One "../" per folder, so
 * it works for pages one folder deep and two deep alike, at the site root or under a sub-folder.
 */
export function shareTarget(path: string, hash: string): string {
  const folders = path.split("/").filter((part) => part !== "").length;
  return `${"../".repeat(folders)}${hash}`;
}

/**
 * The full address of the small page for a screen, resolved against the address of the page the
 * visitor is on, so it works at the site root, under a sub-folder and on localhost alike.
 * A ride plan carries its query, because moto/index.html passes it on into the hash.
 * Returns null for screens with no page of their own.
 */
export function sharePageUrl(loc: Loc, base: string): string | null {
  const path = sharePath(loc);
  if (path === null) return null;
  const query = loc.view === "moto" ? planQuery(loc.plan) : "";
  return new URL(path + query, base).href;
}

function planQuery(plan: Plan): string {
  const query = planToQuery(plan);
  return query === "" ? "" : `?${query}`;
}

export interface SharePage {
  title: string;
  description: string;
  /** Absolute address of this page (og:url and canonical). Left out when the site address is unknown. */
  canonical?: string | undefined;
  /** Absolute address of the preview image. Left out when the site address is unknown. */
  image?: string | undefined;
  /** Relative redirect target into the app, e.g. "../../#/casa/<id>". */
  target: string;
  /** Carry the page's own query string into the hash: the ride planner is shared that way. */
  carryQuery?: boolean | undefined;
}

function metaTag(attr: "property" | "name", key: string, content: string): string {
  return `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`;
}

/** A whole tiny page: preview tags first, then an immediate relative redirect into the app. */
export function sharePageHtml(page: SharePage): string {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const tags: string[] = [
    metaTag("property", "og:type", "website"),
    metaTag("property", "og:site_name", SITE_NAME),
    metaTag("property", "og:locale", "pt_PT"),
    metaTag("property", "og:title", page.title),
    metaTag("property", "og:description", page.description),
  ];
  if (page.canonical !== undefined) tags.push(metaTag("property", "og:url", page.canonical));
  if (page.image !== undefined) {
    tags.push(
      metaTag("property", "og:image", page.image),
      metaTag("property", "og:image:width", String(IMAGE_WIDTH)),
      metaTag("property", "og:image:height", String(IMAGE_HEIGHT)),
      metaTag("property", "og:image:type", IMAGE_TYPE),
      metaTag("property", "og:image:alt", IMAGE_ALT),
    );
  }
  tags.push(
    metaTag("name", "twitter:card", page.image === undefined ? "summary" : "summary_large_image"),
    metaTag("name", "twitter:title", page.title),
    metaTag("name", "twitter:description", page.description),
  );
  if (page.image !== undefined) tags.push(metaTag("name", "twitter:image", page.image));
  if (page.canonical !== undefined) {
    tags.push(`<link rel="canonical" href="${escapeHtml(page.canonical)}" />`);
  }

  const redirect =
    page.carryQuery === true
      ? `${JSON.stringify(page.target)} + location.search`
      : JSON.stringify(page.target);

  return `<!doctype html>
<html lang="pt-PT">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    ${tags.join("\n    ")}
    <script>location.replace(${redirect});</script>
  </head>
  <body>
    <p>A abrir o guia…</p>
    <p><a href="${escapeHtml(page.target)}">Continuar para o guia</a></p>
  </body>
</html>
`;
}
