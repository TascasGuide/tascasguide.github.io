import { applyFilters, DEFAULT_FILTERS } from "../../src/domain/filter.ts";
import { PLACE_TYPES, TYPE_LABEL, TYPE_SHORT } from "../../src/domain/schema.ts";
import { expect, isPhone, nav, openApp, test } from "./support/app.ts";
import {
  expectHash,
  formatCount,
  openFilters,
  PLACES,
  place,
  resultRows,
  rowNamed,
  showMap,
} from "./support/guide.ts";

const ALL = PLACES.length;

function expected(
  filters: Parameters<typeof applyFilters>[1],
  origin?: { lat: number; lon: number },
) {
  return applyFilters(PLACES, filters, { origin: origin ?? null });
}

async function expectResultCount(count: number, page: Parameters<typeof openApp>[0]) {
  await expect(page.locator(".results__count")).toHaveText(
    new RegExp(`${formatCount(count)} ${count === 1 ? "casa" : "casas"}`),
  );
}

test("Explore lists every house with the hero, statistics and result count", async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle("Tascas Guide — comer bem e barato, de Coimbra para cima");
  await expect(
    page.getByRole("heading", { name: "Comer bem e barato, de Coimbra para cima." }),
  ).toBeVisible();
  const stats = page.locator(".stats li");
  await expect(stats).toHaveCount(3);
  await expect(stats.nth(0)).toHaveText(`${ALL} casas`);
  await expect(stats.nth(1)).toHaveText(/^\d+ terras$/);
  await expect(stats.nth(2)).toHaveText(/^\d+ regiões$/);
  await expectResultCount(ALL, page);
  await expect(resultRows(page)).toHaveCount(ALL);
  const first = place("adega-rio-douro-casa-piedade-porto");
  const row = rowNamed(page, first.name);
  await expect(row.locator(".row__main")).toHaveAttribute("href", `#/casa/${first.id}`);
  await expect(row).toContainText(first.city);
  await expect(row).toContainText(TYPE_LABEL[first.type]);
  await expect(row).toContainText(first.dishes.join(", "));
  await expect(row.locator(".row__save")).toHaveAttribute("aria-label", `Guardar ${first.name}`);
  await expect(nav(page).getByRole("link")).toHaveCount(5);
});

test("Explore searches names, towns and dishes without accents and clears the query", async ({
  page,
}) => {
  await openApp(page);
  const search = page.getByRole("searchbox", { name: "Procurar casa, terra ou prato" });
  await search.fill("braganca");
  const braganca = expected({ ...DEFAULT_FILTERS, q: "braganca" });
  await expectResultCount(braganca.length, page);
  await expect(resultRows(page)).toHaveCount(braganca.length);
  await expectHash(page, "#/?q=braganca");
  await expect(search).toHaveValue("braganca");

  await page.getByRole("button", { name: "Limpar pesquisa" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expectResultCount(ALL, page);

  await search.fill("bifana");
  const bifana = expected({ ...DEFAULT_FILTERS, q: "bifana" });
  await expectResultCount(bifana.length, page);
  await expect(resultRows(page)).toHaveCount(bifana.length);
  await search.evaluate((input) => input.blur());
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
});

test("Explore every type chip filters, combines and returns to Todas", async ({ page }) => {
  await openApp(page);
  const group = page.getByRole("group", { name: "Tipo de casa" });
  for (const type of PLACE_TYPES) {
    const chip = group.getByRole("button", { name: new RegExp(`^${TYPE_SHORT[type]}`) });
    await chip.click();
    const matches = expected({ ...DEFAULT_FILTERS, types: [type] });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expectResultCount(matches.length, page);
    await expect(resultRows(page)).toHaveCount(matches.length);
    await expectHash(page, `#/?t=${type}`);
    if (matches.length > 0) await expect(resultRows(page).first()).toContainText(TYPE_LABEL[type]);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
  }

  await group.getByRole("button", { name: /^Tascas/ }).click();
  await group.getByRole("button", { name: /^Peixe/ }).click();
  const combined = expected({ ...DEFAULT_FILTERS, types: ["tasca", "peixe"] });
  await expectResultCount(combined.length, page);
  await expectHash(page, "#/?t=tasca%2Cpeixe");
  await group.getByRole("button", { name: /^Todas/ }).click();
  await expectResultCount(ALL, page);
  await expectHash(page, "#/");
});

test("Explore region, price, rating and special filters update results and chips", async ({
  page,
}) => {
  await openApp(page);
  await openFilters(page);
  const region = page.getByRole("combobox", { name: "Região", exact: true });
  await region.selectOption("Braga");
  let matches = expected({ ...DEFAULT_FILTERS, region: "Braga" });
  await expectResultCount(matches.length, page);
  await expectHash(page, "#/?r=Braga");

  const prices = page.getByRole("group", { name: "Preço por pessoa" });
  await expect(prices.getByRole("button")).toHaveCount(2);
  const chipName = {
    1: "Barato: cerca de até 12 euros por pessoa",
    2: "Médio: cerca de 12 a 25 euros por pessoa",
  } as const;
  await expect(prices.getByRole("button", { name: chipName[1] })).toHaveText(/^€\s*≈ até 12\s€$/);
  await expect(prices.getByRole("button", { name: chipName[2] })).toHaveText(/^€€\s*≈ 12–25\s€$/);
  for (const price of [1, 2] as const) {
    const chip = prices.getByRole("button", { name: chipName[price], exact: true });
    await chip.click();
    matches = expected({ ...DEFAULT_FILTERS, region: "Braga", prices: [price] });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expectResultCount(matches.length, page);
    await expectHash(page, `#/?r=Braga&p=${price}`);
    await chip.click();
  }

  await page.getByLabel("Nota 4,5 ou mais").check();
  matches = expected({ ...DEFAULT_FILTERS, region: "Braga", minRating: 4.5 });
  await expectResultCount(matches.length, page);
  await expectHash(page, "#/?r=Braga&m=4.5");
  await page.getByLabel("Experiências diferentes").check();
  matches = expected({ ...DEFAULT_FILTERS, region: "Braga", minRating: 4.5, special: true });
  await expectResultCount(matches.length, page);
  await expectHash(page, "#/?r=Braga&x=1&m=4.5");
  await expect(page.locator(".more__n")).toHaveText("3");

  await prices.getByRole("button", { name: chipName[2], exact: true }).click();
  await expect(page.locator(".more__n")).toHaveText("4");
  await page.getByRole("button", { name: "Limpar filtros", exact: true }).click();
  await expectResultCount(ALL, page);
  await expect(page.getByRole("combobox", { name: "Região", exact: true })).toHaveValue("");
  await expect(page.getByLabel("Nota 4,5 ou mais")).not.toBeChecked();
  await expect(page.getByLabel("Experiências diferentes")).not.toBeChecked();
  await expectHash(page, "#/");
});

test("Explore sort options order the visible houses", async ({ page }) => {
  await openApp(page);
  const sort = page.getByLabel("Ordenar por");
  for (const key of ["name", "price", "recommended"] as const) {
    await sort.selectOption(key);
    const ordered = expected({ ...DEFAULT_FILTERS, sort: key });
    const first = ordered[0];
    if (!first) throw new Error(`No expected first result for ${key}`);
    await expect(sort).toHaveValue(key);
    await expect(resultRows(page).first().locator(".row__main")).toHaveAttribute(
      "href",
      `#/casa/${first.id}`,
    );
    if (key === "name") {
      const names = await resultRows(page).locator(".row__name").allTextContents();
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "pt")));
    }
  }
  await expectHash(page, "#/");
});

test("Explore near me grants geolocation, sorts by distance and shows distances", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"], { origin: "http://localhost:8080" });
  await context.setGeolocation({ latitude: 41.149, longitude: -8.61 });
  await openApp(page);
  const sort = page.getByLabel("Ordenar por");
  await page.getByRole("button", { name: /Perto de mim/ }).click();
  const near = expected({ ...DEFAULT_FILTERS, sort: "near" }, { lat: 41.149, lon: -8.61 });
  const first = near[0];
  if (!first) throw new Error("No nearest house");
  await expect(sort).toHaveValue("near");
  await expect(resultRows(page).first().locator(".row__main")).toHaveAttribute(
    "href",
    `#/casa/${first.id}`,
  );
  await expect(resultRows(page).first().locator(".row__meta")).toContainText("a ");
  await expect(resultRows(page).first().locator(".row__meta")).toContainText(/m|km/);
  await expectHash(page, "#/?s=near");
  await sort.selectOption("recommended");
  await expectHash(page, "#/");
  await sort.selectOption("near");
  await expect(sort).toHaveValue("near");
  await expectHash(page, "#/?s=near");
  await showMap(page);
  await expect(page.locator(".here")).toHaveAttribute("title", "Estás aqui");
});

test("Explore near me explains a denied geolocation permission without changing the sort", async ({
  page,
}) => {
  // Deterministically invoke the browser's permission-denied callback, rather than waiting for a prompt.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.({
            code: 1,
            message: "Permission denied",
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        },
      },
    });
  });
  await openApp(page);
  await page.getByRole("button", { name: /Perto de mim/ }).click();
  await expect(page.getByRole("status")).toContainText("Sem permissão para usar a localização.");
  await expect(page.getByLabel("Ordenar por")).toHaveValue("recommended");
  await expectHash(page, "#/");
});

test("Explore empty results explain the problem, link to suggestions and reset", async ({
  page,
}) => {
  await openApp(page);
  await page
    .getByRole("searchbox", { name: "Procurar casa, terra ou prato" })
    .fill("zzzz-no-such-house");
  await expect(page.getByText("Nada por aqui.", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Nenhuma casa corresponde a esta combinação", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir uma casa ao acaso" })).toBeDisabled();
  await page.getByRole("link", { name: "Sugerir «zzzz-no-such-house»", exact: true }).click();
  await expectHash(page, "#/sugerir?q=zzzz-no-such-house");
  await expect(page.getByRole("heading", { name: "Sugerir uma casa" })).toBeVisible();
  await expect(page.getByLabel("Nome da casa")).toHaveValue("zzzz-no-such-house");
  await openApp(page, "#/?q=zzzz-no-such-house");
  await page.getByRole("button", { name: "Ver todas as casas" }).click();
  await expectResultCount(ALL, page);
  await expectHash(page, "#/");
});

test("Explore filters survive reload and browser back and forward", async ({ page }) => {
  await openApp(page, "#/?q=Braga&t=regional&s=name");
  const search = page.getByRole("searchbox", { name: "Procurar casa, terra ou prato" });
  await expect(search).toHaveValue("Braga");
  await expect(page.getByLabel("Ordenar por")).toHaveValue("name");
  await expect(
    page.getByRole("group", { name: "Tipo de casa" }).getByRole("button", { name: /^Regional/ }),
  ).toHaveAttribute("aria-pressed", "true");
  const before = await resultRows(page).first().locator(".row__main").getAttribute("href");
  if (!before) throw new Error("Filtered result has no link");
  await page.reload();
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
  await expect(search).toHaveValue("Braga");
  await expect(resultRows(page).first().locator(".row__main")).toHaveAttribute("href", before);
  await resultRows(page).first().locator(".row__main").click();
  await expect(page.locator(".detail")).toBeVisible();
  await page.goBack();
  await expectHash(page, "#/?q=Braga&t=regional&s=name");
  await expect(search).toHaveValue("Braga");
  await page.goForward();
  await expectHash(page, before);
  await expect(page.locator(".detail")).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue("Braga");
});

test("Explore hero shortcuts open routes and the motorcycle planner", async ({ page }) => {
  await openApp(page);
  await page.getByRole("link", { name: /6 rotas prontas/ }).click();
  await expectHash(page, "#/rotas");
  await expect(page.getByRole("heading", { name: "Comer pelo caminho" })).toBeVisible();
  await page.goBack();
  await expectHash(page, "#/");
  await page.getByRole("link", { name: /^De moto/ }).click();
  await expectHash(page, "#/moto");
  await expect(page.getByRole("heading", { name: "Almoço a caminho" })).toBeVisible();
});

test("Explore surprise opens a house from the current results", async ({ page }) => {
  await openApp(page);
  await page
    .getByRole("searchbox", { name: "Procurar casa, terra ou prato" })
    .fill("Zé Manel dos Ossos");
  await expect(resultRows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Abrir uma casa ao acaso" }).click();
  await expectHash(page, "#/casa/ze-manel-dos-ossos-coimbra");
  await expect(
    page.getByRole("heading", { name: "Zé Manel dos Ossos", exact: true }),
  ).toBeVisible();
});

test("Explore map pins match filtered results and a pin opens its card and house", async ({
  page,
}) => {
  await openApp(page, "#/?q=Braga&s=name");
  await showMap(page);
  const matches = expected({ ...DEFAULT_FILTERS, q: "Braga", sort: "name" });
  const pins = page.locator(".map .pin-wrap");
  await expect(pins).toHaveCount(matches.length);
  const pinNames = await pins.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("aria-label")),
  );
  expect(pinNames).toEqual(matches.map((entry) => entry.name));
  // Houses in the same street share a spot at this zoom, and the pin underneath cannot be
  // pressed until the map is zoomed in. Press one that is on top.
  const onTop = await pins.evaluateAll((nodes) =>
    nodes
      .filter((node) => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return hit?.closest(".pin-wrap") === node;
      })
      .map((node) => node.getAttribute("aria-label")),
  );
  const first = matches.find((entry) => onTop.includes(entry.name));
  if (!first) throw new Error("No filtered pin can be pressed");
  const pin = pins.filter({ hasText: first.name }).first();
  await pin.click();
  if (isPhone(page)) {
    await expect(page.locator(".map-card")).toBeVisible();
    await expect(page.locator(".map-card")).toContainText(first.name);
    await expect(page.locator(".map-card")).toContainText("Ver ficha");
    await page.locator(".map-card__main").click();
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
  }
  await expectHash(page, `#/casa/${first.id}`);
  await expect(page.locator(".detail")).toBeVisible();
  await expect(page.locator(".detail")).toContainText(first.name);
});

test("a single visible map pin opens its phone card and Ver ficha opens the house", async ({
  page,
}) => {
  await openApp(page, "#/?q=A%20Adega%20Mirandela&s=name");
  await showMap(page);
  const matches = expected({ ...DEFAULT_FILTERS, q: "A Adega Mirandela", sort: "name" });
  expect(matches).toHaveLength(1);
  const first = matches[0];
  if (!first) throw new Error("No single pin");
  const pin = page.getByRole("button", { name: first.name, exact: true });
  await expect(pin).toBeVisible();
  await pin.click();
  if (isPhone(page)) {
    await expect(page.locator(".map-card")).toBeVisible();
    await expect(page.locator(".map-card")).toContainText("Ver ficha");
    await page.locator(".map-card__main").click();
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
  }
  await expectHash(page, `#/casa/${first.id}`);
  await expect(page.locator(".detail")).toBeVisible();
  await expect(page.locator(".detail h1")).toHaveText(first.name);
});

test("Explore map controls zoom, fit, follow the visible map and locate the user", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"], { origin: "http://localhost:8080" });
  await context.setGeolocation({ latitude: 41.55, longitude: -8.42 });
  await openApp(page);
  await showMap(page);
  const canvas = page.locator(".map__canvas");
  await expect(canvas).toHaveAttribute("data-zoom", /far|mid|near/);
  const initialZoom = await canvas.getAttribute("data-zoom");
  const zoomIn = page.getByRole("button", { name: "Aproximar", exact: true });
  const zoomOut = page.getByRole("button", { name: "Afastar", exact: true });
  for (let i = 0; i < 4; i += 1) await zoomIn.click();
  await expect.poll(() => canvas.getAttribute("data-zoom")).not.toBe(initialZoom);
  for (let i = 0; i < 4; i += 1) await zoomOut.click();
  await expect.poll(() => canvas.getAttribute("data-zoom")).toBe(initialZoom);
  await zoomIn.click();
  await page.getByRole("button", { name: "Enquadrar todas as casas listadas" }).click();
  await expect.poll(() => canvas.getAttribute("data-zoom")).toBe(initialZoom);

  const follow = page.getByLabel("Listar só o que está no mapa");
  await follow.check();
  await expect(follow).toBeChecked();
  await expect(page.locator(".results__count")).toContainText("nesta zona do mapa");
  await follow.uncheck();
  await expect(page.locator(".results__count")).not.toContainText("nesta zona do mapa");
  await page.getByRole("button", { name: "Mostrar onde estou" }).click();
  await expect(page.locator(".here")).toHaveAttribute("title", "Estás aqui");
});

test("Explore phone Mapa and Lista toggle switches the visible pane", async ({ page }) => {
  await openApp(page);
  const toggle = page.locator(".map-toggle");
  if (isPhone(page)) {
    await expect(page.locator(".map")).not.toBeVisible();
    await expect(toggle).toContainText("Mapa");
    await expect(toggle.locator("sup")).toHaveText(String(ALL));
    await toggle.click();
    await expect(page.locator(".map")).toBeVisible();
    await expect(page.locator(".panel")).not.toBeVisible();
    await expect(toggle).toHaveText("Lista");
    await toggle.click();
    await expect(page.locator(".map")).not.toBeVisible();
    await expect(page.locator(".panel")).toBeVisible();
    await expect(toggle).toContainText("Mapa");
  } else {
    await expect(page.locator(".map")).toBeVisible();
    await expect(toggle).not.toBeVisible();
  }
});

test("Explore 'Abertas hoje' keeps only houses without a rest day today", async ({ page }) => {
  await openApp(page);
  const toggle = page.getByRole("button", { name: "Abertas hoje", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  const open = expected({ ...DEFAULT_FILTERS, openToday: true });
  expect(open.length).toBeGreaterThan(0);
  expect(open.length).toBeLessThan(ALL);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expectResultCount(open.length, page);
  await expectHash(page, "#/?o=1");
  await expect(page.locator(".row__rest")).toHaveCount(0);

  await page.getByRole("button", { name: "Limpar filtros", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expectResultCount(ALL, page);
  await expectHash(page, "#/");
});
