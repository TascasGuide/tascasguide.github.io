import { ROUTE_BY_ID } from "../../src/data/routes.ts";
import { groupMessage, whatsAppUrl } from "../../src/domain/moto.ts";
import { mapsDirectionsToUrl, mapsSearchUrl } from "../../src/domain/route.ts";
import { PLACES } from "./guide-data.ts";
import { expect, isPhone, nav, openApp, test } from "./support/app.ts";
import {
  detail,
  expectedPriceLabel,
  expectedType,
  expectedWhere,
  expectHash,
  formatCount,
  formatRating,
  monthLabel,
  openHouse,
  place,
  road,
  priceText,
  resultRows,
  rowNamed,
} from "./support/guide.ts";

test("house ficha shows every fact, menu item, address and source link", async ({ page }) => {
  const p = place("restaurante-ze-nabeiro-sabugal");
  await openHouse(page, p.id);
  await expect(page).toHaveTitle(`${p.name}, ${p.city} — Tascas do Norte`);
  await expect(detail(page).getByRole("heading", { name: p.name, exact: true })).toBeVisible();
  await expect(detail(page).locator(".overline")).toHaveText(expectedType(p));
  await expect(detail(page).locator(".detail__where")).toHaveText(expectedWhere(p));
  await expect(detail(page).locator(".detail__address")).toHaveText(p.address ?? "");
  const facts = detail(page).locator(".facts");
  await expect(facts.locator("dt").first()).toHaveText("Nota");
  await expect(facts).toContainText(formatRating(p.rating ?? 0));
  await expect(facts).toContainText(`${formatCount(p.reviews ?? 0)} críticas no Google`);
  await expect(facts).toContainText("Preço");
  await expect(facts).toContainText(priceText(p));
  await expect(facts).toContainText(expectedPriceLabel(p));
  await expect(facts).toContainText("Verificada");
  await expect(facts).toContainText(monthLabel(p.checked));
  await expect(detail(page).locator(".detail__note")).toHaveText(p.note);
  const dishes = detail(page).locator(".menu li");
  await expect(dishes).toHaveCount(p.dishes.length);
  for (const dish of p.dishes) await expect(dishes.filter({ hasText: dish })).toHaveCount(1);
  const sources = detail(page).locator(".sources a");
  await expect(sources).toHaveCount(p.sources?.length ?? 0);
  for (const [index, url] of (p.sources ?? []).entries()) {
    const source = sources.nth(index);
    await expect(source).toHaveAttribute("href", url);
    await expect(source).toHaveAttribute("target", "_blank");
    await expect(source).toHaveAttribute("rel", /noopener/);
  }
});

test("house ficha shows unrated, special, cash, booking and approximate-location states", async ({
  page,
}) => {
  const unrated = place("conga-casa-das-bifanas-porto");
  await openHouse(page, unrated.id);
  await expect(detail(page).locator(".facts")).toContainText("sem nota registada");
  await expect(detail(page).locator(".facts")).toContainText("—");
  await expect(detail(page).getByText("Experiência diferente", { exact: true })).toBeVisible();

  const cash = place("casa-bastos-lamego");
  await openHouse(page, cash.id);
  await expect(detail(page).locator(".notices")).toContainText("Só dinheiro.");
  await expect(detail(page).locator(".notices")).toContainText("Localização aproximada.");

  const booking = place("domingos-ambrosio-sabugal");
  await openHouse(page, booking.id);
  await expect(detail(page).locator(".notices")).toContainText("Reserva.");
  await expect(detail(page).locator(".notices")).toContainText("Convém marcar mesa antes de ir.");
});

test("house ficha shows the closing day, a tap-to-call number and the lunch-only notice", async ({
  page,
}) => {
  const lunch = place("a-bateira-aveiro");
  expect(lunch.lunchOnly).toBe(true);
  await openHouse(page, lunch.id);
  const practical = detail(page).locator(".detail__practical");
  await expect(practical).toContainText(`Folga: ${lunch.closedDays}`);
  const dial = `tel:${(lunch.phone ?? "").replace(/\s+/g, "")}`;
  await expect(
    practical.getByRole("link", { name: lunch.phone ?? "", exact: true }),
  ).toHaveAttribute("href", dial);
  const call = detail(page).getByRole("link", { name: `Ligar para ${lunch.name}: ${lunch.phone}` });
  await expect(call).toHaveAttribute("href", dial);
  await expect(call).toHaveText("Ligar");
  await expect(call).not.toHaveAttribute("target", "_blank");
  await expect(detail(page).locator(".notices")).toContainText("Só almoços. Não serve jantares.");

  const everyDay = place("florencio-guimaraes");
  expect(everyDay.closedDays).toBe("Todos os dias");
  await openHouse(page, everyDay.id);
  await expect(detail(page).locator(".detail__practical")).toContainText("Aberto todos os dias");
  await expect(detail(page)).not.toContainText("Só almoços.");

  const noPhone = place("tasca-do-castelo-trancoso");
  await openHouse(page, noPhone.id);
  await expect(detail(page).locator(".detail__practical")).toHaveCount(0);
  await expect(detail(page).getByRole("link", { name: /^Ligar para/ })).toHaveCount(0);
});

test("house ficha external actions have safe, correct Google Maps and WhatsApp links", async ({
  page,
}) => {
  const p = place("restaurante-ze-nabeiro-sabugal");
  await openHouse(page, p.id);
  const maps = detail(page).getByRole("link", { name: "Abrir no Google Maps" });
  const directions = detail(page).getByRole("link", { name: "Direções" });
  const group = detail(page).getByRole("link", { name: "Enviar ao grupo" });
  await expect(maps).toHaveAttribute("href", mapsSearchUrl(p));
  await expect(directions).toHaveAttribute("href", mapsDirectionsToUrl(p));
  const message = groupMessage({
    place: p,
    url: `http://localhost:8080/casa/${p.id}/`,
  });
  await expect(group).toHaveAttribute("href", whatsAppUrl(message));
  for (const link of [maps, directions, group]) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  }
});

test("house ficha save, visited and route toggles update their pressed state and toasts", async ({
  page,
}) => {
  const p = place("conga-casa-das-bifanas-porto");
  await openHouse(page, p.id);
  const save = detail(page).getByRole("button", { name: "Quero ir", exact: true });
  const visited = detail(page).getByRole("button", { name: "Já fui", exact: true });
  const route = detail(page).getByRole("button", { name: /^(Pôr na rota|Na minha rota)$/ });
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toContainText("Guardada em Quero ir.");
  await visited.click();
  await expect(visited).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toContainText("Marcada como visitada");
  await route.click();
  await expect(route).toHaveAttribute("aria-pressed", "true");
  await expect(route).toHaveText("Na minha rota");
  await expect(page.getByRole("status")).toContainText("Adicionada à tua rota (1).");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await visited.click();
  await expect(visited).toHaveAttribute("aria-pressed", "false");
  await route.click();
  await expect(route).toHaveAttribute("aria-pressed", "false");
  await expect(route).toHaveText("Pôr na rota");
});

test("house share button copies the absolute link when the system share sheet is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const target = window as Window & { copiedLink?: string };
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          target.copiedLink = text;
        },
      },
    });
  });
  const p = place("conga-casa-das-bifanas-porto");
  await openHouse(page, p.id);
  await detail(page).getByRole("button", { name: "Partilhar esta casa" }).click();
  await expect(page.getByRole("status")).toContainText("Link copiado.");
  await expect
    .poll(() => page.evaluate(() => (window as Window & { copiedLink?: string }).copiedLink))
    .toBe(`http://localhost:8080/casa/${p.id}/`);
});

test("house share button uses the native share sheet when available", async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as Window & { sharedData?: ShareData };
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        target.sharedData = data;
      },
    });
  });
  const p = place("conga-casa-das-bifanas-porto");
  await openHouse(page, p.id);
  await detail(page).getByRole("button", { name: "Partilhar esta casa" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { sharedData?: ShareData }).sharedData))
    .toEqual({ title: p.name, url: `http://localhost:8080/casa/${p.id}/` });
});

test("house ficha closes with its back button, Escape and browser back", async ({ page }) => {
  const p = place("conga-casa-das-bifanas-porto");
  await openApp(page);
  await rowNamed(page, p.name).locator(".row__main").click();
  await expectHash(page, `#/casa/${p.id}`);
  await detail(page).getByRole("button", { name: "Lista", exact: true }).click();
  await expectHash(page, "#/");
  await expect(resultRows(page)).toHaveCount(PLACES.length);

  await rowNamed(page, p.name).locator(".row__main").click();
  await expect(detail(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expectHash(page, "#/");
  await expect(detail(page)).toHaveCount(0);

  await rowNamed(page, p.name).locator(".row__main").click();
  await expect(detail(page)).toBeVisible();
  await page.goBack();
  await expectHash(page, "#/");
  await expect(detail(page)).toHaveCount(0);
});

test("house ficha phone Ver no mapa opens the map card and can close it", async ({ page }) => {
  const p = place("conga-casa-das-bifanas-porto");
  await openHouse(page, p.id);
  const mapButton = detail(page).getByRole("button", { name: "Ver no mapa" });
  if (isPhone(page)) {
    await expect(mapButton).toBeVisible();
    await mapButton.click();
    await expect(page.locator(".app")).toHaveClass(/is-map/);
    await expect(page.locator(".map-card")).toBeVisible();
    await expect(page.locator(".map-card")).toContainText(p.name);
    await page.locator(".map-card").getByRole("button", { name: "Fechar" }).click();
    await expectHash(page, "#/");
  } else {
    await expect(mapButton).not.toBeVisible();
  }
});

test("house ficha links to every curated route and riding road it belongs to", async ({ page }) => {
  const p = place("conga-casa-das-bifanas-porto");
  const routeIds = ["classico", "porto-a-pe"] as const;
  const ridingRoad = road("n108-porto-regua");
  await openHouse(page, p.id);
  const through = detail(page).locator(".through");
  for (const id of routeIds) {
    const route = ROUTE_BY_ID.get(id);
    if (!route) throw new Error(`Missing test route ${id}`);
    const link = through.getByRole("link", { name: route.title, exact: true });
    await expect(link).toHaveAttribute("href", `#/rotas/${id}`);
  }
  const roadLink = through.getByRole("link", {
    name: `${ridingRoad.ref} ${ridingRoad.title}`,
    exact: true,
  });
  await expect(roadLink).toHaveAttribute("href", "#/moto/n108-porto-regua");
  await through.getByRole("link", { name: "O clássico do Norte", exact: true }).click();
  await expectHash(page, "#/rotas/classico");
  await openHouse(page, p.id);
  await detail(page)
    .locator(".through")
    .getByRole("link", { name: `${ridingRoad.ref} ${ridingRoad.title}`, exact: true })
    .click();
  await expectHash(page, "#/moto/n108-porto-regua");
});

test("house ficha nearby houses are links to their own fichas", async ({ page }) => {
  const p = place("conga-casa-das-bifanas-porto");
  await openHouse(page, p.id);
  const nearby = detail(page).locator(".list--inset .row");
  await expect(nearby).toHaveCount(4);
  const link = nearby.first().locator(".row__main");
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Nearby house has no href");
  await link.click();
  await expectHash(page, href);
  await expect(detail(page)).toBeVisible();
  await expect(detail(page).locator("h1")).not.toHaveText(p.name);
});

test("an unknown house id shows the no-longer-in-the-guide page and both exits work", async ({
  page,
}) => {
  await openApp(page, "#/?q=braga&p=1");
  await openApp(page, "#/casa/casa-que-nao-existe");
  await expect(page.locator(".detail")).toBeVisible();
  await expect(page).toHaveTitle("Casa não encontrada — Tascas do Norte");
  await expect(page.getByText("Esta casa já não está no guia.", { exact: true })).toBeVisible();
  await expect(
    page.getByText("O link pode ser antigo, ou a casa fechou e saiu da lista."),
  ).toBeVisible();
  // The page belongs to no section: no tab is marked as the current one.
  await expect(nav(page).getByRole("link")).toHaveCount(5);
  await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(0);
  const all = page.getByRole("button", { name: "Ver todas as casas" });
  await expect(all).toHaveClass(/btn--primary/);
  await all.click();
  await expectHash(page, "#/");
  await expect(page.locator(".detail")).toHaveCount(0);
  await expect(resultRows(page)).toHaveCount(PLACES.length);
  await expect(nav(page).getByRole("link", { name: /Explorar/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await openHouse(page, "casa-que-nao-existe");
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expectHash(page, "#/");
});

test("house ficha shows the real price range in euros where the audit found one", async ({
  page,
}) => {
  const ranged = PLACES.find(
    (entry) => entry.priceRange && entry.priceRange[0] !== entry.priceRange[1],
  );
  if (!ranged?.priceRange) throw new Error("No house with a price range");
  const [low, high] = ranged.priceRange;
  await openHouse(page, ranged.id);
  const price = detail(page).locator(".facts dd b.is-range");
  await expect(price).toHaveText(new RegExp(`^${low}–${high}\\s€$`));
  await expect(detail(page).locator(".facts")).toContainText("por pessoa, sem vinho");

  const tierOnly = PLACES.find((entry) => !entry.priceRange);
  if (!tierOnly) throw new Error("No house without a price range");
  await openHouse(page, tierOnly.id);
  await expect(detail(page).locator(".facts dd b").nth(1)).toHaveText("€".repeat(tierOnly.price));
  await expect(detail(page).locator(".facts")).toContainText(expectedPriceLabel(tierOnly));

  await openApp(page, `#/?q=${encodeURIComponent(ranged.name)}`);
  const mark = rowNamed(page, ranged.name).locator(".price");
  await expect(mark).toHaveClass(/price--range/);
  await expect(mark).toHaveAttribute("aria-label", `Preço: ${low} a ${high} euros por pessoa`);
  await expect(mark).toHaveText(new RegExp(`^${low}–${high}\\s€$`));
});
