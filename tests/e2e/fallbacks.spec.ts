import { PLACES } from "./guide-data.ts";
import { expect, isPhone, openApp, test } from "./support/app.ts";

// What the guide does on a device that cannot do everything: no WebGL for the map, or already
// installed on an iPhone's home screen.

test.describe("a browser that cannot draw the map", () => {
  // MapLibre reports the missing WebGL on the console; that is the situation under test.
  test.use({ allowPageErrors: true });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(
        this: HTMLCanvasElement,
        kind: string,
        ...rest: unknown[]
      ) {
        if (kind.startsWith("webgl") || kind === "experimental-webgl") return null;
        return (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof original;
    });
  });

  test("says the map is unavailable and keeps the list working", async ({ page }) => {
    await openApp(page);
    await expect(page.locator(".results__count b")).toHaveText(String(PLACES.length));
    if (isPhone(page)) await page.getByRole("button", { name: /^Mapa/ }).click();
    await expect(page.locator(".map__failed")).toContainText("O mapa não está disponível");
    // No map controls are offered for a map that is not there.
    await expect(page.getByRole("button", { name: "Aproximar" })).toHaveCount(0);
    if (isPhone(page)) await page.getByRole("button", { name: "Lista", exact: true }).click();

    await page.getByLabel("Procurar casa, terra ou prato").fill("francesinha");
    await expect(page.locator(".results .row").first()).toBeVisible();
    await page.locator(".results .row__main").first().click();
    await expect(page.locator(".detail h1")).toBeVisible();
    await expect(
      page
        .locator(".detail")
        .getByRole("link", { name: /Google Maps/ })
        .first(),
    ).toHaveAttribute("href", /google\.[a-z.]+\/maps|maps\.google|goo\.gl/);
  });

  test("routes and the ride planner still open", async ({ page }) => {
    for (const hash of ["#/rotas/douro", "#/moto", "#/guardados"]) {
      await openApp(page, hash);
      await expect(page.locator(".panel__scroll h1").first(), hash).toBeVisible();
    }
  });
});

test.describe("opened from an iPhone's home screen", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  });

  test("does not ask to be installed again", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    });
    await openApp(page);
    await expect(page.locator(".results .row").first()).toBeVisible();
    await expect(page.getByLabel("Instalar o guia")).toHaveCount(0);
    await page.goto("/#/sobre");
    await expect(page.getByText("Já estás a usar o guia instalado")).toBeVisible();
  });
});
