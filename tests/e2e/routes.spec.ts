import type { Page } from "@playwright/test";
import { ROUTES, places } from "./guide-data.ts";
import type { CuratedRoute } from "./guide-data.ts";
import { duration, kmText, legFigures } from "./moto-helpers.ts";
import {
  copiedTexts,
  downloadGpx,
  expectBlueMapLine,
  expectExternalLink,
  expectGpxEnvelope,
  expectGpxPoints,
  expectMapsLinks,
  expectNumberedPins,
  rowNames,
  rowsIn,
  seedStorage,
  sharedCalls,
  showList,
  stubSharing,
  toasts,
} from "./route-helpers.ts";
import { expect, openApp, test } from "./support/app.ts";

const MODE_LABEL = { car: "de carro", foot: "a pé" } as const;
const MODE_VERB = { car: "ao volante", foot: "a andar" } as const;

function daysLabel(route: CuratedRoute): string {
  if (route.mode === "foot") return "Uma tarde";
  return route.days.length === 1 ? "1 dia" : `${route.days.length} dias`;
}

/** What the page should say about a route, worked out here from the coordinates of its houses. */
function figures(route: CuratedRoute) {
  const perDay = route.days.map((day) => legFigures(places(day.stops), route.mode));
  return {
    perDay,
    stops: route.days.reduce((sum, day) => sum + day.stops.length, 0),
    km: perDay.reduce((sum, day) => sum + day.km, 0),
    minutes: perDay.reduce((sum, day) => sum + day.minutes, 0),
  };
}

const idsOf = (route: CuratedRoute): string[] => route.days.flatMap((day) => day.stops);

/** Opens the house in the nth row of the list, checks it, and comes back with the back button. */
async function openRowAndReturn(page: Page, index: number, name: string, hash: string) {
  await rowsIn(page).nth(index).locator(".row__main").click();
  await expect(page).toHaveURL(/#\/casa\//);
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  await page.locator(".detail").getByRole("button", { name: "Rota", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${hash}$`));
}

/* ======================================================================= the list */

test("Routes lists the six itineraries with days, mode, area, stops and distance", async ({
  page,
}) => {
  await openApp(page, "#/rotas");
  await expect(page).toHaveTitle("Rotas — Tascas do Norte");
  await expect(page.getByRole("heading", { level: 1, name: "Comer pelo caminho" })).toBeVisible();
  const cards = page.locator(".routes .route-card");
  await expect(cards).toHaveCount(6);
  expect(ROUTES).toHaveLength(6);
  for (const [index, route] of ROUTES.entries()) {
    const card = cards.nth(index);
    const sum = figures(route);
    await expect(card).toHaveAttribute("href", `#/rotas/${route.id}`);
    await expect(card.locator(".overline")).toHaveText(
      `${daysLabel(route)} · ${MODE_LABEL[route.mode]}`,
    );
    await expect(card.locator(".route-card__title")).toHaveText(route.title);
    await expect(card.locator(".route-card__area")).toHaveText(route.area);
    await expect(card.locator(".route-card__facts")).toHaveText(
      `${sum.stops} paragens · ≈ ${kmText(sum.km)}`,
    );
  }
});

test("each route card opens its route", async ({ page }) => {
  for (const route of ROUTES) {
    await openApp(page, "#/rotas");
    await page.getByRole("link", { name: new RegExp(route.title) }).click();
    await expect(page).toHaveURL(new RegExp(`#/rotas/${route.id}$`));
    await expect(
      page.getByRole("heading", { level: 1, name: route.title, exact: true }),
    ).toBeVisible();
  }
});

test("the 'A minha rota' card shows how many stops are in the route and leads to it", async ({
  page,
}) => {
  await openApp(page, "#/rotas");
  const mine = page.locator("a.mine");
  await expect(mine).toHaveAttribute("href", "#/rotas/minha");
  await expect(mine.locator(".mine__n")).toHaveText("0");
  await expect(mine).toContainText("Ainda vazia. Junta casas a partir da ficha de cada uma.");
  await mine.click();
  await expect(page).toHaveURL(/#\/rotas\/minha$/);
  await expect(page.getByRole("heading", { level: 1, name: "A minha rota" })).toBeVisible();
});

test("the 'A minha rota' card counts the stops of a route that already exists", async ({
  page,
}) => {
  const route = ROUTES[0];
  if (!route) throw new Error("No routes");
  await seedStorage(page, { route: idsOf(route).slice(0, 3) });
  await openApp(page, "#/rotas");
  await expect(page.locator("a.mine .mine__n")).toHaveText("3");
  await expect(page.locator("a.mine")).toContainText(
    "3 paragens. Reordena, encurta o caminho e abre no Google Maps.",
  );
});

/* ================================================================ each curated route */

for (const route of ROUTES) {
  const all = places(idsOf(route));

  test.describe(route.id, () => {
    test("shows its title, days, houses in order, legs and totals", async ({ page }) => {
      await openApp(page, `#/rotas/${route.id}`);
      const sum = figures(route);
      await expect(page).toHaveTitle(`${route.title} — Tascas do Norte`);
      await expect(
        page.getByRole("heading", { level: 1, name: route.title, exact: true }),
      ).toBeVisible();
      await expect(page.locator(".standfirst")).toHaveText(route.intro);
      await expect(page.locator(".page__head .overline")).toHaveText(
        `${daysLabel(route)} · ${MODE_LABEL[route.mode]}`,
      );

      const facts = page.locator(".facts > div");
      await expect(facts.filter({ hasText: "Paragens" }).locator("dd")).toHaveText(
        String(sum.stops),
      );
      await expect(facts.filter({ hasText: "Distância" }).locator("dd")).toHaveText(
        `≈ ${kmText(sum.km)}`,
      );
      await expect(
        facts.filter({ hasText: route.mode === "car" ? "Ao volante" : "A andar" }).locator("dd"),
      ).toHaveText(`≈ ${duration(sum.minutes)}`);

      const days = page.locator(".day");
      await expect(days).toHaveCount(route.days.length);
      let before = 0;
      for (const [d, day] of route.days.entries()) {
        const section = days.nth(d);
        const dayPlaces = places(day.stops);
        const head = section.locator(".day__head");
        await expect(head).toContainText(day.title);
        if (route.days.length > 1) await expect(head).toContainText(`Dia ${d + 1}`);
        else await expect(head).not.toContainText("Dia 1");
        await expect(rowNames(section)).toHaveText(dayPlaces.map((p) => p.name));
        // Stops are numbered straight through the days.
        await expect(section.locator(".row__n")).toHaveText(
          dayPlaces.map((_, i) => String(before + i + 1)),
        );
        before += dayPlaces.length;
        const dayFigures = sum.perDay[d];
        if (!dayFigures) throw new Error("Missing figures");
        const legs = section.locator(".leg");
        await expect(legs).toHaveCount(dayPlaces.length - 1);
        for (const [i, leg] of dayFigures.legs.entries()) {
          await expect(legs.nth(i)).toHaveText(
            `≈ ${kmText(leg.km)} · ${duration(leg.minutes)} ${MODE_LABEL[route.mode]}`,
          );
          await expect(legs.nth(i)).toHaveAttribute(
            "aria-label",
            `Trajeto até à paragem seguinte: ${kmText(leg.km)}`,
          );
        }
        await expect(section.locator(".day__total")).toHaveText(
          `≈ ${kmText(dayFigures.km)} entre paragens · ${duration(dayFigures.minutes)} ${MODE_VERB[route.mode]}`,
        );
      }

      await expect(page.getByRole("heading", { name: "Antes de arrancar" })).toBeVisible();
      await expect(page.locator(".tip")).toContainText(route.tip);
      await expect(page.locator(".tip .smallprint")).toContainText(
        "Distâncias e tempos são estimativas a partir da linha reta",
      );
    });

    test("the first and last house rows open their pages and back returns here", async ({
      page,
    }) => {
      await openApp(page, `#/rotas/${route.id}`);
      const first = all[0];
      const last = all.at(-1);
      if (!first || !last) throw new Error("Empty route");
      await openRowAndReturn(page, 0, first.name, `#/rotas/${route.id}`);
      await expect(rowNames(page)).toHaveText(all.map((p) => p.name));
      await openRowAndReturn(page, all.length - 1, last.name, `#/rotas/${route.id}`);
      await expect(rowNames(page)).toHaveText(all.map((p) => p.name));
    });

    test("each day has a Google Maps link that visits its houses in order", async ({ page }) => {
      await openApp(page, `#/rotas/${route.id}`);
      for (const [d, day] of route.days.entries()) {
        const label =
          route.days.length > 1 ? `Abrir o dia ${d + 1} no Google Maps` : "Abrir no Google Maps";
        await expectMapsLinks(page.locator(".day").nth(d), places(day.stops), route.mode, label);
      }
      await expect(page.getByRole("link", { name: /Google Maps/ })).toHaveCount(route.days.length);
    });

    test("the map has one numbered pin per stop and a line between them", async ({ page }) => {
      await openApp(page, `#/rotas/${route.id}`);
      await expectNumberedPins(page, all);
      await expectBlueMapLine(page);
      await showList(page);
    });

    test("the GPX button exists for car routes only, and the file lists every stop", async ({
      page,
    }) => {
      await openApp(page, `#/rotas/${route.id}`);
      const button = page.getByRole("button", { name: "GPX para o GPS" });
      if (route.mode === "foot") {
        await expect(button).toHaveCount(0);
        return;
      }
      const gpx = await downloadGpx(page, () => button.click());
      const slug = route.title
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      expectGpxEnvelope(gpx, route.title, `${slug}.gpx`);
      expectGpxPoints(gpx.waypoints, all);
      expectGpxPoints(gpx.routePoints, all);
      expect(gpx.routeNames).toEqual([route.title]);
      expect(gpx.trackPoints).toEqual([]);
    });

    test("'Partilhar' shares or copies the route's own link", async ({ page }) => {
      await stubSharing(page, "share");
      await openApp(page, `#/rotas/${route.id}`);
      await page.getByRole("button", { name: "Partilhar", exact: true }).click();
      await expect.poll(async () => (await sharedCalls(page)).length).toBe(1);
      expect((await sharedCalls(page))[0]).toEqual({
        title: route.title,
        url: `http://localhost:8080/rotas/${route.id}/`,
      });
    });

    test("'Usar como base da minha rota' copies the stops, in order, into the builder", async ({
      page,
    }) => {
      // The builder starts with a different house: the copy replaces it.
      const other = places(idsOf(ROUTES.find((r) => r.id !== route.id) ?? route).slice(0, 2));
      await seedStorage(page, { route: other.map((p) => p.id) });
      await openApp(page, `#/rotas/${route.id}`);
      await page.getByRole("button", { name: "Usar como base da minha rota" }).click();
      await expect(page).toHaveURL(/#\/rotas\/minha$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "A minha rota", exact: true }),
      ).toBeVisible();
      await expect(rowNames(page)).toHaveText(all.map((p) => p.name));
      await expect(toasts(page)).toContainText("Copiada para a tua rota.");
      // A walking route comes over as a walk, a car route as a drive.
      await expect(
        page.getByRole("button", { name: route.mode === "car" ? "De carro" : "A pé", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      // And the curated route itself is untouched.
      await page.goBack();
      await expect(rowNames(page)).toHaveText(all.map((p) => p.name));
    });
  });
}

/* ================================================================== actions and links */

test("without a share sheet 'Partilhar' copies the link, and says when it cannot", async ({
  page,
}) => {
  const route = ROUTES[1];
  if (!route) throw new Error("No second route");
  await stubSharing(page, "clipboard");
  await openApp(page, `#/rotas/${route.id}`);
  await page.getByRole("button", { name: "Partilhar", exact: true }).click();
  await expect(toasts(page)).toContainText("Link copiado.");
  expect(await copiedTexts(page)).toEqual([`http://localhost:8080/rotas/${route.id}/`]);
});

test("when copying is refused 'Partilhar' says it could not", async ({ page }) => {
  const route = ROUTES[1];
  if (!route) throw new Error("No second route");
  await stubSharing(page, "clipboard-denied");
  await openApp(page, `#/rotas/${route.id}`);
  await page.getByRole("button", { name: "Partilhar", exact: true }).click();
  await expect(toasts(page)).toContainText("Não foi possível copiar o link.");
});

test("every Google Maps link of a route is external and opens in a new tab safely", async ({
  page,
}) => {
  const route = ROUTES[0];
  if (!route) throw new Error("No routes");
  await openApp(page, `#/rotas/${route.id}`);
  const links = page.getByRole("link", { name: /Google Maps/ });
  await expect(links).toHaveCount(route.days.length);
  for (let i = 0; i < route.days.length; i += 1) await expectExternalLink(links.nth(i));
});

test("the back link returns to the list of routes", async ({ page }) => {
  const route = ROUTES[2];
  if (!route) throw new Error("No third route");
  await openApp(page, `#/rotas/${route.id}`);
  const back = page.locator("a.back");
  await expect(back).toHaveText("Todas as rotas");
  await expect(back).toHaveAttribute("href", "#/rotas");
  await back.click();
  await expect(page).toHaveURL(/#\/rotas$/);
  await expect(page.locator(".routes .route-card")).toHaveCount(ROUTES.length);
});

test("an unknown route has a not-found page and a way back to the list", async ({ page }) => {
  await openApp(page, "#/rotas/nao-existe");
  await expect(page).toHaveTitle("Rota — Tascas do Norte");
  await expect(page.getByText("Rota não encontrada.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Ver todas as rotas" }).click();
  await expect(page).toHaveURL(/#\/rotas$/);
  await expect(page.locator(".routes .route-card")).toHaveCount(ROUTES.length);
});
