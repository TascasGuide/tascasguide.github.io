import { PLACES, ROADS, ROUTES } from "./guide-data.ts";
import { expect, openApp, test } from "./support/app.ts";

// The small pages behind shared links (scripts/share-pages.ts). A messaging app reads their
// tags to draw the preview card; a person who taps the link is forwarded into the guide.
// This checks the text of each card, that every page exists, and where each one leads. Whether
// WhatsApp or X then draw the card can only be seen on the published site.

const HOUSE = PLACES.find((place) => place.id === "casa-dos-presuntos-xico-porto") ?? PLACES[0];
const ROUTE = ROUTES[0];
const ROAD = ROADS[0];
if (!HOUSE || !ROUTE || !ROAD) throw new Error("the guide data is empty");

/** The value of one meta tag, with HTML entities turned back into characters. */
function meta(html: string, key: string): string | null {
  const match = new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`).exec(html);
  if (!match?.[1]) return null;
  return match[1]
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

test.describe("what a preview card is drawn from", () => {
  test("a house page names the house, its town and what to eat there", async ({ request }) => {
    const response = await request.get(`/casa/${HOUSE.id}/`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("text/html");
    const html = await response.text();
    // Small enough that a crawler reading only the start of a page gets all of it.
    expect(html.length).toBeLessThan(4000);
    expect(meta(html, "og:title")).toBe(`${HOUSE.name}, ${HOUSE.city} — Tascas do Norte`);
    expect(meta(html, "twitter:title")).toBe(meta(html, "og:title"));
    const description = meta(html, "og:description") ?? "";
    expect(description).toContain(HOUSE.city);
    expect(description).toContain(HOUSE.dishes[0] ?? "");
    expect(description.length).toBeLessThanOrEqual(160);
    expect(meta(html, "og:site_name")).toBe("Tascas do Norte");
    expect(meta(html, "og:locale")).toBe("pt_PT");
    expect(meta(html, "twitter:card")).toMatch(/^summary/);
    // A name with quotes in it must not break out of the attribute.
    expect(html).not.toContain(`content="${HOUSE.name}`.replace(/&quot;/g, '"') + '"');
  });

  test("a house page has readable text for search engines, under the redirect", async ({
    request,
  }) => {
    const html = await (await request.get(`/casa/${HOUSE.id}/`)).text();
    const body = html.slice(html.indexOf("<body>"));
    expect(html.indexOf("location.replace")).toBeLessThan(html.indexOf("<body>"));
    expect(body).not.toContain("A abrir o guia");
    expect(body).toMatch(/<main>[\s\S]*<h1>[^<]+<\/h1>/);
    expect(body).toContain(HOUSE.note.replace(/&/g, "&amp;").replace(/"/g, "&quot;"));
    expect(body).toContain("<h2>O que pedir</h2>");
    expect(body).toMatch(/Preço: .+ por pessoa, sem vinho/);
    expect(body).toContain(`href="../../#/casa/${HOUSE.id}"`);
  });

  test("a route, a riding road, the route list and the ride planner have their own text", async ({
    request,
  }) => {
    const route = await (await request.get(`/rotas/${ROUTE.id}/`)).text();
    expect(meta(route, "og:title")).toContain(ROUTE.title);
    const road = await (await request.get(`/moto/${ROAD.id}/`)).text();
    expect(meta(road, "og:title")).toContain(ROAD.title);
    const routes = await (await request.get("/rotas/")).text();
    expect(meta(routes, "og:title")).toContain("Rotas");
    const moto = await (await request.get("/moto/")).text();
    expect(meta(moto, "og:title")).toMatch(/moto|almoço/i);
    for (const html of [route, road, routes, moto]) {
      expect((meta(html, "og:description") ?? "").length).toBeGreaterThan(20);
    }
  });

  test("the banner image is served at the size the cards expect", async ({ request }) => {
    const response = await request.get("/og.png");
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
    const bytes = await response.body();
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(630);
    expect(bytes.length).toBeLessThan(300_000);
  });

  test("every house, route and road has a page", async ({ request }) => {
    const paths = [
      ...PLACES.map((place) => `/casa/${place.id}/`),
      ...ROUTES.map((route) => `/rotas/${route.id}/`),
      ...ROADS.map((road) => `/moto/${road.id}/`),
    ];
    const missing: string[] = [];
    for (const path of paths) {
      const response = await request.head(path);
      if (!response.ok()) missing.push(`${path} ${response.status()}`);
    }
    expect(missing).toEqual([]);
  });

  test("the main page carries the card text before its scripts", async ({ request }) => {
    const html = await (await request.get("/")).text();
    const head = html.slice(0, 4000);
    expect(meta(head, "og:title")).toContain("Tascas do Norte");
    expect((meta(head, "og:description") ?? "").length).toBeGreaterThan(40);
    expect(meta(head, "twitter:card")).toBe("summary_large_image");
    // Messaging apps only fetch an image from a full address.
    expect(meta(head, "og:image")).toMatch(/^https:\/\/.+\/og\.png$/);
  });
});

test.describe("where a shared link leads", () => {
  test("a house link opens that house", async ({ page }) => {
    await page.goto(`/casa/${HOUSE.id}/`);
    await expect(page).toHaveURL(new RegExp(`/#/casa/${HOUSE.id}$`));
    await expect(page.locator(".detail h1")).toHaveText(HOUSE.name);
    // The forwarding page is not left in the history: back does not bounce forward again.
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("a route link opens that route", async ({ page }) => {
    await page.goto(`/rotas/${ROUTE.id}/`);
    await expect(page).toHaveURL(new RegExp(`/#/rotas/${ROUTE.id}$`));
    await expect(page.locator(".panel__scroll h1")).toContainText(ROUTE.title, {
      ignoreCase: true,
    });
  });

  test("a riding-road link opens that road", async ({ page }) => {
    await page.goto(`/moto/${ROAD.id}/`);
    await expect(page).toHaveURL(new RegExp(`/#/moto/${ROAD.id}$`));
    await expect(page.locator(".panel__scroll h1")).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(ROAD.ref));
  });

  test("the route list and the empty planner open too", async ({ page }) => {
    await page.goto("/rotas/");
    await expect(page).toHaveURL(/\/#\/rotas$/);
    await expect(page.locator(".panel__scroll h1")).toBeVisible();
    await page.goto("/moto/");
    await expect(page).toHaveURL(/\/#\/moto$/);
    await expect(page.getByRole("heading", { name: "Almoço a caminho" })).toBeVisible();
  });

  test("a ride-plan link carries the whole plan across", async ({ page }) => {
    await page.goto("/moto/?de=41.1496,-8.6109,Porto&para=41.3006,-7.7441,Vila%20Real&d=10&h=0930");
    await expect(page).toHaveURL(/\/#\/moto\?de=41\.1496/);
    const url = new URL(page.url());
    const plan = new URLSearchParams(url.hash.slice(url.hash.indexOf("?") + 1));
    expect(plan.get("de")).toBe("41.1496,-8.6109,Porto");
    expect(plan.get("para")).toBe("41.3006,-7.7441,Vila Real");
    expect(plan.get("d")).toBe("10");
    expect(plan.get("h")).toBe("0930");
    await expect(page.locator(".row").first()).toBeVisible();
    await expect(page.locator(".row__ride").first()).toContainText("chegada");
  });

  test("the share button of a house hands out a link that opens the same house", async ({
    page,
    browser,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: (text: string) => {
            (window as unknown as { copied: string }).copied = text;
            return Promise.resolve();
          },
        },
      });
    });
    await openApp(page, `#/casa/${HOUSE.id}`);
    await page.locator(".detail").getByRole("button", { name: "Partilhar esta casa" }).click();
    await expect(page.locator(".toast")).toContainText("Link copiado");
    const link = await page.evaluate(() => (window as unknown as { copied?: string }).copied);
    expect(link).toBe(`${new URL(page.url()).origin}/casa/${HOUSE.id}/`);

    const context = await browser.newContext();
    const other = await context.newPage();
    await other.goto(link ?? "");
    await expect(other.locator(".detail h1")).toHaveText(HOUSE.name);
    await context.close();
  });
});
