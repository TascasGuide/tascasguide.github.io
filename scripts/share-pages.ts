/* Build-time half of the link previews: writes one tiny static page per shareable screen
   (every house, every ready-made route, the route list, the ride planner and every riding road)
   and fills the preview tags of the main page that need an absolute address.

   The pages are emitted as plain assets, so they never enter the app bundle, and the service
   worker is told to ignore them (see globIgnores in vite.config.ts): they are door mats for
   crawlers and share sheets, not something a visitor should cache. */

import type { Plugin } from "vite";
import { PLACE_BY_ID, PLACES } from "../src/data/index.ts";
import { ROADS } from "../src/data/roads.ts";
import { ROUTES } from "../src/data/routes.ts";
import { DEFAULT_PLAN } from "../src/domain/moto.ts";
import type { ShareContent, ShareTexts } from "../src/domain/share.ts";
import {
  IMAGE_ALT,
  IMAGE_HEIGHT,
  IMAGE_TYPE,
  IMAGE_WIDTH,
  escapeHtml,
  motoShareContent,
  motoShareTexts,
  placeShareContent,
  placeShareTexts,
  roadShareContent,
  roadShareTexts,
  routeShareContent,
  routeShareTexts,
  routesShareContent,
  routesShareTexts,
  sharePageHtml,
  sharePath,
  shareTarget,
} from "../src/domain/share.ts";
import type { Loc } from "../src/domain/url.ts";

/** Replaced in index.html by the tags that need an absolute address (or by nothing). */
export const SHARE_TAGS_MARKER = "<!-- tascas:share-tags -->";

function metaTag(key: string, content: string): string {
  return `<meta property="${key}" content="${escapeHtml(content)}" />`;
}

/** The site address from VITE_SITE_URL, normalised with a trailing slash; null when unusable. */
export function siteUrlOf(raw: string | undefined): string | null {
  const url = (raw ?? "").trim();
  if (url === "" || !/^https?:\/\/[^\s]+$/i.test(url)) return null;
  return url.endsWith("/") ? url : `${url}/`;
}

/** og:url, og:image and friends for the main page; only meaningful with a site address. */
export function mainShareTags(siteUrl: string): string {
  const image = `${siteUrl}og.png`;
  return [
    metaTag("og:url", siteUrl),
    metaTag("og:image", image),
    metaTag("og:image:width", String(IMAGE_WIDTH)),
    metaTag("og:image:height", String(IMAGE_HEIGHT)),
    metaTag("og:image:type", IMAGE_TYPE),
    metaTag("og:image:alt", IMAGE_ALT),
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<link rel="canonical" href="${escapeHtml(siteUrl)}" />`,
  ].join("\n    ");
}

export interface SharePageFile {
  /** Path inside the build output, e.g. "casa/<id>/index.html". */
  fileName: string;
  /** Redirect into the app, relative to the page's own address. */
  target: string;
  html: string;
}

/** Every small share page of the site, ready to be written out. */
export function sharePageFiles(siteUrl: string | null): SharePageFile[] {
  const image = siteUrl === null ? undefined : `${siteUrl}og.png`;
  const files: SharePageFile[] = [];

  const emit = (
    loc: Loc,
    texts: ShareTexts,
    content: ShareContent,
    hash: string,
    carryQuery = false,
  ): void => {
    const path = sharePath(loc);
    if (path === null) throw new Error(`no share page for view "${loc.view}"`);
    // Pages sit at different depths ("rotas/" vs "casa/<id>/"): the way back depends on it.
    const target = shareTarget(path, hash);
    const html = sharePageHtml({
      title: texts.title,
      description: texts.description,
      canonical: siteUrl === null ? undefined : `${siteUrl}${path}`,
      image,
      target,
      carryQuery,
      content,
    });
    files.push({ fileName: `${path}index.html`, target, html });
  };

  for (const place of PLACES) {
    emit(
      { view: "place", id: place.id },
      placeShareTexts(place),
      placeShareContent(place),
      `#/casa/${place.id}`,
    );
  }
  emit({ view: "routes" }, routesShareTexts(), routesShareContent(), "#/rotas");
  for (const route of ROUTES) {
    const stops = route.days.flatMap((day) =>
      day.stops.flatMap((id) => {
        const stop = PLACE_BY_ID.get(id);
        return stop ? [`${stop.name}, ${stop.city}`] : [];
      }),
    );
    emit(
      { view: "route", id: route.id },
      routeShareTexts(route),
      routeShareContent(route, stops),
      `#/rotas/${route.id}`,
    );
  }
  emit({ view: "moto", plan: DEFAULT_PLAN }, motoShareTexts(), motoShareContent(), "#/moto", true);
  for (const entry of ROADS) {
    emit(
      { view: "road", id: entry.road.id },
      roadShareTexts(entry.road),
      roadShareContent(
        entry.road,
        entry.stops.map(({ item }) => `${item.name}, ${item.city}`),
      ),
      `#/moto/${entry.road.id}`,
    );
  }
  return files;
}

export function sharePages(): Plugin {
  let siteUrl: string | null = null;

  return {
    name: "tascas-share-pages",
    configResolved(config) {
      siteUrl = siteUrlOf(config.env.VITE_SITE_URL);
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        return html.replace(SHARE_TAGS_MARKER, siteUrl === null ? "" : mainShareTags(siteUrl));
      },
    },
    generateBundle() {
      for (const page of sharePageFiles(siteUrl)) {
        this.emitFile({ type: "asset", fileName: page.fileName, source: page.html });
      }
    },
  };
}
