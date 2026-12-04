import type { Page } from "@playwright/test";
import { haversineKm } from "../../src/domain/geo.ts";
import { ROADS, corridor, gpxName, place, town, townsMatching } from "./guide-data.ts";
import type { PlanOptions } from "./moto-helpers.ts";
import {
  GROUP_FACTOR,
  RECORDED_KM,
  RECORDED_MINUTES,
  RECORDED_PATH,
  combo,
  duration,
  expectRowsMatch,
  expectedStops,
  fact,
  hashParams,
  kmText,
  options,
  pageParams,
  pickTown,
  planHash,
  readRows,
  result,
  timeInput,
} from "./moto-helpers.ts";
import {
  copiedTexts,
  downloadGpx,
  expectGpxEnvelope,
  expectGpxPoints,
  routeRouting,
  routeTownSearch,
  sharedCalls,
  showList,
  showMap,
  stubSharing,
  toasts,
  withFreshPage,
} from "./route-helpers.ts";
import type { RoutingBehaviour, SearchBehaviour } from "./route-helpers.ts";
import { expect, isPhone, nav, openApp, test } from "./support/app.ts";
import { roadPath } from "../../src/domain/moto.ts";

const PORTO = town("Porto");
const VILA_REAL = town("Vila Real");
const ARRESSAIO = "Tasca do Arressaio";
const STORAGE = "tascas-do-norte:v1";

/** Opens Porto → Vila Real with the recorded routing answer. Returns the queries the page sent. */
async function openRide(page: Page, plan: PlanOptions = {}) {
  const queries = await routeRouting(page, "recorded");
  await openApp(page, planHash({ from: PORTO, to: VILA_REAL, ...plan }));
  await expect(result(page)).toBeVisible();
  return queries;
}

function expectedRide(detour: 2 | 5 | 10 = 5, depart: string | null = null) {
  return expectedStops(RECORDED_PATH, detour, RECORDED_KM, RECORDED_MINUTES, depart);
}

/* ======================================================================== the screen */

test("the Moto screen introduces the planner before any plan is made", async ({ page }) => {
  await openApp(page, "#/moto");
  await expect(page).toHaveTitle("Moto: almoço a caminho — Tascas do Norte");
  await expect(page.getByRole("heading", { level: 1, name: "Almoço a caminho" })).toBeVisible();
  await expect(page.getByText("Diz de onde sai o grupo e para onde vai.")).toBeVisible();
  await expect(nav(page).getByRole("link", { name: "Moto" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("Escolhe a partida e a chegada.")).toBeVisible();
  await expect(result(page)).toHaveCount(0);

  // The defaults: five kilometres, motorways avoided, no departure time.
  await expect(page.getByRole("button", { name: "5 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "2 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("button", { name: "10 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByLabel("Evitar autoestradas e portagens")).toBeChecked();
  await expect(timeInput(page)).toHaveValue("");
  const lunch = page.getByLabel(/Só casas onde chegamos à hora de almoço/);
  await expect(lunch).toBeDisabled();
  await expect(lunch).not.toBeChecked();
  await expect(page.getByText("indica a hora de saída")).toBeVisible();
  await expect(page.getByRole("button", { name: "Trocar partida e chegada" })).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Limpar/ })).toHaveCount(0);

  // The tip for groups is always there.
  await expect(page.getByRole("heading", { name: "Em grupo" })).toBeVisible();
  await expect(page.getByText("Liga a marcar mesa assim que escolherem a casa")).toBeVisible();
});

/* ===================================================================== the two inputs */

test("typing lists the guide's own towns with no network at all", async ({ page, context }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://localhost:8080")) outside.push(request.url());
  });
  await openApp(page, "#/moto");
  await context.setOffline(true);
  outside.length = 0;

  const input = combo(page, "De");
  await input.fill("vi");
  const wanted = townsMatching("vi");
  expect(wanted.length).toBeGreaterThan(1);
  await expect(options(page)).toHaveText(["Onde estou agora", ...wanted]);
  await expect(input).toHaveAttribute("aria-expanded", "true");

  // Accents and capitals do not matter; a town of the guide's own, found without a network.
  await input.fill("BRAGANCA");
  await expect(options(page).nth(1)).toHaveText(townsMatching("braganca")[0] ?? "");
  await expect(page.getByRole("option", { name: "Bragança", exact: true })).toBeVisible();

  // Two letters are never sent to the town search, and nothing else leaves the page either.
  await input.fill("zz");
  await expect(page.getByText("Escreve mais uma ou duas letras.")).toBeVisible();
  await expect(options(page)).toHaveText(["Onde estou agora"]);
  expect(outside).toEqual([]);
});

test("a town can be picked with the keyboard: arrows, Enter and Escape", async ({ page }) => {
  await openApp(page, "#/moto");
  const input = combo(page, "De");
  const names = townsMatching("vila");
  expect(names.length).toBeGreaterThan(2);

  await input.fill("vila");
  await expect(options(page)).toHaveText(["Onde estou agora", ...names]);
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");

  await input.press("ArrowDown");
  await expect(options(page).nth(1)).toHaveAttribute("aria-selected", "true");
  const second = options(page).nth(2);
  await input.press("ArrowDown");
  await expect(second).toHaveAttribute("aria-selected", "true");
  const secondId = await second.getAttribute("id");
  await expect(input).toHaveAttribute("aria-activedescendant", secondId ?? "");
  await input.press("ArrowUp");
  await input.press("ArrowUp");
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
  // Up from the first entry wraps round to the last.
  await input.press("ArrowUp");
  await expect(options(page).last()).toHaveAttribute("aria-selected", "true");

  // Escape closes the list and picks nothing.
  await input.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(input).toHaveAttribute("aria-expanded", "false");
  expect(pageParams(page)["de"]).toBeUndefined();

  // The arrow reopens it (and moves on from the last entry to the first); Enter picks the
  // entry that was reached.
  await input.press("ArrowDown");
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
  await input.press("ArrowDown");
  await input.press("ArrowDown");
  await expect(options(page).nth(2)).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  const picked = names[1] ?? "";
  await expect(input).toHaveValue(picked);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect(pageParams(page)["de"]).toContain(`,${picked}`);

  // With a word typed and nothing chosen, Enter takes the first real match, not "where I am".
  const other = combo(page, "Para");
  await other.fill("chav");
  await other.press("Enter");
  await expect(other).toHaveValue(townsMatching("chav")[0] ?? "");
});

test("a town can be picked by clicking or tapping a suggestion", async ({ page }) => {
  await openApp(page, "#/moto");
  await pickTown(page, "De", "port", "Porto");
  expect(pageParams(page)["de"]).toBe(`${PORTO.lat.toFixed(5)},${PORTO.lon.toFixed(5)},Porto`);
  await pickTown(page, "Para", "vila r", "Vila Real");
  expect(pageParams(page)["para"]).toBe(
    `${VILA_REAL.lat.toFixed(5)},${VILA_REAL.lon.toFixed(5)},Vila Real`,
  );
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("leaving a half-typed word puts back the town that was picked", async ({ page }) => {
  await openApp(page, "#/moto");
  await pickTown(page, "De", "port", "Porto");
  const input = combo(page, "De");
  await input.fill("Bra");
  await input.press("Tab");
  await expect(input).toHaveValue("Porto");
  expect(pageParams(page)["de"]).toContain(",Porto");
});

test("each input has its own clear button that empties it and returns the focus", async ({
  page,
}) => {
  await openApp(page, planHash({ from: PORTO, to: VILA_REAL }));
  await expect(combo(page, "De")).toHaveValue("Porto");
  await expect(combo(page, "Para")).toHaveValue("Vila Real");

  await page.getByRole("button", { name: "Limpar de", exact: true }).click();
  await expect(combo(page, "De")).toHaveValue("");
  await expect(combo(page, "De")).toBeFocused();
  await expect(page.getByRole("button", { name: "Limpar de", exact: true })).toHaveCount(0);
  expect(pageParams(page)["de"]).toBeUndefined();
  expect(pageParams(page)["para"]).toContain("Vila Real");
  await expect(combo(page, "Para")).toHaveValue("Vila Real");

  await page.getByRole("button", { name: "Limpar para", exact: true }).click();
  await expect(combo(page, "Para")).toHaveValue("");
  await expect(combo(page, "Para")).toBeFocused();
  expect(pageParams(page)).toEqual({});
  await expect(page.getByText("Escolhe a partida e a chegada.")).toBeVisible();
});

test("the swap button exchanges the two ends and the route follows", async ({ page }) => {
  const queries = await routeRouting(page, "recorded");
  await openApp(page, "#/moto");
  const swap = page.getByRole("button", { name: "Trocar partida e chegada" });
  await expect(swap).toBeDisabled();

  // With only one end chosen it still works: the end moves to the other box.
  await pickTown(page, "De", "port", "Porto");
  await expect(swap).toBeEnabled();
  await swap.click();
  await expect(combo(page, "De")).toHaveValue("");
  await expect(combo(page, "Para")).toHaveValue("Porto");
  await swap.click();
  await expect(combo(page, "De")).toHaveValue("Porto");

  await pickTown(page, "Para", "vila r", "Vila Real");
  await expect(result(page)).toBeVisible();
  await expect.poll(() => queries.length).toBe(1);
  await swap.click();
  await expect(combo(page, "De")).toHaveValue("Vila Real");
  await expect(combo(page, "Para")).toHaveValue("Porto");
  expect(pageParams(page)["de"]).toContain("Vila Real");
  expect(pageParams(page)["para"]).toContain("Porto");
  // The other direction is a different route: it is asked for again, from the new start.
  await expect.poll(() => queries.length).toBe(2);
  expect(queries[1]?.locations[0]?.lat).toBeCloseTo(VILA_REAL.lat, 4);
  expect(queries[1]?.locations[1]?.lat).toBeCloseTo(PORTO.lat, 4);
});

test("'Onde estou agora' fills the box with the device's position", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 41.5, longitude: -8.4 });
  await openApp(page, "#/moto");
  await combo(page, "De").focus();
  await page.getByRole("option", { name: "Onde estou agora" }).click();
  await expect(combo(page, "De")).toHaveValue("Onde estou");
  expect(pageParams(page)["de"]).toBe("41.50000,-8.40000,Onde estou");
});

test("'Onde estou agora' without permission says so and picks nothing", async ({
  browser,
}, testInfo) => {
  const use = testInfo.project.use;
  const context = await browser.newContext({
    baseURL: "http://localhost:8080",
    locale: "pt-PT",
    ...(use.viewport ? { viewport: use.viewport } : {}),
    ...(use.hasTouch !== undefined ? { hasTouch: use.hasTouch } : {}),
    ...(use.isMobile !== undefined ? { isMobile: use.isMobile } : {}),
  });
  try {
    await context.route("https://tiles.openfreemap.org/**", (route) =>
      route.fulfill({ status: 204, body: "" }),
    );
    const page = await context.newPage();
    // Some browsers refuse silently, some after ten seconds: the page must report it either way.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (
            _ok: unknown,
            fail: (e: { code: number; PERMISSION_DENIED: number }) => void,
          ) => fail({ code: 1, PERMISSION_DENIED: 1 }),
        },
      });
    });
    await page.goto("/#/moto");
    await expect(page.locator(".app .panel__scroll")).toBeVisible();
    await combo(page, "De").focus();
    await page.getByRole("option", { name: "Onde estou agora" }).click();
    await expect(toasts(page)).toContainText("Sem permissão para usar a localização");
    await expect(combo(page, "De")).toHaveValue("");
  } finally {
    await context.close();
  }
});

/* ===================================================================== the town search */

test("towns the guide does not know come from the town search, after the guide's own", async ({
  page,
}) => {
  const searches = await routeTownSearch(page, "recorded");
  await openApp(page, "#/moto");
  await combo(page, "De").fill("lisboa");
  await expect(page.getByRole("option", { name: "Lisboa", exact: true })).toBeVisible();
  await expect(options(page)).toHaveText(
    [
      "Onde estou agora",
      ...townsMatching("lisboa"),
      "Lisboa",
      "Lisboa VOR-DME, Lisboa",
      "Alta de Lisboa, Lisboa",
      "Ritz Four Seasons Hotel Lisboa, Lisboa",
      "Póvoa de Lisboa, Viseu",
      "Herdade da Lisboa, Beja",
    ].slice(0, 9),
  );
  // The query the page sends: the typed word, six answers, only Iberia, only towns and districts.
  expect(searches).toHaveLength(1);
  const url = searches[0];
  expect(`${url?.origin ?? ""}${url?.pathname ?? ""}`).toBe("https://photon.komoot.io/api/");
  expect(url?.searchParams.get("q")).toBe("lisboa");
  expect(url?.searchParams.get("limit")).toBe("6");
  expect(url?.searchParams.get("bbox")).toBe("-10.5,35.5,4.5,44.5");
  expect(url?.searchParams.getAll("layer")).toEqual(["city", "district", "locality"]);

  await page.getByRole("option", { name: "Alta de Lisboa, Lisboa", exact: true }).click();
  await expect(combo(page, "De")).toHaveValue("Alta de Lisboa, Lisboa");
  expect(pageParams(page)["de"]).toBe("38.77603,-9.15128,Alta de Lisboa, Lisboa");
  await page.reload();
  await expect(combo(page, "De")).toHaveValue("Alta de Lisboa, Lisboa");
});

test("a town from the town search can be a destination for a whole ride", async ({ page }) => {
  await routeTownSearch(page, "recorded");
  await routeRouting(page, "recorded");
  await openApp(page, "#/moto");
  await pickTown(page, "De", "port", "Porto");
  await combo(page, "Para").fill("lisboa");
  await page.getByRole("option", { name: "Herdade da Lisboa, Beja", exact: true }).click();
  await expect(result(page)).toBeVisible();
  await showMap(page);
  await expect(page.locator(".map .mark")).toHaveText(["A", "B"]);
});

for (const behaviour of [
  "server-error",
  "not-json",
  "network-error",
  "empty",
] as SearchBehaviour[]) {
  test.describe(`network failure kind: ${behaviour}`, () => {
    // Firefox logs a request that fails at network level as a console error of its own
    // ("Cross-Origin Request Blocked"): that, and only that, is allowed in the network-error case.
    test.use({ allowPageErrors: behaviour === "network-error" });
    test(`when the town search fails (${behaviour}) the guide's towns still work`, async ({
      page,
      pageErrors,
    }) => {
      const searches = await routeTownSearch(page, behaviour);
      await openApp(page, "#/moto");
      const input = combo(page, "Para");
      await input.fill("vila");
      await expect.poll(() => searches.length).toBe(1);
      await expect(options(page)).toHaveText(["Onde estou agora", ...townsMatching("vila")]);
      // A word the guide does not know leaves only "where I am", with no error shown or thrown.
      await input.fill("xyzqwerty");
      await expect.poll(() => searches.length).toBe(2);
      await expect(options(page)).toHaveText(["Onde estou agora"]);
      await page.getByRole("option", { name: "Onde estou agora" }).hover();
      await expect(input).toBeEnabled();
      for (const message of pageErrors) expect(message).toContain("Cross-Origin Request Blocked");
    });
  });
}

/* ========================================================================== the options */

test("the three detour distances are buttons that change the plan and its address", async ({
  page,
}) => {
  await openApp(page, "#/moto");
  const group = page.getByRole("group", { name: "Desvio máximo" });
  for (const km of [2, 10, 5]) {
    await group.getByRole("button", { name: `${km} km`, exact: true }).click();
    for (const other of [2, 5, 10]) {
      await expect(group.getByRole("button", { name: `${other} km`, exact: true })).toHaveAttribute(
        "aria-pressed",
        String(other === km),
      );
    }
    // Five is the default and is left out of the address.
    expect(pageParams(page)["d"]).toBe(km === 5 ? undefined : String(km));
  }
  await page.reload();
  await expect(group.getByRole("button", { name: "5 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a detour in the address is picked up when the page opens", async ({ page }) => {
  await openApp(page, planHash({ detour: 10, avoidMotorways: false, depart: "08:30" }));
  await expect(page.getByRole("button", { name: "10 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Evitar autoestradas e portagens")).not.toBeChecked();
  await expect(timeInput(page)).toHaveValue("08:30");
});

test("the departure time enables the lunchtime filter, and clearing it turns it off again", async ({
  page,
}) => {
  await openApp(page, "#/moto");
  const time = timeInput(page);
  const lunch = page.getByLabel(/Só casas onde chegamos à hora de almoço/);
  await expect(lunch).toBeDisabled();
  await time.fill("09:00");
  await expect(lunch).toBeEnabled();
  await expect(page.getByText("indica a hora de saída")).toHaveCount(0);
  await expect.poll(() => pageParams(page)["h"]).toBe("0900");

  await lunch.check();
  await expect.poll(() => pageParams(page)["a"]).toBe("1");
  await time.fill("");
  await expect(lunch).toBeDisabled();
  await expect(lunch).not.toBeChecked();
  await expect.poll(() => pageParams(page)).toEqual({});
  await expect(page.getByText("indica a hora de saída")).toBeVisible();
});

test("a lunchtime filter in the address with no departure time is ignored", async ({ page }) => {
  await openApp(page, "#/moto?a=1");
  await expect(page.getByLabel(/Só casas onde chegamos à hora de almoço/)).not.toBeChecked();
  await expect(page.getByLabel(/Só casas onde chegamos à hora de almoço/)).toBeDisabled();
});

/* ============================================================================= the result */

test("the result gives distance, group time, count and the houses in riding order", async ({
  page,
}) => {
  const queries = await openRide(page);
  const here = result(page);
  await expect(fact(here, "Percurso")).toHaveText(`≈ ${kmText(RECORDED_KM)}`);
  await expect(fact(here, "Em grupo")).toHaveText(`≈ ${duration(RECORDED_MINUTES * GROUP_FACTOR)}`);

  const expected = expectedRide();
  const rows = await readRows(here);
  expectRowsMatch(rows, expected, { arrivals: false });
  await expect(fact(here, "A caminho")).toHaveText(String(rows.length));
  // Real routing: no "straight line" warning, and one request only.
  await expect(page.getByText("Percurso em linha reta.")).toHaveCount(0);
  expect(queries).toHaveLength(1);
  await expect(
    page.getByText("Tempos com dez minutos de paragem por cada hora de estrada"),
  ).toBeVisible();
  // The first houses are in Porto itself, the last ones in Vila Real.
  expect(rows[0]?.km).toBeLessThanOrEqual(1);
  expect(rows.at(-1)?.name).toMatch(/Convívio|Tia Júlia|Chaxoila/);
});

test("with a departure time every house shows when the group arrives", async ({ page }) => {
  await openRide(page, { depart: "09:00" });
  const rows = await readRows(result(page));
  expectRowsMatch(rows, expectedRide(5, "09:00"), { arrivals: true });
  // The last stop of a four-hour ride is reached around one o'clock, never before the start.
  const last = rows.at(-1);
  expect(last?.arrival).toBeGreaterThan(12 * 60);
  expect(rows[0]?.arrival).toBeLessThan(9 * 60 + 15);
  // Lunchtime arrivals (12:00–14:30) are the ones the page highlights.
  for (const row of rows) {
    const at = row.arrival ?? 0;
    if (at > 12 * 60 + 3 && at < 14 * 60 + 27) expect(row.lunch, row.name).toBe(true);
    if (at < 12 * 60 - 3 || at > 14 * 60 + 33) expect(row.lunch, row.name).toBe(false);
  }
});

test("changing the detour changes the list without asking the routing server again", async ({
  page,
}) => {
  const queries = await openRide(page);
  const group = page.getByRole("group", { name: "Desvio máximo" });
  const counts: number[] = [];
  for (const detour of [2, 10, 5] as const) {
    await group.getByRole("button", { name: `${detour} km`, exact: true }).click();
    const expected = expectedRide(detour);
    await expect
      .poll(async () => (await readRows(result(page))).length)
      .toBeGreaterThanOrEqual(expected.sure.length);
    const rows = await readRows(result(page));
    expectRowsMatch(rows, expected, { arrivals: false });
    await expect(fact(result(page), "A caminho")).toHaveText(String(rows.length));
    counts.push(rows.length);
  }
  const [two, ten, five] = counts;
  expect(two).toBeLessThan(five ?? 0);
  expect(five).toBeLessThan(ten ?? 0);
  expect(queries).toHaveLength(1);
});

test("the request to the routing server asks for a motorcycle and avoids motorways when asked", async ({
  page,
}) => {
  const queries = await openRide(page);
  expect(queries).toHaveLength(1);
  const first = queries[0];
  expect(first?.costing).toBe("motorcycle");
  expect(first?.units).toBe("kilometers");
  expect(first?.directions_type).toBe("none");
  expect(first?.costing_options["motorcycle"]).toEqual({ use_highways: 0, use_tolls: 0 });
  expect(first?.locations).toHaveLength(2);
  expect(first?.locations[0]?.lat).toBeCloseTo(PORTO.lat, 4);
  expect(first?.locations[0]?.lon).toBeCloseTo(PORTO.lon, 4);
  expect(first?.locations[1]?.lat).toBeCloseTo(VILA_REAL.lat, 4);
  expect(first?.locations[1]?.lon).toBeCloseTo(VILA_REAL.lon, 4);

  // Letting the route use motorways is a different route and is asked for again.
  await page.getByLabel("Evitar autoestradas e portagens").uncheck();
  await expect.poll(() => queries.length).toBe(2);
  expect(queries[1]?.costing).toBe("motorcycle");
  expect(queries[1]?.costing_options["motorcycle"]).toEqual({});
  await expect.poll(() => pageParams(page)["ae"]).toBe("1");
  await expect(result(page)).toBeVisible();

  await page.getByLabel("Evitar autoestradas e portagens").check();
  await expect.poll(() => queries.length).toBe(3);
  expect(queries[2]?.costing_options["motorcycle"]).toEqual({ use_highways: 0, use_tolls: 0 });
  await expect.poll(() => pageParams(page)["ae"]).toBeUndefined();

  // The departure time and the detour do not change the route: no new request.
  await timeInput(page).fill("10:00");
  await page.getByRole("button", { name: "10 km", exact: true }).click();
  await expect(fact(result(page), "A caminho")).not.toHaveText("0");
  expect(queries).toHaveLength(3);
});

test("a request still being answered shows 'A traçar o percurso…'", async ({ page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await routeRouting(page, "recorded", gate);
  await openApp(page, planHash({ from: PORTO, to: VILA_REAL }));
  await expect(page.getByText("A traçar o percurso…")).toBeVisible();
  await expect(result(page)).toHaveCount(0);
  release();
  await expect(result(page)).toBeVisible();
  await expect(page.getByText("A traçar o percurso…")).toHaveCount(0);
});

test("only houses where the group arrives at lunchtime, with a note about the others", async ({
  page,
}) => {
  await openRide(page, { depart: "09:00", lunchOnly: true });
  const here = result(page);
  const rows = await readRows(here);
  const all = expectedRide(5, "09:00");
  const lunchtime = all.sure.filter(
    (stop) => (stop.arrival ?? 0) >= 12 * 60 + 3 && (stop.arrival ?? 0) <= 14 * 60 + 27,
  );
  expect(lunchtime.length).toBeGreaterThan(0);
  expect(rows.length).toBeGreaterThanOrEqual(lunchtime.length);
  expect(rows.length).toBeLessThan(all.sure.length);
  for (const row of rows) {
    expect(row.arrival, row.name).toBeGreaterThanOrEqual(12 * 60 - 2);
    expect(row.arrival, row.name).toBeLessThanOrEqual(14 * 60 + 32);
  }
  const hidden = all.sure.length - rows.length;
  await expect(
    page.getByText(/Mais \d+ casas no percurso fora da hora de almoço \(12h00–14h30\)\./),
  ).toBeVisible();
  await expect(
    page
      .getByText(`Mais ${hidden} casas`)
      .or(page.getByText(`Mais ${hidden + 1} casas`))
      .or(page.getByText(`Mais ${hidden + 2} casas`))
      .first(),
  ).toBeVisible();
  await expect(page.getByLabel(/Só casas onde chegamos à hora de almoço/)).toBeChecked();

  // Unticking it brings all the houses back and the note goes away.
  await page.getByLabel(/Só casas onde chegamos à hora de almoço/).uncheck();
  await expect
    .poll(async () => (await readRows(here)).length)
    .toBeGreaterThanOrEqual(all.sure.length);
  await expect(page.getByText(/fora da hora de almoço/)).toHaveCount(0);
});

test("a departure that reaches nothing at lunchtime explains why the list is empty", async ({
  page,
}) => {
  await openRide(page, { depart: "04:00", lunchOnly: true });
  await expect(page.getByText("Nada a caminho.")).toBeVisible();
  await expect(
    page.getByText(
      /Há \d+ casas no percurso, mas nenhuma à hora de almoço\. Muda a hora de saída, alarga o desvio ou tira esse filtro\./,
    ),
  ).toBeVisible();
  await expect(fact(result(page), "A caminho")).toHaveText("0");
  // No houses means nothing to put in a GPS file.
  await expect(page.getByRole("button", { name: "GPX para o GPS" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar plano ao grupo" })).toBeVisible();
});

test("a ride with no houses near it says so and suggests a wider detour", async ({ page }) => {
  const evora = { name: "Évora", lat: 38.57, lon: -7.91 };
  const estremoz = { name: "Estremoz", lat: 38.84, lon: -7.58 };
  await openApp(page, planHash({ from: evora, to: estremoz }));
  await expect(page.getByText("Nada a caminho.")).toBeVisible();
  await expect(
    page.getByText("Não há casas do guia a menos de 5 km deste percurso. Alarga o desvio."),
  ).toBeVisible();
  await page.getByRole("button", { name: "10 km", exact: true }).click();
  await expect(
    page.getByText("Não há casas do guia a menos de 10 km deste percurso. Alarga o desvio."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "GPX para o GPS" })).toHaveCount(0);
});

test("the same start and end explains that a round trip needs a farthest point", async ({
  page,
}) => {
  await openApp(page, planHash({ from: PORTO, to: PORTO }));
  await expect(page.getByText("A partida e a chegada são o mesmo sítio.")).toBeVisible();
  await expect(result(page)).toHaveCount(0);
  // Two points less than a kilometre apart count as the same place.
  const close = { name: "Ali ao lado", lat: PORTO.lat + 0.004, lon: PORTO.lon };
  await openApp(page, planHash({ from: PORTO, to: close }));
  await expect(page.getByText("A partida e a chegada são o mesmo sítio.")).toBeVisible();
});

/* ====================================================================== routing failure */

for (const behaviour of [
  "unavailable",
  "network-error",
  "not-json",
  "wrong-shape",
] as RoutingBehaviour[]) {
  test.describe(`network failure kind: ${behaviour}`, () => {
    // Firefox logs a request that fails at network level as a console error of its own
    // ("Cross-Origin Request Blocked"): that, and only that, is allowed in the network-error case.
    test.use({ allowPageErrors: behaviour === "network-error" });
    test(`when routing fails (${behaviour}) the result is a straight line and says so`, async ({
      page,
      pageErrors,
    }) => {
      await routeRouting(page, behaviour);
      await openApp(page, planHash({ from: PORTO, to: VILA_REAL }));
      const here = result(page);
      await expect(here).toBeVisible();
      await expect(page.getByText("Percurso em linha reta.")).toBeVisible();
      await expect(
        page.getByText(
          "O serviço de rotas não respondeu, por isso as casas e as distâncias são medidas à linha reta entre os dois pontos.",
        ),
      ).toBeVisible();

      const straight = haversineKm(PORTO, VILA_REAL) * 1.28;
      await expect(fact(here, "Percurso")).toHaveText(`≈ ${kmText(straight)}`);
      await expect(fact(here, "Em grupo")).toHaveText(`≈ ${duration(straight * GROUP_FACTOR)}`);
      // One straight segment 70 km long: the page and this test both treat the ground as flat
      // around its start, and differ by a few hundred metres at the far end. That is fine here.
      const expected = expectedStops([PORTO, VILA_REAL], 5, straight, straight, null, 0.6);
      const rows = await readRows(here);
      expectRowsMatch(rows, expected, { arrivals: false, offTolerance: 0.6 });
      expect(rows.length).toBeGreaterThan(5);
      await expect(fact(here, "A caminho")).toHaveText(String(rows.length));
      for (const message of pageErrors) expect(message).toContain("Cross-Origin Request Blocked");
    });
  });
}

test("the straight-line fallback works for any two places with the default routing stub", async ({
  page,
}) => {
  // No routeRouting() here: the shared fixture answers the routing server with a 503.
  await openApp(page, planHash({ from: town("Braga"), to: town("Bragança"), depart: "09:30" }));
  await expect(page.getByText("Percurso em linha reta.")).toBeVisible();
  const rows = await readRows(result(page));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row.arrival, row.name).not.toBeNull();
});

/* ========================================================================== the address */

test("the plan lives in the address: a reload keeps it all", async ({ page }) => {
  await openRide(page, { depart: "09:15", detour: 10, avoidMotorways: false });
  const before = await readRows(result(page));
  const params = pageParams(page);
  expect(Object.keys(params).sort()).toEqual(["ae", "d", "de", "h", "para"]);
  await page.reload();
  await expect(result(page)).toBeVisible();
  expect(pageParams(page)).toEqual(params);
  await expect(combo(page, "De")).toHaveValue("Porto");
  await expect(combo(page, "Para")).toHaveValue("Vila Real");
  await expect(timeInput(page)).toHaveValue("09:15");
  await expect(page.getByRole("button", { name: "10 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Evitar autoestradas e portagens")).not.toBeChecked();
  expect(await readRows(result(page))).toEqual(before);
});

test("a plan link opened in a fresh browser reproduces the same ride", async ({
  page,
  browser,
}, testInfo) => {
  await openRide(page, { depart: "08:45", detour: 2 });
  const before = await readRows(result(page));
  const url = page.url();
  await withFreshPage(
    browser,
    testInfo,
    url,
    async (fresh) => {
      await expect(result(fresh)).toBeVisible();
      await expect(combo(fresh, "De")).toHaveValue("Porto");
      await expect(combo(fresh, "Para")).toHaveValue("Vila Real");
      await expect(timeInput(fresh)).toHaveValue("08:45");
      await expect(fresh.getByRole("button", { name: "2 km", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(await readRows(result(fresh))).toEqual(before);
    },
    { routing: "recorded" },
  );
});

test("back and forward move between the plan and the screens either side of it", async ({
  page,
}) => {
  await routeRouting(page, "recorded");
  await openApp(page, "#/moto");
  await pickTown(page, "De", "port", "Porto");
  await pickTown(page, "Para", "vila r", "Vila Real");
  await expect(result(page)).toBeVisible();
  const planUrl = page.url();

  await nav(page).getByRole("link", { name: "Rotas" }).click();
  await expect(page).toHaveURL(/#\/rotas$/);
  await page.goBack();
  await expect(page).toHaveURL(planUrl);
  await expect(result(page)).toBeVisible();
  await expect(combo(page, "De")).toHaveValue("Porto");
  await page.goForward();
  await expect(page).toHaveURL(/#\/rotas$/);
  await expect(page.getByRole("heading", { name: "Comer pelo caminho" })).toBeVisible();

  // The section link brings the plan back: it is kept while other screens are looked at.
  await nav(page).getByRole("link", { name: "Moto" }).click();
  await expect(page).toHaveURL(planUrl);
  await expect(combo(page, "Para")).toHaveValue("Vila Real");
});

test("going back across two plan addresses shows the earlier plan", async ({ page }) => {
  await routeRouting(page, "recorded");
  await openApp(page, planHash({ from: PORTO, to: VILA_REAL }));
  await expect(result(page)).toBeVisible();
  await page.evaluate(
    (hash) => {
      window.location.hash = hash;
    },
    planHash({ from: town("Braga"), to: town("Chaves, Vila Real"), depart: "10:00" }),
  );
  await expect(combo(page, "De")).toHaveValue("Braga");
  await expect(combo(page, "Para")).toHaveValue("Chaves, Vila Real");
  await expect(timeInput(page)).toHaveValue("10:00");
  await page.goBack();
  await expect(combo(page, "De")).toHaveValue("Porto");
  await expect(combo(page, "Para")).toHaveValue("Vila Real");
  await expect(timeInput(page)).toHaveValue("");
  await page.goForward();
  await expect(combo(page, "De")).toHaveValue("Braga");
});

test("an address with an impossible place or time is read as far as it can be", async ({
  page,
}) => {
  await openApp(page, "#/moto?de=0,0,Lugar%20nenhum&para=41.5,-8.4,Braga&d=7&h=2561&a=1");
  await expect(combo(page, "De")).toHaveValue("");
  await expect(combo(page, "Para")).toHaveValue("Braga");
  await expect(page.getByRole("button", { name: "5 km", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(timeInput(page)).toHaveValue("");
  await expect(page.getByText("Escolhe a partida e a chegada.")).toBeVisible();
});

/* ============================================================================== the map */

test("the map shows A and B and a pin for every house on the way", async ({ page }) => {
  await openRide(page);
  const rows = await readRows(result(page));
  await showMap(page);
  await expect(page.locator(".map .mark")).toHaveText(["A", "B"]);
  await expect(page.locator(".map .pin")).toHaveCount(rows.length);
  // These are plain pins: only routes and roads number them.
  await expect(page.locator(".map .pin--num")).toHaveCount(0);
  for (const row of rows.slice(0, 3)) {
    await expect(
      page.locator(".map").getByRole("button", { name: row.name, exact: true }).first(),
    ).toBeAttached();
  }
  await showList(page);
  await expect(result(page)).toBeVisible();
});

test("before a plan the map shows the riding roads, then each end as it is chosen", async ({
  page,
}) => {
  await openApp(page, "#/moto");
  await showMap(page);
  await expect(page.locator(".map .mark")).toHaveCount(0);
  const onRoads = await page.locator(".map .pin").count();
  expect(onRoads).toBeGreaterThan(10);
  await showList(page);
  await pickTown(page, "De", "port", "Porto");
  await showMap(page);
  await expect(page.locator(".map .mark")).toHaveText(["A"]);
  await showList(page);
  await pickTown(page, "Para", "vila r", "Vila Real");
  await showMap(page);
  await expect(page.locator(".map .mark")).toHaveText(["A", "B"]);
});

test("a pin on the map opens that house, and back returns to the plan", async ({ page }) => {
  await openRide(page);
  const rows = await readRows(result(page));
  const target = rows.find((row) => row.name === ARRESSAIO);
  expect(target, `${ARRESSAIO} is on the ride`).toBeDefined();
  const planUrl = page.url();
  await showMap(page);
  // Pins sit on a map that other pins may overlap: the click is sent straight to this one.
  await page
    .locator(".map")
    .getByRole("button", { name: ARRESSAIO, exact: true })
    .dispatchEvent("click");
  if (isPhone(page)) {
    // On a phone the pin shows a card over the map first; "Ver ficha" opens the house.
    await expect(page.locator(".map-card")).toContainText(ARRESSAIO);
    await page.locator(".map-card__main").click();
  }
  await expect(page).toHaveURL(new RegExp(`#/casa/${target?.id}$`));
  await expect(page.getByRole("heading", { name: ARRESSAIO, exact: true })).toBeVisible();
  await page.locator(".detail").getByRole("button", { name: "Moto", exact: true }).click();
  await expect(page).toHaveURL(planUrl);
  await expect(result(page)).toBeVisible();
});

/* ====================================================================== actions on a result */

test("'Enviar plano ao grupo' hands the plan link to the system share sheet", async ({ page }) => {
  await stubSharing(page, "share");
  await openRide(page, { depart: "09:00" });
  await page.getByRole("button", { name: "Enviar plano ao grupo" }).click();
  await expect.poll(async () => (await sharedCalls(page)).length).toBe(1);
  const [call] = await sharedCalls(page);
  expect(call?.title).toBe("Almoço a caminho: Porto → Vila Real");
  expect(call?.url?.startsWith("http://localhost:8080/moto/?")).toBe(true);
  expect(hashParams(call?.url ?? "")).toEqual(pageParams(page));
});

test("without a share sheet 'Enviar plano ao grupo' copies a link that reopens the plan", async ({
  page,
  browser,
}, testInfo) => {
  await stubSharing(page, "clipboard");
  await openRide(page, { depart: "09:00", detour: 10 });
  const before = await readRows(result(page));
  await page.getByRole("button", { name: "Enviar plano ao grupo" }).click();
  await expect(toasts(page)).toContainText("Link copiado.");
  const [copied] = await copiedTexts(page);
  expect(hashParams(copied ?? "")).toEqual(pageParams(page));
  await withFreshPage(
    browser,
    testInfo,
    copied ?? "",
    async (fresh) => {
      await expect(result(fresh)).toBeVisible();
      expect(await readRows(result(fresh))).toEqual(before);
    },
    { routing: "recorded" },
  );
});

test("when copying is refused 'Enviar plano ao grupo' says it could not", async ({ page }) => {
  await stubSharing(page, "clipboard-denied");
  await openRide(page);
  await page.getByRole("button", { name: "Enviar plano ao grupo" }).click();
  await expect(toasts(page)).toContainText("Não foi possível copiar o link.");
});

test("the GPX file holds the houses on the way and the road line", async ({ page }) => {
  await openRide(page, { depart: "09:00" });
  const rows = await readRows(result(page));
  const gpx = await downloadGpx(page, () =>
    page.getByRole("button", { name: "GPX para o GPS" }).click(),
  );
  expectGpxEnvelope(gpx, "Porto → Vila Real", gpxName("Porto → Vila Real"));
  expect(gpx.fileName).toBe("porto-vila-real.gpx");
  expectGpxPoints(
    gpx.waypoints,
    rows.map((row) => place(row.id)),
  );
  // The houses are options along the road, not an itinerary: no route, but the track is there.
  expect(gpx.routePoints).toEqual([]);
  expect(gpx.routeNames).toEqual([]);
  expect(gpx.trackPoints.length).toBeGreaterThan(50);
  expect(gpx.trackPoints.length).toBeLessThanOrEqual(RECORDED_PATH.length);
  const start = RECORDED_PATH[0];
  const end = RECORDED_PATH.at(-1);
  expect(gpx.trackPoints[0]?.lat).toBeCloseTo(start?.lat ?? 0, 5);
  expect(gpx.trackPoints[0]?.lon).toBeCloseTo(start?.lon ?? 0, 5);
  expect(gpx.trackPoints.at(-1)?.lat).toBeCloseTo(end?.lat ?? 0, 5);
  expect(gpx.trackPoints.at(-1)?.lon).toBeCloseTo(end?.lon ?? 0, 5);
});

test("the GPX of a straight-line fallback has the houses but no track", async ({ page }) => {
  await openApp(page, planHash({ from: PORTO, to: VILA_REAL }));
  await expect(page.getByText("Percurso em linha reta.")).toBeVisible();
  const rows = await readRows(result(page));
  const gpx = await downloadGpx(page, () =>
    page.getByRole("button", { name: "GPX para o GPS" }).click(),
  );
  expectGpxEnvelope(gpx, "Porto → Vila Real", "porto-vila-real.gpx");
  expectGpxPoints(
    gpx.waypoints,
    rows.map((row) => place(row.id)),
  );
  expect(gpx.trackPoints).toEqual([]);
});

test("the result has no Google Maps button, but each house's page can be sent to the WhatsApp group with its arrival time", async ({
  page,
}) => {
  await openRide(page, { depart: "09:00" });
  await expect(result(page).getByRole("link")).not.toHaveCount(0);
  // Every link in the result leads into the guide: nothing leaves for another site.
  const hrefs = await result(page)
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  for (const href of hrefs) expect(href.startsWith("#/casa/"), href).toBe(true);

  const rows = await readRows(result(page));
  const target = rows.find((row) => row.name === ARRESSAIO);
  if (!target) throw new Error("The test ride must pass through Tasca do Arressaio");
  await result(page)
    .getByRole("link", { name: new RegExp(ARRESSAIO) })
    .click();
  const send = page.getByRole("link", { name: "Enviar ao grupo" });
  const href = await send.getAttribute("href");
  expect(href?.startsWith("https://wa.me/?text=")).toBe(true);
  await expect(send).toHaveAttribute("target", "_blank");
  await expect(send).toHaveAttribute("rel", /noopener/);
  const message = decodeURIComponent((href ?? "").slice("https://wa.me/?text=".length));
  const house = place(target.id);
  expect(message).toContain(`Almoço do passeio: ${house.name}, ${house.city}`);
  const hours = String(Math.floor((target.arrival ?? 0) / 60)).padStart(2, "0");
  const minutes = String((target.arrival ?? 0) % 60).padStart(2, "0");
  expect(message).toContain(`Chegada prevista: ${hours}:${minutes}`);
  expect(message).toContain(`Ficha: http://localhost:8080/casa/${house.id}/`);
  expect(message).toContain("Google Maps: https://www.google.com/maps/search/");
});

test("a house on the result can be saved from its row, and the toast leads to the saved list", async ({
  page,
}) => {
  await openRide(page);
  const rows = await readRows(result(page));
  const first = rows[0];
  if (!first) throw new Error("The ride has no houses");
  const save = result(page).getByRole("button", { name: `Guardar ${first.name}` });
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.click();
  await expect(toasts(page)).toContainText("Guardada em Quero ir.");
  const saved = result(page).getByRole("button", { name: `Retirar ${first.name} dos guardados` });
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  const stored = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE);
  expect(stored).toContain(first.id);

  await toasts(page).getByRole("button", { name: "Ver guardados" }).click();
  await expect(page).toHaveURL(/#\/guardados$/);
  await expect(
    page
      .getByRole("link", { name: new RegExp(first.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })
      .first(),
  ).toBeVisible();

  await page.goBack();
  await result(page)
    .getByRole("button", { name: `Retirar ${first.name} dos guardados` })
    .click();
  await expect(toasts(page)).toContainText("Retirada dos guardados.");
  await expect(result(page).getByRole("button", { name: `Guardar ${first.name}` })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("a row opens the house and the back button returns to the same plan", async ({ page }) => {
  await openRide(page, { depart: "09:00" });
  const rows = await readRows(result(page));
  const second = rows[1];
  if (!second) throw new Error("The ride has fewer than two houses");
  const planUrl = page.url();
  await result(page)
    .getByRole("link", { name: new RegExp(second.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`#/casa/${second.id}$`));
  await expect(page.getByRole("heading", { name: second.name, exact: true })).toBeVisible();
  await page.locator(".detail").getByRole("button", { name: "Moto", exact: true }).click();
  await expect(page).toHaveURL(planUrl);
  expect(await readRows(result(page))).toEqual(rows);
});

/* ================================================================== the nine riding roads */

test("the Moto screen lists the nine riding roads with their figures and links", async ({
  page,
}) => {
  await openApp(page, "#/moto");
  await expect(page.getByRole("heading", { name: "Estradas que valem a viagem" })).toBeVisible();
  const cards = page.locator(".routes .route-card");
  await expect(cards).toHaveCount(ROADS.length);
  expect(ROADS).toHaveLength(9);
  for (const [index, road] of ROADS.entries()) {
    const card = cards.nth(index);
    await expect(card).toHaveAttribute("href", `#/moto/${road.id}`);
    await expect(card).toContainText(`${road.ref} · ${road.region}`);
    await expect(card).toContainText(road.title);
    const text = (await card.locator(".route-card__facts").textContent()) ?? "";
    const match = /^(\d+) km · (\d+) casas? a caminho$/.exec(text.trim());
    expect(match, text).not.toBeNull();
    expect(Number(match?.[1])).toBe(road.km);
    const found = corridor(roadPath(road), 5);
    const count = Number(match?.[2]);
    expect(count).toBeGreaterThanOrEqual(found.sure.length);
    expect(count).toBeLessThanOrEqual(found.sure.length + found.edge.size);
  }
});

test("a riding road on the Moto screen opens its page", async ({ page }) => {
  await openApp(page, "#/moto");
  const road = ROADS[0];
  if (!road) throw new Error("No roads");
  await page.locator(".routes .route-card").first().click();
  await expect(page).toHaveURL(new RegExp(`#/moto/${road.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: road.title })).toBeVisible();
});
