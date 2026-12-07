import { expect, isPhone, nav, openApp, test } from "./support/app.ts";
import { expectHash, PLACES, REGIONS } from "./support/guide.ts";

const sections = [
  { label: "Explorar", hash: "#/", heading: "Comer bem e barato, de Coimbra para cima." },
  { label: "Rotas", hash: "#/rotas", heading: "Comer pelo caminho" },
  { label: "Moto", hash: "#/moto", heading: "Almoço a caminho" },
  { label: "Guardados", hash: "#/guardados", heading: "As tuas casas" },
  { label: "Sobre", hash: "#/sobre", heading: "Como é feito este guia" },
] as const;

test("all five section links work in the desktop header or phone tab bar with aria-current", async ({
  page,
}) => {
  await openApp(page);
  for (const section of sections) {
    const link = nav(page).getByRole("link", { name: section.label, exact: true });
    await link.click();
    await expectHash(page, section.hash);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: section.heading, exact: true })).toBeVisible();
    for (const other of sections) {
      if (other.label !== section.label) {
        await expect(
          nav(page).getByRole("link", { name: other.label, exact: true }),
        ).not.toHaveAttribute("aria-current", "page");
      }
    }
  }
});

test("the brand link returns to the guide start", async ({ page }) => {
  await openApp(page, "#/sobre");
  const brand = page.getByRole("link", { name: "Tascas do Norte — início" });
  await expect(brand).toHaveAttribute("href", "#/");
  await brand.click();
  await expectHash(page, "#/");
  await expect(
    page.getByRole("heading", { name: "Comer bem e barato, de Coimbra para cima." }),
  ).toBeVisible();
});

test("theme toggle switches dark and light and persists the explicit choice after reload", async ({
  page,
}) => {
  await openApp(page);
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "light");
  const toDark = page.getByRole("button", { name: "Mudar para tema escuro" });
  await toDark.click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Mudar para tema claro" })).toBeVisible();
  await page.reload();
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Mudar para tema claro" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
  await expect(root).toHaveAttribute("data-theme", "light");
});

test("the guide opens in the light theme even on a device set to dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openApp(page);
  const root = page.locator("html");
  const barColour = page.locator('meta[name="theme-color"]');
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(barColour).toHaveAttribute("content", "#ffffff");

  // Dark is still one tap away, and the browser's bars follow the page.
  await page.getByRole("button", { name: "Mudar para tema escuro" }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(barColour).toHaveAttribute("content", "#101214");
});

test("a visitor who had an older dark or automatic theme stored gets reset to light once", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    if (!window.localStorage.getItem("tascas-do-norte:v1")) {
      window.localStorage.setItem(
        "tascas-do-norte:v1",
        JSON.stringify({ route: [], saved: [], visited: [], theme: "dark" }),
      );
    }
  });
  await openApp(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  // Switching back to dark after migration persists normally across reloads.
  await page.getByRole("button", { name: "Mudar para tema escuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("install invitation dismisses and the About install button consumes the browser prompt", async ({
  page,
}) => {
  const dispatchPrompt = async (): Promise<void> => {
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(event, {
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(event);
    });
  };
  await openApp(page);
  await dispatchPrompt();
  const note = page.getByRole("complementary", { name: "Instalar o guia" });
  await expect(note).toBeVisible();
  await expect(note).toContainText("Leva o guia no telemóvel. Funciona sem rede.");
  await expect(note.getByRole("button", { name: "Instalar", exact: true })).toBeVisible();
  // The invitation sits under the search bar: it never pushes the search down the screen.
  const searchBox = await page.locator(".filters").boundingBox();
  const noteBox = await note.boundingBox();
  expect(searchBox && noteBox && noteBox.y >= searchBox.y + searchBox.height).toBe(true);
  await note.getByRole("button", { name: "Fechar convite para instalar" }).click();
  await expect(note).toHaveCount(0);
  await openApp(page, "#/sobre");
  await dispatchPrompt();
  const install = page.getByRole("button", { name: "Instalar neste dispositivo" });
  await expect(install).toBeVisible();
  await install.click();
  await expect(install).toHaveCount(0);
});

test("each main screen has a useful document title", async ({ page }) => {
  const titles = [
    ["#/", "Tascas do Norte — comer bem e barato, de Coimbra para cima"],
    ["#/rotas", "Rotas — Tascas do Norte"],
    ["#/moto", "Moto: almoço a caminho — Tascas do Norte"],
    ["#/guardados", "Guardados — Tascas do Norte"],
    ["#/sobre", "Sobre — Tascas do Norte"],
    ["#/sugerir", "Sugerir uma casa — Tascas do Norte"],
    ["#/casa/casa-que-nao-existe", "Casa não encontrada — Tascas do Norte"],
  ] as const;
  for (const [hash, title] of titles) {
    await openApp(page, hash);
    await expect(page).toHaveTitle(title);
  }
});

test("browser back and forward traverse section navigation", async ({ page }) => {
  await openApp(page);
  await nav(page).getByRole("link", { name: "Rotas", exact: true }).click();
  await expectHash(page, "#/rotas");
  await nav(page).getByRole("link", { name: "Moto", exact: true }).click();
  await expectHash(page, "#/moto");
  await page.goBack();
  await expectHash(page, "#/rotas");
  await expect(page.getByRole("heading", { name: "Comer pelo caminho" })).toBeVisible();
  await page.goBack();
  await expectHash(page, "#/");
  await page.goForward();
  await expectHash(page, "#/rotas");
  await page.goForward();
  await expectHash(page, "#/moto");
  await expect(page.getByRole("heading", { name: "Almoço a caminho" })).toBeVisible();
});

test("unknown and malformed hashes render a sensible screen without crashing", async ({ page }) => {
  const cases = [
    ["#/casa/not-a-real-house", "Esta casa já não está no guia."],
    ["#/rotas/not-a-real-route", "Rota não encontrada."],
    ["#/moto/not-a-real-road", "Estrada não encontrada."],
    ["#/desconhecido", "Comer bem e barato, de Coimbra para cima."],
    ["#/casa/BAD!", "Comer bem e barato, de Coimbra para cima."],
    ["#/rotas/minha?s=bad!", "Ainda não tens paragens."],
    ["#/moto?de=not-a-point", "Almoço a caminho"],
  ] as const;
  for (const [hash, text] of cases) {
    await openApp(page, hash);
    await expect(
      page.getByText(text, { exact: text !== "Almoço a caminho" }).first(),
    ).toBeVisible();
    await expect(page.locator(".app")).toBeVisible();
  }
});

test("About internal links open the suggestion screen and every region filter", async ({
  page,
}) => {
  await openApp(page, "#/sobre");
  await page.getByRole("link", { name: "sugerir uma que falte", exact: true }).click();
  await expectHash(page, "#/sugerir");
  await expect(page.getByRole("heading", { name: "Sugerir uma casa" })).toBeVisible();
  for (const region of REGIONS) {
    await openApp(page, "#/sobre");
    const link = page.locator(".regions").getByRole("link", { name: region, exact: true });
    const hash = `#/?${new URLSearchParams({ r: region }).toString()}`;
    await expect(link).toHaveAttribute("href", hash);
    await link.click();
    await expectHash(page, hash);
    await expect(page.getByRole("combobox", { name: "Região", exact: true })).toHaveValue(region);
  }
});

test("About external sources use https, a new tab and noopener", async ({ page }) => {
  await openApp(page, "#/sobre");
  const links = page.locator(".prose a[href^='https://']");
  await expect(links).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) {
    const link = links.nth(i);
    await expect(link).toHaveAttribute("href", /^https:\/\//);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  }
});

test("Tab reaches the main controls and the focused search and filter controls are visible", async ({
  page,
}) => {
  await openApp(page);
  const brand = page.getByRole("link", { name: "Tascas do Norte — início" });
  await expect(brand).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(brand).toBeFocused();
  const search = page.getByRole("searchbox", { name: "Procurar casa, terra ou prato" });
  for (
    let i = 0;
    i < 24 && !(await search.evaluate((el) => el === document.activeElement));
    i += 1
  ) {
    await page.keyboard.press("Tab");
    const active = page.locator(":focus");
    await expect(active).toBeVisible();
  }
  await expect(search).toBeFocused();
  await expect(page.locator(".search")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  const filters = page.getByRole("button", { name: /^Filtros/ });
  await expect(filters).toBeFocused();
  await expect(filters).toHaveCSS("outline-style", "solid");
  if (isPhone(page)) await expect(nav(page)).toBeVisible();
});

test("the guide has the advertised number of houses on the first screen", async ({ page }) => {
  await openApp(page);
  await expect(page.locator(".stats li").first()).toHaveText(`${PLACES.length} casas`);
});
