import { expect, nav, openApp, test } from "./support/app.ts";
import { expectHash, openHouse, PLACES, place, resultRows, rowNamed } from "./support/guide.ts";

test("Saved empty states explain both lists and Explorar casas returns to Explore", async ({
  page,
}) => {
  await openApp(page, "#/guardados");
  await expect(page).toHaveTitle("Guardados — Tascas do Norte");
  await expect(page.getByRole("heading", { name: "As tuas casas" })).toBeVisible();
  await expect(page.locator(".progress")).toHaveAttribute(
    "aria-label",
    `Já foste a 0 de ${PLACES.length} casas`,
  );
  const want = page.getByRole("tab", { name: /Quero ir/ });
  const been = page.getByRole("tab", { name: /Já fui/ });
  await expect(want).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Ainda não guardaste nenhuma casa.", { exact: true })).toBeVisible();
  await been.click();
  await expect(been).toHaveAttribute("aria-selected", "true");
  await expect(want).toHaveAttribute("aria-selected", "false");
  await expect(page.getByText("Ainda sem visitas.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Explorar casas" }).click();
  await expectHash(page, "#/");
  await expect(resultRows(page)).toHaveCount(PLACES.length);
});

test("saving from an Explore row updates the counter, toast, Saved list and localStorage", async ({
  page,
}) => {
  const p = place("adega-rio-douro-casa-piedade-porto");
  await openApp(page);
  const save = rowNamed(page, p.name).getByRole("button");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  const savedNav = nav(page).getByRole("link", { name: /Guardados/ });
  await expect(savedNav.locator("sup")).toHaveText("1");
  await expect(page.getByRole("status")).toContainText("Guardada em Quero ir.");
  await page.getByRole("button", { name: "Ver guardados" }).click();
  await expectHash(page, "#/guardados");
  await expect(rowNamed(page, p.name)).toBeVisible();
  await expect(page.getByRole("tab", { name: /Quero ir/ })).toContainText("1");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem("tascas-do-norte:v1");
        return raw ? (JSON.parse(raw) as { saved?: string[] }).saved : [];
      }),
    )
    .toEqual([p.id]);
  await page.reload();
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
  await expect(rowNamed(page, p.name)).toBeVisible();
  await rowNamed(page, p.name).getByRole("button").click();
  await expect(page.getByText("Ainda não guardaste nenhuma casa.", { exact: true })).toBeVisible();
  await expect(savedNav.locator("sup")).toHaveCount(0);
});

test("saving and marking visited from the ficha persist and show the visited mark", async ({
  page,
}) => {
  const p = place("casa-dos-presuntos-xico-porto");
  await openHouse(page, p.id);
  await page.getByRole("button", { name: "Quero ir", exact: true }).click();
  await page.getByRole("button", { name: "Já fui", exact: true }).click();
  await nav(page)
    .getByRole("link", { name: /Guardados/ })
    .click();
  await expectHash(page, "#/guardados");
  await expect(rowNamed(page, p.name)).toBeVisible();
  await page.getByRole("tab", { name: /Já fui/ }).click();
  await expect(rowNamed(page, p.name)).toBeVisible();
  await expect(rowNamed(page, p.name).locator(".row__visited")).toBeVisible();
  await expect(page.locator(".progress")).toHaveAttribute(
    "aria-label",
    `Já foste a 1 de ${PLACES.length} casas`,
  );
  await page.reload();
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
  await expect(rowNamed(page, p.name)).toBeVisible();
  await openHouse(page, p.id);
  const save = page.getByRole("button", { name: "Quero ir", exact: true });
  const visited = page.getByRole("button", { name: "Já fui", exact: true });
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await expect(visited).toHaveAttribute("aria-pressed", "true");
  await save.click();
  await visited.click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await expect(visited).toHaveAttribute("aria-pressed", "false");
});

test("two saved houses can be sent to A minha rota", async ({ page }) => {
  const first = place("adega-rio-douro-casa-piedade-porto");
  const second = place("casa-dos-presuntos-xico-porto");
  await openApp(page);
  await rowNamed(page, first.name)
    .getByRole("button", { name: `Guardar ${first.name}` })
    .click();
  await rowNamed(page, second.name)
    .getByRole("button", { name: `Guardar ${second.name}` })
    .click();
  await nav(page)
    .getByRole("link", { name: /Guardados/ })
    .click();
  await expect(page.getByRole("button", { name: "Fazer uma rota com 2 casas" })).toBeVisible();
  await page.getByRole("button", { name: "Fazer uma rota com 2 casas" }).click();
  await expectHash(page, "#/rotas/minha");
  await expect(page).toHaveTitle("A minha rota — Tascas do Norte");
  await expect(page.getByRole("heading", { name: "A minha rota" })).toBeVisible();
});
