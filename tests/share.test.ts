import { describe, expect, it } from "vitest";
import { PLACES } from "../src/data/index.ts";
import { ROADS } from "../src/data/roads.ts";
import { ROUTES } from "../src/data/routes.ts";
import { sharePageFiles } from "../scripts/share-pages.ts";
import type { SharePage } from "../src/domain/share.ts";
import {
  DESCRIPTION_MAX,
  assertShareId,
  escapeHtml,
  motoShareTexts,
  placeShareTexts,
  roadShareTexts,
  routeShareTexts,
  routesShareTexts,
  sharePageHtml,
  sharePageUrl,
  sharePath,
  shareTarget,
  trimText,
} from "../src/domain/share.ts";
import type { Loc } from "../src/domain/url.ts";
import { parseHash } from "../src/domain/url.ts";
import { queryToPlan } from "../src/domain/moto.ts";

const xico = PLACES.find((p) => p.id === "casa-dos-presuntos-xico-porto");
const porco = PLACES.find((p) => p.id === "oporco-wine-tapas-pinhao");

describe("escapeHtml", () => {
  it("escapes the characters that would break out of an attribute", () => {
    expect(escapeHtml(`Casa dos Presuntos "Xico"`)).toBe("Casa dos Presuntos &quot;Xico&quot;");
    expect(escapeHtml("O’Porco - Wine & Tapas")).toBe("O’Porco - Wine &amp; Tapas");
    expect(escapeHtml("<script>alert('x')</script>")).toBe(
      "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;",
    );
  });

  it("leaves plain Portuguese text alone", () => {
    expect(escapeHtml("Taberna d'Aldeia — almoço à moda da casa")).toBe(
      "Taberna d&#39;Aldeia — almoço à moda da casa",
    );
  });
});

describe("trimText", () => {
  it("keeps short text as it is", () => {
    expect(trimText("Tasca e petiscos em Porto.")).toBe("Tasca e petiscos em Porto.");
  });

  it("collapses whitespace", () => {
    expect(trimText("  dois\n  espaços  aqui ")).toBe("dois espaços aqui");
  });

  it("cuts at a word boundary and marks the cut", () => {
    const long = "palavra ".repeat(40).trim();
    const cut = trimText(long, 50);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.slice(0, -1).endsWith(" ")).toBe(false);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });

  it("does not end the cut on a dangling comma or colon", () => {
    const cut = trimText("bacalhau, broa, vinho da casa, e o resto da lista toda até encher", 30);
    expect(cut.slice(-2)).not.toBe(",…");
  });
});

describe("assertShareId", () => {
  it("accepts the slugs the guide uses", () => {
    expect(assertShareId("casa-dos-presuntos-xico-porto")).toBe("casa-dos-presuntos-xico-porto");
  });

  it.each(['Casa dos Presuntos "Xico"', "../etc", "MAIUSCULAS", "com_underscore", ""])(
    "rejects anything that could escape a path: %s",
    (id) => {
      expect(() => assertShareId(id)).toThrow();
    },
  );
});

describe("share texts", () => {
  it("names the house and its town, with type, region and dishes in the description", () => {
    expect(xico).toBeDefined();
    const texts = placeShareTexts(xico!);
    expect(texts.title).toBe(`Casa dos Presuntos "Xico", Porto — Tascas do Norte`);
    expect(texts.description).toContain("Tasca e petiscos em Porto.");
    expect(texts.description).toContain("Rojões, salpicão de Cinfães, sandes de presunto.");
    expect(texts.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it("adds the region when it is not the town, as across the border", () => {
    const galiza = PLACES.find((p) => p.region === "Galiza");
    expect(galiza).toBeDefined();
    expect(placeShareTexts(galiza!).description).toContain(`, ${galiza!.region}.`);
  });

  it("keeps every house description within the card length", () => {
    for (const place of PLACES) {
      const texts = placeShareTexts(place);
      expect(texts.title.length).toBeGreaterThan(0);
      expect(texts.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    }
  });

  it("describes routes, the route list, roads and the planner", () => {
    expect(routeShareTexts(ROUTES[0]!).title).toBe("O clássico do Norte — Tascas do Norte");
    expect(routeShareTexts(ROUTES[0]!).description).toContain("Porto, costa até Viana");
    expect(routesShareTexts().title).toBe("Rotas prontas — Tascas do Norte");
    const road = ROADS[0]!.road;
    expect(roadShareTexts(road).title).toBe(`${road.ref} ${road.title} — Tascas do Norte`);
    expect(roadShareTexts(road).description).toContain(`${road.km} km, ${road.region}.`);
    expect(motoShareTexts().description).toContain("passeio de moto");
  });
});

describe("sharePath", () => {
  it("gives each shareable screen a page of its own", () => {
    expect(sharePath({ view: "place", id: "o-copinhos-braganca" })).toBe(
      "casa/o-copinhos-braganca/",
    );
    expect(sharePath({ view: "route", id: "douro" })).toBe("rotas/douro/");
    expect(sharePath({ view: "routes" })).toBe("rotas/");
    expect(sharePath({ view: "moto", plan: queryToPlan("") })).toBe("moto/");
    expect(sharePath({ view: "road", id: "n222-regua-pinhao" })).toBe("moto/n222-regua-pinhao/");
  });

  it("leaves the screens with no page of their own without one", () => {
    expect(sharePath(parseHash("#/"))).toBe(null);
    expect(sharePath(parseHash("#/?q=bacalhau"))).toBe(null);
    expect(sharePath({ view: "saved" })).toBe(null);
    expect(sharePath({ view: "my-route", shared: ["o-copinhos-braganca"] })).toBe(null);
    expect(sharePath({ view: "about" })).toBe(null);
  });

  it("refuses to build a path from an unsafe id", () => {
    expect(() => sharePath({ view: "place", id: "../secrets" })).toThrow();
  });
});

describe("share page round-trip", () => {
  it("every house page path lands back on its house through parseHash", () => {
    for (const place of PLACES) {
      const path = sharePath({ view: "place", id: place.id });
      expect(parseHash(`#/${path!.replace(/\/$/, "")}`)).toEqual({ view: "place", id: place.id });
    }
  });

  it("every route page, the route list, the planner and every road page round-trip too", () => {
    expect(parseHash("#/rotas")).toEqual({ view: "routes" });
    expect(parseHash("#/moto").view).toBe("moto");
    for (const route of ROUTES) {
      const path = sharePath({ view: "route", id: route.id });
      expect(parseHash(`#/${path!.replace(/\/$/, "")}`)).toEqual({ view: "route", id: route.id });
    }
    for (const entry of ROADS) {
      const path = sharePath({ view: "road", id: entry.road.id });
      expect(parseHash(`#/${path!.replace(/\/$/, "")}`)).toEqual({
        view: "road",
        id: entry.road.id,
      });
    }
  });
});

describe("sharePageUrl", () => {
  const base = "https://tascasguide.github.io/";

  it("resolves against the address of the page the visitor is on", () => {
    expect(sharePageUrl({ view: "place", id: "o-copinhos-braganca" }, base)).toBe(
      "https://tascasguide.github.io/casa/o-copinhos-braganca/",
    );
    expect(sharePageUrl({ view: "routes" }, "http://localhost:5173/")).toBe(
      "http://localhost:5173/rotas/",
    );
    expect(sharePageUrl({ view: "routes" }, "https://example.org/guia/")).toBe(
      "https://example.org/guia/rotas/",
    );
  });

  it("carries a ride plan in the query, and drops it when there is none", () => {
    const plan = queryToPlan("de=41.14961,-8.61099,Porto&para=41.69379,-8.83194,Braga");
    const url = sharePageUrl({ view: "moto", plan }, base);
    expect(url).toContain("moto/?de=41.14961%2C-8.61099%2CPorto&para=");
    expect(sharePageUrl({ view: "moto", plan: queryToPlan("") }, base)).toBe(`${base}moto/`);
  });

  it("returns null where there is no page", () => {
    expect(sharePageUrl({ view: "saved" }, base)).toBe(null);
  });
});

describe("sharePageHtml", () => {
  const page = (over: Partial<SharePage> = {}): SharePage => ({
    title: `Casa dos Presuntos "Xico", Porto — Tascas do Norte`,
    description: "Tasca e petiscos em Porto. Rojões, salpicão de Cinfães.",
    target: "../../#/casa/casa-dos-presuntos-xico-porto",
    ...over,
  });

  it("escapes the data it is given", () => {
    const html = sharePageHtml(page());
    expect(html).toContain(
      "<title>Casa dos Presuntos &quot;Xico&quot;, Porto — Tascas do Norte</title>",
    );
    expect(html).not.toContain(`<title>Casa dos Presuntos "Xico"`);
    expect(html).toContain('href="../../#/casa/casa-dos-presuntos-xico-porto"');
  });

  it("redirects into the app with a relative target, before any content", () => {
    const html = sharePageHtml(page());
    expect(html).toContain('location.replace("../../#/casa/casa-dos-presuntos-xico-porto");');
    expect(html.indexOf("location.replace")).toBeLessThan(html.indexOf("<body>"));
    expect(html).toContain(">Continuar para o guia</a>");
  });

  it("passes the query string on for the ride planner", () => {
    const html = sharePageHtml(page({ target: "../../#/moto", carryQuery: true }));
    expect(html).toContain('location.replace("../../#/moto" + location.search);');
    const plain = sharePageHtml(page({ target: "../../#/moto" }));
    expect(plain).not.toContain("location.search");
  });

  it("keeps the preview tags before the redirect script", () => {
    const html = sharePageHtml(
      page({
        canonical: "https://tascasguide.github.io/casa/x/",
        image: "https://tascasguide.github.io/og.png",
      }),
    );
    expect(html.indexOf('property="og:title"')).toBeLessThan(html.indexOf("<script>"));
    expect(html.indexOf('rel="canonical"')).toBeLessThan(html.indexOf("<script>"));
  });

  it("emits the absolute-address tags only when an address is given", () => {
    const withUrl = sharePageHtml(
      page({
        canonical: "https://tascasguide.github.io/casa/x/",
        image: "https://tascasguide.github.io/og.png",
      }),
    );
    expect(withUrl).toContain('content="https://tascasguide.github.io/casa/x/"');
    expect(withUrl).toContain('property="og:image:width" content="1200"');
    expect(withUrl).toContain('name="twitter:card" content="summary_large_image"');
    expect(withUrl).toContain('rel="canonical"');

    const without = sharePageHtml(page());
    for (const key of ["og:url", "og:image", "twitter:image", 'rel="canonical"']) {
      expect(without).not.toContain(key);
    }
    expect(without).toContain('name="twitter:card" content="summary"');
    expect(without).toContain('property="og:title"');
  });

  it("gives every house, route and road a page whose tags carry its own texts", () => {
    const locs: Loc[] = [
      ...PLACES.map((p): Loc => ({ view: "place", id: p.id })),
      { view: "routes" },
      ...ROUTES.map((r): Loc => ({ view: "route", id: r.id })),
      { view: "moto", plan: queryToPlan("") },
      ...ROADS.map((e): Loc => ({ view: "road", id: e.road.id })),
    ];
    expect(locs.length).toBe(PLACES.length + ROUTES.length + ROADS.length + 2);
    for (const loc of locs) {
      const path = sharePath(loc);
      expect(path).not.toBe(null);
      expect(path!.endsWith("/index.html") || path!.endsWith("/")).toBe(true);
    }
    expect(porco).toBeDefined();
    const html = sharePageHtml(
      page({
        title: placeShareTexts(porco!).title,
        description: placeShareTexts(porco!).description,
      }),
    );
    expect(html).toContain("O’Porco - Wine &amp; Tapas");
  });
});

describe("shareTarget", () => {
  it("climbs one folder per path segment", () => {
    expect(shareTarget("rotas/", "#/rotas")).toBe("../#/rotas");
    expect(shareTarget("moto/", "#/moto")).toBe("../#/moto");
    expect(shareTarget("casa/abc/", "#/casa/abc")).toBe("../../#/casa/abc");
  });
});

describe("generated share pages", () => {
  const SUBFOLDER = "https://example.org/guia/";
  const pages = sharePageFiles(SUBFOLDER);

  it("emits a page for every house, route, road and the two list pages", () => {
    expect(pages.length).toBe(PLACES.length + ROUTES.length + ROADS.length + 2);
    expect(pages.some((page) => page.fileName === "rotas/index.html")).toBe(true);
    expect(pages.some((page) => page.fileName === "moto/index.html")).toBe(true);
  });

  it("sends every page back into the guide under a sub-folder, whatever its depth", () => {
    for (const page of pages) {
      const here = new URL(page.fileName, SUBFOLDER);
      const landing = new URL(page.target, here);
      expect(landing.origin + landing.pathname, page.fileName).toBe(SUBFOLDER);
      expect(landing.hash, page.fileName).toMatch(/^#\//);
      expect(page.html).toContain(JSON.stringify(page.target));
    }
  });
});
