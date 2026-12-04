import type { Page } from "@playwright/test";
import { PLACES, place, places } from "./guide-data.ts";
import { duration, kmText, legFigures } from "./moto-helpers.ts";
import {
  copiedTexts,
  downloadGpx,
  expectDirectionsUrl,
  expectExternalLink,
  expectGpxEnvelope,
  expectGpxPoints,
  expectMapsLinks,
  expectNumberedPins,
  rowNames,
  seedStorage,
  sharedCalls,
  showList,
  storedLists,
  stubSharing,
  toasts,
  withFreshPage,
} from "./route-helpers.ts";
import { expect, openApp, test } from "./support/app.ts";

const PORTO = "conga-casa-das-bifanas-porto";
const VILA_REAL = "chaxoila-casa-de-pasto-vila-real";
const CHAVES = "taberna-tipica-benito-chaves";
const BRAGA = "tasquinha-do-fujacal-braga";
const MINE = "#/rotas/minha";
const ALL_IDS = PLACES.map((entry) => entry.id);

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The builder holds exactly these houses, in this order. */
async function expectStops(page: Page, ids: readonly string[]): Promise<void> {
  await expect(rowNames(page)).toHaveText(places(ids).map((stop) => stop.name));
}

/** The line under the title and every leg between two stops say what the coordinates say. */
async function expectFigures(
  page: Page,
  ids: readonly string[],
  mode: "car" | "foot" = "car",
): Promise<void> {
  const stops = places(ids);
  const sums = legFigures(stops, mode);
  const noun = stops.length === 1 ? "1 paragem" : `${stops.length} paragens`;
  const verb = mode === "car" ? "ao volante" : "a andar";
  await expect(page.locator(".standfirst")).toHaveText(
    stops.length > 1 ? `${noun} · ≈ ${kmText(sums.km)} · ${duration(sums.minutes)} ${verb}` : noun,
  );
  const legs = page.locator(".leg");
  await expect(legs).toHaveCount(Math.max(0, stops.length - 1));
  for (const [index, leg] of sums.legs.entries()) {
    await expect(legs.nth(index)).toHaveText(
      `≈ ${kmText(leg.km)} · ${duration(leg.minutes)} ${mode === "car" ? "de carro" : "a pé"}`,
    );
  }
}

const down = (page: Page, id: string) =>
  page.getByRole("button", { name: `Descer ${place(id).name}`, exact: true });
const up = (page: Page, id: string) =>
  page.getByRole("button", { name: `Subir ${place(id).name}`, exact: true });
const remove = (page: Page, id: string) =>
  page.getByRole("button", { name: `Tirar ${place(id).name} da rota`, exact: true });

/* ===================================================================== empty state */

test("the empty builder explains the flow, and its links work", async ({ page }) => {
  await openApp(page, MINE);
  await expect(page).toHaveTitle("A minha rota — Tascas do Norte");
  await expect(
    page.getByRole("heading", { level: 1, name: "A minha rota", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".page__head .overline")).toHaveText("Feita por ti");
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Abre a ficha de uma casa e carrega em «Pôr na rota»."),
  ).toBeVisible();
  // Nothing to act on yet.
  for (const name of ["Esvaziar", "Partilhar rota", "GPX para o GPS", "Encurtar caminho"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: /Google Maps/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Partir dos/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Escolher casas" }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(
    page.getByRole("searchbox", { name: "Procurar casa, terra ou prato" }),
  ).toBeVisible();
});

test("the back link goes to the list of routes", async ({ page }) => {
  await openApp(page, MINE);
  await page.getByRole("link", { name: "Todas as rotas", exact: true }).click();
  await expect(page).toHaveURL(/#\/rotas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Comer pelo caminho" })).toBeVisible();
});

test("an empty route can start from the saved houses, shortest way first", async ({ page }) => {
  const saved = [PORTO, CHAVES, VILA_REAL];
  await seedStorage(page, { saved });
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Partir dos 3 guardados" }).click();
  const names = await rowNames(page).allTextContents();
  const ids = names.map((name) => PLACES.find((entry) => entry.name === name)?.id ?? name);
  // The first saved house stays first; the others are reordered to shorten the way.
  expect(ids[0]).toBe(PORTO);
  expect([...ids].sort()).toEqual([...saved].sort());
  expect(legFigures(places(ids), "car").km).toBeLessThan(legFigures(places(saved), "car").km);
  await expect(toasts(page)).toContainText("Ordem reorganizada para encurtar o caminho.");
  expect((await storedLists(page)).route).toEqual(ids);
});

/* ================================================================== adding houses */

test("houses are added from the house page reached through Explore, one tap each", async ({
  page,
}) => {
  const first = place(PORTO);
  await openApp(page, "#/");
  await page.getByRole("searchbox", { name: "Procurar casa, terra ou prato" }).fill(first.name);
  await page
    .locator(".results")
    .getByRole("link", { name: new RegExp(escape(first.name)) })
    .first()
    .click();
  const toggle = page.getByRole("button", { name: "Pôr na rota", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.getByRole("button", { name: "Na minha rota", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(toasts(page)).toContainText("Adicionada à tua rota (1).");
  await toasts(page).getByRole("button", { name: "Ver rota" }).click();
  await expect(page).toHaveURL(/#\/rotas\/minha$/);
  await expectStops(page, [PORTO]);
  // One house is not a route yet.
  await expect(page.getByText("Junta pelo menos mais uma casa para ter um trajeto.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Google Maps/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "GPX para o GPS" })).toHaveCount(0);
  await expectFigures(page, [PORTO]);
});

test("adding the same house again takes it out: a house is never in the route twice", async ({
  page,
}) => {
  await openApp(page, `#/casa/${PORTO}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await expect(toasts(page)).toContainText("Adicionada à tua rota (1).");
  await openApp(page, `#/casa/${VILA_REAL}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await expect(toasts(page)).toContainText("Adicionada à tua rota (2).");
  await openApp(page, MINE);
  await expectStops(page, [PORTO, VILA_REAL]);

  await openApp(page, `#/casa/${PORTO}`);
  await page.getByRole("button", { name: "Na minha rota", exact: true }).click();
  await expect(toasts(page)).toContainText("Retirada da tua rota.");
  await expect(page.getByRole("button", { name: "Pôr na rota", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await openApp(page, MINE);
  await expectStops(page, [VILA_REAL]);
});

test("a house of the route opens its page and the way back returns to the route", async ({
  page,
}) => {
  await seedStorage(page, { route: [PORTO, VILA_REAL] });
  await openApp(page, MINE);
  await page.locator(".list--route > .row").nth(1).locator(".row__main").click();
  await expect(page.getByRole("heading", { level: 1, name: place(VILA_REAL).name })).toBeVisible();
  await page.locator(".detail").getByRole("button", { name: "A minha rota", exact: true }).click();
  await expect(page).toHaveURL(/#\/rotas\/minha$/);
  await expectStops(page, [PORTO, VILA_REAL]);
});

test("a house of the route can be saved from its row", async ({ page }) => {
  await seedStorage(page, { route: [PORTO, VILA_REAL] });
  await openApp(page, MINE);
  await page.getByRole("button", { name: `Guardar ${place(PORTO).name}` }).click();
  await expect(toasts(page)).toContainText("Guardada em Quero ir.");
  expect((await storedLists(page)).saved).toEqual([PORTO]);
  // Saving a house does not touch the route.
  await expectStops(page, [PORTO, VILA_REAL]);
});

/* ============================================================= order, removal, modes */

test("the buttons move a house up or down and the legs and totals follow", async ({ page }) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  await expectStops(page, ids);
  await expectFigures(page, ids);
  // The ends cannot go further.
  await expect(up(page, PORTO)).toBeDisabled();
  await expect(down(page, CHAVES)).toBeDisabled();
  await expect(down(page, PORTO)).toBeEnabled();
  await expect(up(page, CHAVES)).toBeEnabled();

  await down(page, PORTO).click();
  const second = [VILA_REAL, PORTO, CHAVES];
  await expectStops(page, second);
  await expectFigures(page, second);
  await expect(up(page, VILA_REAL)).toBeDisabled();

  await up(page, CHAVES).click();
  const third = [VILA_REAL, CHAVES, PORTO];
  await expectStops(page, third);
  await expectFigures(page, third);
  await expect(down(page, PORTO)).toBeDisabled();
  expect((await storedLists(page)).route).toEqual(third);

  // The numbers beside the houses and the pins on the map follow the new order.
  await expect(page.locator(".list--route .row__n")).toHaveText(["1", "2", "3"]);
  await expectNumberedPins(page, places(third));
  await showList(page);
});

test("the move buttons work from the keyboard, with Enter and Space", async ({ page }) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  const button = down(page, PORTO);
  await button.focus();
  await button.press("Enter");
  await expectStops(page, [VILA_REAL, PORTO, CHAVES]);
  await up(page, PORTO).focus();
  await up(page, PORTO).press("Space");
  await expectStops(page, ids);
  // Every control of a row can be reached by Tab, in reading order.
  await page.locator(".list--route .row").first().locator(".row__main").focus();
  const order: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ??
          document.activeElement?.textContent ??
          "",
      ),
    );
  }
  expect(order.slice(0, 3)).toEqual([
    `Guardar ${place(PORTO).name}`,
    `Descer ${place(PORTO).name}`,
    `Tirar ${place(PORTO).name} da rota`,
  ]);
});

test("after moving a house with the keyboard, the focus stays on its button", async ({ page }) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  const button = down(page, PORTO);
  await button.focus();
  await button.press("Enter");
  await expectStops(page, [VILA_REAL, PORTO, CHAVES]);
  // A keyboard user presses the same button again to keep moving the house.
  await expect(down(page, PORTO)).toBeFocused();
  await page.keyboard.press("Enter");
  await expectStops(page, [VILA_REAL, CHAVES, PORTO]);
});

test("the X button removes a house, down to the empty state", async ({ page }) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  await remove(page, VILA_REAL).click();
  await expectStops(page, [PORTO, CHAVES]);
  await expectFigures(page, [PORTO, CHAVES]);
  expect((await storedLists(page)).route).toEqual([PORTO, CHAVES]);
  await remove(page, PORTO).click();
  await expectStops(page, [CHAVES]);
  await expect(page.getByText("Junta pelo menos mais uma casa para ter um trajeto.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Google Maps/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "GPX para o GPS" })).toHaveCount(0);
  await expectFigures(page, [CHAVES]);
  await remove(page, CHAVES).click();
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Esvaziar" })).toHaveCount(0);
  expect((await storedLists(page)).route).toEqual([]);
});

test("the travel mode changes the times, the legs and the Google Maps links", async ({ page }) => {
  const ids = [PORTO, BRAGA, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  const car = page.getByRole("button", { name: "De carro", exact: true });
  const foot = page.getByRole("button", { name: "A pé", exact: true });
  await expect(car).toHaveAttribute("aria-pressed", "true");
  await expect(foot).toHaveAttribute("aria-pressed", "false");
  await expectFigures(page, ids, "car");
  await expectMapsLinks(page.locator("body"), places(ids), "car", /Abrir o trajeto no Google Maps/);

  await foot.click();
  await expect(foot).toHaveAttribute("aria-pressed", "true");
  await expect(car).toHaveAttribute("aria-pressed", "false");
  await expectFigures(page, ids, "foot");
  await expectMapsLinks(
    page.locator("body"),
    places(ids),
    "foot",
    /Abrir o trajeto no Google Maps/,
  );

  await car.click();
  await expectFigures(page, ids, "car");
  // The mode is a choice for this visit: it is not kept on the device.
  await foot.click();
  await page.reload();
  await expect(car).toHaveAttribute("aria-pressed", "true");
  await expectStops(page, ids);
});

test("'Encurtar caminho' needs three stops, reorders after the first, and can be undone", async ({
  page,
}) => {
  await seedStorage(page, { route: [PORTO, CHAVES] });
  await openApp(page, MINE);
  const button = page.getByRole("button", { name: "Encurtar caminho" });
  await expect(button).toBeDisabled();
  await openApp(page, `#/casa/${VILA_REAL}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, MINE);
  const before = [PORTO, CHAVES, VILA_REAL];
  await expectStops(page, before);
  await expect(button).toBeEnabled();

  await button.focus();
  await button.press("Enter");
  const names = await rowNames(page).allTextContents();
  const ids = names.map((name) => PLACES.find((entry) => entry.name === name)?.id ?? name);
  expect(ids[0]).toBe(PORTO);
  expect([...ids].sort()).toEqual([...before].sort());
  expect(legFigures(places(ids), "car").km).toBeLessThan(legFigures(places(before), "car").km);
  await expect(toasts(page)).toContainText("Ordem reorganizada para encurtar o caminho.");

  await toasts(page).getByRole("button", { name: "Anular" }).click();
  await expectStops(page, before);
  expect((await storedLists(page)).route).toEqual(before);

  // Already the shortest: it says so and offers nothing to undo.
  await button.click();
  await button.click();
  await expect(toasts(page)).toContainText("A ordem já era a mais curta que encontrámos.");
  await expect(toasts(page).getByRole("button", { name: "Anular" })).toHaveCount(0);
});

/* ================================================================ Maps link and GPX */

test("the Google Maps link visits the stops in order", async ({ page }) => {
  const ids = [PORTO, BRAGA, CHAVES, VILA_REAL];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  const link = page.getByRole("link", { name: "Abrir o trajeto no Google Maps" });
  await expect(link).toHaveCount(1);
  await expectExternalLink(link);
  expectDirectionsUrl((await link.getAttribute("href")) ?? "", places(ids), "car");
  // Reordering changes the link at once.
  await down(page, PORTO).click();
  expectDirectionsUrl(
    (await link.getAttribute("href")) ?? "",
    places([BRAGA, PORTO, CHAVES, VILA_REAL]),
    "car",
  );
});

test("the GPX file lists every stop as a point and as a route, in order", async ({ page }) => {
  const ids = [PORTO, CHAVES, VILA_REAL];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  const gpx = await downloadGpx(page, () =>
    page.getByRole("button", { name: "GPX para o GPS" }).click(),
  );
  expectGpxEnvelope(gpx, "A minha rota de tascas", "a-minha-rota-de-tascas.gpx");
  expectGpxPoints(gpx.waypoints, places(ids));
  expectGpxPoints(gpx.routePoints, places(ids));
  expect(gpx.routeNames).toEqual(["A minha rota de tascas"]);
  expect(gpx.trackPoints).toEqual([]);

  // After a change, the next file has the new order.
  await down(page, PORTO).click();
  const changed = await downloadGpx(page, () =>
    page.getByRole("button", { name: "GPX para o GPS" }).click(),
  );
  expectGpxPoints(changed.routePoints, places([CHAVES, PORTO, VILA_REAL]));
});

/* ======================================================================== sharing */

test("'Partilhar rota' gives the share sheet a link that holds the stops in order", async ({
  page,
}) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await stubSharing(page, "share");
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Partilhar rota" }).click();
  await expect.poll(async () => (await sharedCalls(page)).length).toBe(1);
  expect((await sharedCalls(page))[0]).toEqual({
    title: "A minha rota de tascas",
    url: `http://localhost:8080/#/rotas/minha?s=${ids.join(",")}`,
  });
});

test("without a share sheet the link is copied, and the page says when it cannot be", async ({
  page,
}) => {
  const ids = [PORTO, VILA_REAL];
  await seedStorage(page, { route: ids });
  await stubSharing(page, "clipboard");
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Partilhar rota" }).click();
  await expect(toasts(page)).toContainText("Link copiado.");
  expect(await copiedTexts(page)).toEqual([
    `http://localhost:8080/#/rotas/minha?s=${ids.join(",")}`,
  ]);
});

test("when copying is refused 'Partilhar rota' says so", async ({ page }) => {
  await seedStorage(page, { route: [PORTO, VILA_REAL] });
  await stubSharing(page, "clipboard-denied");
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Partilhar rota" }).click();
  await expect(toasts(page)).toContainText("Não foi possível copiar o link.");
});

test("a shared link opened in a fresh browser shows the same stops, read-only", async ({
  page,
  browser,
}, testInfo) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await stubSharing(page, "clipboard");
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Partilhar rota" }).click();
  const [url] = await copiedTexts(page);
  expect(url).toBe(`http://localhost:8080/#/rotas/minha?s=${ids.join(",")}`);

  await withFreshPage(browser, testInfo, url ?? "", async (fresh) => {
    await expect(fresh).toHaveTitle("A minha rota — Tascas do Norte");
    await expect(fresh.getByRole("heading", { level: 1, name: "Uma rota para ti" })).toBeVisible();
    await expect(fresh.locator(".page__head .overline")).toHaveText("Rota recebida por link");
    await expect(fresh.locator(".banner")).toContainText(
      "Esta rota veio num link e ainda não está guardada neste dispositivo.",
    );
    await expectStops(fresh, ids);
    await expectFigures(fresh, ids);
    await expectMapsLinks(
      fresh.locator("body"),
      places(ids),
      "car",
      /Abrir o trajeto no Google Maps/,
    );
    await expectNumberedPins(fresh, places(ids));
    await showList(fresh);
    // A received route is for looking at: no editing, sharing or clearing until it is saved.
    for (const name of ["Esvaziar", "Partilhar rota", "Encurtar caminho"]) {
      await expect(fresh.getByRole("button", { name })).toHaveCount(0);
    }
    await expect(fresh.getByRole("button", { name: /^(Subir|Descer|Tirar) / })).toHaveCount(0);
    expect((await storedLists(fresh)).route).toEqual([]);
  });
});

test("'Guardar como a minha rota' keeps a received route on this device", async ({
  page,
  browser,
}, testInfo) => {
  const ids = [VILA_REAL, PORTO, CHAVES];
  await withFreshPage(
    browser,
    testInfo,
    `http://localhost:8080/#/rotas/minha?s=${ids.join(",")}`,
    async (fresh) => {
      await fresh.getByRole("button", { name: "Guardar como a minha rota" }).click();
      await expect(fresh).toHaveURL(/#\/rotas\/minha$/);
      await expect(toasts(fresh)).toContainText("Guardada como a tua rota.");
      await expect(
        fresh.getByRole("heading", { level: 1, name: "A minha rota", exact: true }),
      ).toBeVisible();
      await expect(fresh.locator(".banner")).toHaveCount(0);
      await expectStops(fresh, ids);
      // Now it is hers: it can be edited, and it is still there after a reload.
      await down(fresh, VILA_REAL).click();
      await fresh.reload();
      await expect(fresh.locator(".app .panel__scroll")).toBeVisible();
      await expectStops(fresh, [PORTO, VILA_REAL, CHAVES]);
      expect((await storedLists(fresh)).route).toEqual([PORTO, VILA_REAL, CHAVES]);
    },
  );
  await openApp(page, MINE);
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
});

test("a received route replaces the one on the device when it is saved", async ({ page }) => {
  await seedStorage(page, { route: [PORTO, BRAGA] });
  await openApp(page, `${MINE}?s=${VILA_REAL},${CHAVES}`);
  await expect(page.locator(".banner")).toBeVisible();
  await expectStops(page, [VILA_REAL, CHAVES]);
  // Looking at it has not touched the route on the device.
  expect((await storedLists(page)).route).toEqual([PORTO, BRAGA]);
  await page.getByRole("button", { name: "Guardar como a minha rota" }).click();
  await expectStops(page, [VILA_REAL, CHAVES]);
  expect((await storedLists(page)).route).toEqual([VILA_REAL, CHAVES]);
});

test("a link to the very route already on the device opens it for editing, not as a received one", async ({
  page,
}) => {
  const ids = [PORTO, VILA_REAL];
  await seedStorage(page, { route: ids });
  await openApp(page, `${MINE}?s=${ids.join(",")}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "A minha rota", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".banner")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Esvaziar" })).toBeVisible();
});

test("a received link with houses the guide does not know shows only the known ones", async ({
  page,
}) => {
  await openApp(page, `${MINE}?s=${PORTO},casa-que-nao-existe,${VILA_REAL}`);
  await expect(page.locator(".banner")).toBeVisible();
  await expectStops(page, [PORTO, VILA_REAL]);
  await page.getByRole("button", { name: "Guardar como a minha rota" }).click();
  await expectStops(page, [PORTO, VILA_REAL]);
  expect((await storedLists(page)).route).toEqual([PORTO, VILA_REAL]);
});

test("a received link that lists a house twice shows it once", async ({ page }) => {
  await openApp(page, `${MINE}?s=${PORTO},${VILA_REAL},${PORTO}`);
  await expectStops(page, [PORTO, VILA_REAL]);
});

test("saving a received link whose houses are all unknown must not wipe the route on the device", async ({
  page,
}) => {
  await seedStorage(page, { route: [PORTO, VILA_REAL] });
  await openApp(page, `${MINE}?s=casa-um,casa-dois`);
  // There is nothing to save, so the page says so and does not offer the button at all.
  await expect(page.getByText("Nenhuma destas casas está no guia.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar como a minha rota" })).toHaveCount(0);
  expect((await storedLists(page)).route).toEqual([PORTO, VILA_REAL]);
});

test("saving a received route over an existing one offers an undo that restores it", async ({
  page,
}) => {
  await seedStorage(page, { route: [PORTO, BRAGA, CHAVES] });
  await openApp(page, `${MINE}?s=${VILA_REAL}`);
  await page.getByRole("button", { name: "Guardar como a minha rota" }).click();
  expect((await storedLists(page)).route).toEqual([VILA_REAL]);
  await toasts(page).getByRole("button", { name: "Anular" }).click();
  await expectStops(page, [PORTO, BRAGA, CHAVES]);
  expect((await storedLists(page)).route).toEqual([PORTO, BRAGA, CHAVES]);
});

/* ================================================================= clear and undo */

test("'Esvaziar' empties the route and the toast brings it back in the same order", async ({
  page,
}) => {
  const ids = [PORTO, VILA_REAL, CHAVES];
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  await page.getByRole("button", { name: "Esvaziar", exact: true }).click();
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
  await expect(toasts(page)).toContainText("Rota esvaziada.");
  expect((await storedLists(page)).route).toEqual([]);
  await toasts(page).getByRole("button", { name: "Anular" }).click();
  await expectStops(page, ids);
  await expectFigures(page, ids);
  await page.reload();
  await expectStops(page, ids);

  await page.getByRole("button", { name: "Esvaziar", exact: true }).click();
  await page.reload();
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
});

/* ============================================================= persistence, limits */

test("the route survives a reload with its order, and lives in local storage", async ({ page }) => {
  await openApp(page, `#/casa/${PORTO}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, `#/casa/${CHAVES}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, `#/casa/${BRAGA}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, MINE);
  await up(page, BRAGA).click();
  await page.reload();
  await expectStops(page, [PORTO, BRAGA, CHAVES]);
  expect((await storedLists(page)).route).toEqual([PORTO, BRAGA, CHAVES]);
});

test("stored stops that are duplicated or no longer in the guide are dropped on load", async ({
  page,
}) => {
  await seedStorage(page, { route: [PORTO, PORTO, "casa-que-nao-existe", BRAGA, BRAGA] });
  await openApp(page, MINE);
  await expectStops(page, [PORTO, BRAGA]);
});

test("a corrupted store does not break the builder", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("tascas-do-norte:v1", "{not json");
  });
  await openApp(page, MINE);
  await expect(page.getByText("Ainda não tens paragens.", { exact: true })).toBeVisible();
  await openApp(page, `#/casa/${PORTO}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, MINE);
  await expectStops(page, [PORTO]);
});

test("a thirty-stop route splits into three Google Maps links that join end to end", async ({
  page,
}) => {
  const ids = ALL_IDS.slice(0, 30);
  await seedStorage(page, { route: ids });
  await openApp(page, MINE);
  await expect(rowNames(page)).toHaveCount(30);
  await expectFigures(page, ids);
  const links = page.getByRole("link", { name: /Abrir o trajeto no Google Maps/ });
  // Eleven points to a link, each starting where the last one ended: 0–10, 10–20, 20–29.
  await expect(links).toHaveCount(3);
  const stops = places(ids);
  const chunks = [stops.slice(0, 11), stops.slice(10, 21), stops.slice(20, 30)];
  for (const [index, chunk] of chunks.entries()) {
    await expect(links.nth(index)).toContainText(`(parte ${index + 1} de 3)`);
    await expectExternalLink(links.nth(index));
    expectDirectionsUrl((await links.nth(index).getAttribute("href")) ?? "", chunk, "car");
  }
});

test("the whole guide can be one route: every link, file and share still works", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(60_000);
  await seedStorage(page, { route: ALL_IDS });
  await stubSharing(page, "clipboard");
  await openApp(page, MINE);
  await expect(rowNames(page)).toHaveCount(ALL_IDS.length);
  const parts = Math.ceil((ALL_IDS.length - 1) / 10);
  const links = page.getByRole("link", { name: /Abrir o trajeto no Google Maps/ });
  await expect(links).toHaveCount(parts);
  await expect(links.last()).toContainText(`(parte ${parts} de ${parts})`);

  const gpx = await downloadGpx(page, () =>
    page.getByRole("button", { name: "GPX para o GPS" }).click(),
  );
  expect(gpx.wellFormed).toBe(true);
  expect(gpx.waypoints).toHaveLength(ALL_IDS.length);
  expect(gpx.routePoints).toHaveLength(ALL_IDS.length);

  await page.getByRole("button", { name: "Partilhar rota" }).click();
  const [url] = await copiedTexts(page);
  expect(url?.length ?? 0).toBeGreaterThan(5000);
  await withFreshPage(browser, testInfo, url ?? "", async (fresh) => {
    await expect(rowNames(fresh)).toHaveCount(ALL_IDS.length);
    await expect(rowNames(fresh).first()).toHaveText(place(ALL_IDS[0] ?? "").name);
    await expect(rowNames(fresh).last()).toHaveText(place(ALL_IDS.at(-1) ?? "").name);
  });
});

test("the number on the route card of the Routes screen follows what is added and removed", async ({
  page,
}) => {
  await openApp(page, `#/casa/${PORTO}`);
  await page.getByRole("button", { name: "Pôr na rota", exact: true }).click();
  await openApp(page, "#/rotas");
  await expect(page.locator("a.mine .mine__n")).toHaveText("1");
  await expect(page.locator("a.mine")).toContainText("1 paragem.");
  await page.locator("a.mine").click();
  await remove(page, PORTO).click();
  await page.getByRole("link", { name: "Todas as rotas", exact: true }).click();
  await expect(page.locator("a.mine .mine__n")).toHaveText("0");
});
