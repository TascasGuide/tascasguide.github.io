import type { Page } from "@playwright/test";
import { roadPath } from "../../src/domain/moto.ts";
import type { Road } from "./guide-data.ts";
import { ROADS, gpxName, lineKm, place } from "./guide-data.ts";
import { expectRowsMatch, expectedStops, hashParams, readRows } from "./moto-helpers.ts";
import type { RowFacts } from "./moto-helpers.ts";
import {
  copiedTexts,
  downloadGpx,
  expectExternalLink,
  expectGpxEnvelope,
  expectGpxPoints,
  sharedCalls,
  showList,
  showMap,
  stubSharing,
  toasts,
} from "./route-helpers.ts";
import { expect, openApp, test } from "./support/app.ts";

const REACH_KM = 5;

function roadTitle(road: Road): string {
  return `${road.ref} ${road.title}`;
}

function expectedRoad(road: Road) {
  const line = roadPath(road);
  return expectedStops(line, REACH_KM, lineKm(line), 0, null);
}

/** Google's link for a road is built from the road's own waypoints, thinned to nine in between. */
function expectedMapsPoints(road: Road): { origin: string; destination: string; via: string[] } {
  const at = (p: { lat: number; lon: number }): string => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const first = road.waypoints[0];
  const last = road.waypoints.at(-1);
  if (!first || !last) throw new Error("A road needs two waypoints");
  const middle = road.waypoints.slice(1, -1);
  const room = 9;
  const via =
    middle.length <= room
      ? middle
      : Array.from(
          { length: room },
          (_, i) => middle[Math.round((i * (middle.length - 1)) / (room - 1))],
        );
  return {
    origin: at(first),
    destination: at(last),
    via: via.map((p) => (p ? at(p) : "")),
  };
}

async function openRoad(page: Page, road: Road): Promise<RowFacts[]> {
  await openApp(page, `#/moto/${road.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: road.title, exact: true }),
  ).toBeVisible();
  return readRows(page.locator(".day"));
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

for (const road of ROADS) {
  test.describe(`${road.ref} ${road.title}`, () => {
    test("the page shows the title, summary, figures, caution and houses in riding order", async ({
      page,
    }) => {
      const rows = await openRoad(page, road);
      await expect(page).toHaveTitle(`${roadTitle(road)} — Tascas do Norte`);
      await expect(page.getByText(`${road.ref} · ${road.region}`, { exact: true })).toBeVisible();
      await expect(page.locator(".standfirst")).toHaveText(road.summary);

      // The three figures: length, houses on the way, and where it goes.
      const facts = page.locator(".facts > div");
      await expect(facts.filter({ hasText: "Extensão" }).locator("dd")).toHaveText(`${road.km} km`);
      await expect(facts.filter({ hasText: "A caminho" }).locator("dd")).toHaveText(
        String(rows.length),
      );
      const vias = road.waypoints.slice(1, -1).map((point) => point.name);
      if (vias.length > 0) {
        await expect(facts.filter({ hasText: "Passa por" }).locator("dd")).toHaveText(
          vias.join(", "),
        );
      } else {
        await expect(facts.filter({ hasText: "Região" }).locator("dd")).toHaveText(road.region);
      }

      // The caution, when the road has one, is a notice of its own.
      const caution = page.getByText("Atenção.", { exact: true });
      if (road.caution) {
        await expect(page.locator(".notices li")).toHaveText(`Atenção. ${road.caution}`);
        await expect(caution).toBeVisible();
      } else {
        await expect(page.locator(".notices")).toHaveCount(0);
      }

      await expect(page.getByRole("heading", { name: "Onde comer nesta estrada" })).toBeVisible();
      const expected = expectedRoad(road);
      expectRowsMatch(rows, expected, { arrivals: false });
      rows.forEach((row, index) => expect(row.number, `number of ${row.name}`).toBe(index + 1));
      if (expected.sure.length === 0 && expected.edge.size === 0) {
        await expect(
          page.getByText(`Ainda não há casas do guia a menos de ${REACH_KM} km desta estrada.`),
        ).toBeVisible();
        await expect(page.getByRole("button", { name: "GPX para o GPS" })).toBeVisible();
      } else {
        expect(rows.length).toBeGreaterThan(0);
      }
      const first = road.waypoints[0]?.name ?? "";
      const last = road.waypoints.at(-1)?.name ?? "";
      await expect(
        page.getByText(`As casas estão pela ordem em que aparecem, de ${first} para ${last}.`),
      ).toBeVisible();
    });

    test("every house row opens its page and the way back returns to this road", async ({
      page,
    }) => {
      const rows = await openRoad(page, road);
      test.skip(rows.length === 0, "this road has no houses within reach");
      const picks = [rows[0], rows.at(-1)];
      for (const row of picks) {
        if (!row) continue;
        await page
          .locator(".list--route > .row")
          .filter({ has: page.locator(".row__main", { hasText: row.name }) })
          .first()
          .getByRole("link")
          .first()
          .click();
        await expect(page).toHaveURL(new RegExp(`#/casa/${escape(row.id)}$`));
        await expect(
          page.getByRole("heading", { level: 1, name: row.name, exact: true }),
        ).toBeVisible();
        await page.locator(".detail").getByRole("button", { name: "Estrada", exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`#/moto/${escape(road.id)}$`));
        expect(await readRows(page.locator(".day"))).toEqual(rows);
      }
    });

    test("the map shows the road's houses as numbered pins", async ({ page }) => {
      const rows = await openRoad(page, road);
      await showMap(page);
      await expect(page.locator(".map .pin--num")).toHaveCount(rows.length);
      for (const [index, row] of rows.entries()) {
        await expect(
          page
            .locator(".map")
            .getByRole("button", { name: row.name, exact: true })
            .first()
            .locator(".pin--num"),
        ).toHaveText(String(index + 1));
      }
      // The ends of a ride (A, B) belong to the planner, not to a road.
      await expect(page.locator(".map .mark")).toHaveCount(0);
      await showList(page);
    });

    test("the Google Maps link follows the road through its waypoints", async ({ page }) => {
      await openRoad(page, road);
      const link = page.getByRole("link", { name: /Abrir no Google Maps/ });
      await expect(link).toHaveCount(1);
      await expectExternalLink(link);
      const url = new URL((await link.getAttribute("href")) ?? "");
      expect(`${url.origin}${url.pathname}`).toBe("https://www.google.com/maps/dir/");
      const expected = expectedMapsPoints(road);
      expect(url.searchParams.get("api")).toBe("1");
      expect(url.searchParams.get("hl")).toBe("pt-PT");
      expect(url.searchParams.get("travelmode")).toBe("driving");
      expect(url.searchParams.get("origin")).toBe(expected.origin);
      expect(url.searchParams.get("destination")).toBe(expected.destination);
      const via = url.searchParams.get("waypoints");
      expect(via === null ? [] : via.split("|")).toEqual(expected.via);
      // Google takes nine stops between the ends, never more.
      expect(expected.via.length).toBeLessThanOrEqual(9);
    });

    test("the GPX file carries the road as a track and the houses as points of interest", async ({
      page,
    }) => {
      const rows = await openRoad(page, road);
      const gpx = await downloadGpx(page, () =>
        page.getByRole("button", { name: "GPX para o GPS" }).click(),
      );
      expectGpxEnvelope(gpx, roadTitle(road), gpxName(roadTitle(road)));
      expectGpxPoints(
        gpx.waypoints,
        rows.map((row) => place(row.id)),
      );
      expect(gpx.routePoints).toEqual([]);
      expect(gpx.trackPoints).toHaveLength(road.path.length);
      for (const [index, point] of gpx.trackPoints.entries()) {
        const [lon, lat] = road.path[index] ?? [Number.NaN, Number.NaN];
        expect(point.lat, `track point ${index}`).toBeCloseTo(lat, 5);
        expect(point.lon, `track point ${index}`).toBeCloseTo(lon, 5);
      }
    });

    test("the sources are external links that open safely in a new tab", async ({ page }) => {
      await openRoad(page, road);
      const section = page.locator(".sources");
      await expect(page.getByRole("heading", { name: "Fontes" })).toBeVisible();
      await expect(section.getByRole("link")).toHaveCount(road.sources.length);
      for (const url of road.sources) {
        const link = section.locator(`a[href="${url}"]`);
        await expect(link).toHaveCount(1);
        await expect(link).toHaveText(new URL(url).hostname.replace(/^www\./, ""));
        await expectExternalLink(link);
      }
    });
  });
}

test("the way back goes to the Moto planner and keeps the plan being made", async ({ page }) => {
  const road = ROADS[0];
  if (!road) throw new Error("No roads");
  await openApp(
    page,
    "#/moto?de=41.14961%2C-8.61099%2CPorto&para=41.30054%2C-7.74130%2CVila%20Real&d=10",
  );
  await page.locator(".routes .route-card").first().click();
  await expect(
    page.getByRole("heading", { level: 1, name: road.title, exact: true }),
  ).toBeVisible();
  const back = page.getByRole("link", { name: "Moto", exact: true }).filter({ hasText: "Moto" });
  await back.last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Almoço a caminho" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "De", exact: true })).toHaveValue("Porto");
  expect(hashParams(page.url())["d"]).toBe("10");
});

test("without a plan the back link goes to plain #/moto", async ({ page }) => {
  const road = ROADS[1];
  if (!road) throw new Error("No second road");
  await openApp(page, `#/moto/${road.id}`);
  const back = page.locator("a.back");
  await expect(back).toHaveText("Moto");
  await expect(back).toHaveAttribute("href", "#/moto");
  await back.click();
  await expect(page).toHaveURL(/#\/moto$/);
  await expect(page.getByRole("heading", { level: 1, name: "Almoço a caminho" })).toBeVisible();
});

test("'Partilhar' gives the road's own link to the share sheet", async ({ page }) => {
  const road = ROADS[2];
  if (!road) throw new Error("No third road");
  await stubSharing(page, "share");
  await openApp(page, `#/moto/${road.id}`);
  await page.getByRole("button", { name: "Partilhar", exact: true }).click();
  await expect.poll(async () => (await sharedCalls(page)).length).toBe(1);
  expect((await sharedCalls(page))[0]).toEqual({
    title: roadTitle(road),
    url: `http://localhost:8080/moto/${road.id}/`,
  });
});

test("without a share sheet 'Partilhar' copies the link, and says when it cannot", async ({
  page,
}) => {
  const road = ROADS[3];
  if (!road) throw new Error("No fourth road");
  await stubSharing(page, "clipboard");
  await openApp(page, `#/moto/${road.id}`);
  await page.getByRole("button", { name: "Partilhar", exact: true }).click();
  await expect(toasts(page)).toContainText("Link copiado.");
  expect(await copiedTexts(page)).toEqual([`http://localhost:8080/moto/${road.id}/`]);
});

test("when copying is refused 'Partilhar' says so", async ({ page }) => {
  const road = ROADS[3];
  if (!road) throw new Error("No fourth road");
  await stubSharing(page, "clipboard-denied");
  await openApp(page, `#/moto/${road.id}`);
  await page.getByRole("button", { name: "Partilhar", exact: true }).click();
  await expect(toasts(page)).toContainText("Não foi possível copiar o link.");
});

test("an unknown road shows a not-found page with a way out", async ({ page }) => {
  await openApp(page, "#/moto/estrada-que-nao-existe");
  await expect(page).toHaveTitle("Estrada — Tascas do Norte");
  await expect(page.getByText("Estrada não encontrada.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Ver todas as estradas" }).click();
  await expect(page).toHaveURL(/#\/moto$/);
  await expect(page.locator(".routes .route-card")).toHaveCount(ROADS.length);
});

test("an address that cannot be a road id opens the planner instead", async ({ page }) => {
  await openApp(page, "#/moto/Estrada_Inválida");
  await expect(page.getByRole("heading", { level: 1, name: "Almoço a caminho" })).toBeVisible();
});
