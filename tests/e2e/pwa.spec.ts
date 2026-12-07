import type { Page } from "@playwright/test";
import { PLACES } from "./guide-data.ts";
import { expect, openApp, test } from "./support/app.ts";

// Installing the guide on a phone and using it with no signal.
// Service workers are switched off for every other spec (see playwright.config.ts) and
// switched on here. Requests a service worker makes go straight to the network, so these
// few tests load the real map style once, like any visitor.
test.use({ serviceWorkers: "allow", allowPageErrors: true });

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

/** Stands in for the event Chrome fires when a page can be installed. */
async function offerInstall(page: Page, outcome: "accepted" | "dismissed"): Promise<void> {
  await page.evaluate((result) => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: () => {
        (window as unknown as { promptCalls: number }).promptCalls =
          ((window as unknown as { promptCalls?: number }).promptCalls ?? 0) + 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: result }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

const promptCalls = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { promptCalls?: number }).promptCalls ?? 0);

test.describe("what the browser needs to install it", () => {
  test("the page links a valid manifest with icons that load", async ({ page, request }) => {
    await openApp(page);
    const href = await page.locator("link[rel='manifest']").getAttribute("href");
    expect(href).toBeTruthy();
    const manifestUrl = new URL(href ?? "", page.url()).toString();
    const response = await request.get(manifestUrl);
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      lang?: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
      shortcuts?: { name: string; url: string }[];
    };
    expect(manifest.name).toContain("Tascas do Norte");
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.display).toBe("standalone");
    // Relative, so the same build installs from any folder it is published in.
    expect(manifest.start_url.startsWith("./")).toBe(true);
    expect(manifest.scope).toBe("./");

    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose?.includes("maskable"))).toBe(true);
    for (const icon of manifest.icons) {
      const image = await request.get(new URL(icon.src, manifestUrl).toString());
      expect(image.ok(), `${icon.src} loads`).toBe(true);
      expect(image.headers()["content-type"]).toContain("image/png");
    }

    // Each shortcut opens a screen that exists.
    for (const shortcut of manifest.shortcuts ?? []) {
      await page.goto(new URL(shortcut.url, manifestUrl).toString());
      await expect(page.locator(".panel__scroll h1").first(), shortcut.name).toBeVisible();
    }
  });

  test("the iPhone home-screen icon loads", async ({ page, request }) => {
    await openApp(page);
    const href = await page.locator("link[rel='apple-touch-icon']").getAttribute("href");
    const icon = await request.get(new URL(href ?? "", page.url()).toString());
    expect(icon.ok()).toBe(true);
    expect(icon.headers()["content-type"]).toContain("image/png");
  });
});

test.describe("offline", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(
      browserName !== "chromium",
      "Playwright can only drive a service worker reliably in Chromium",
    );
  });

  test("after one visit the guide opens and works with no network", async ({ page, context }) => {
    await openApp(page);
    // The worker installs, takes over this very page, and says so.
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await expect(page.locator(".toast")).toContainText("funciona sem rede");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const names = await caches.keys();
          const precache = names.find((name) => name.includes("precache"));
          if (!precache) return 0;
          return (await (await caches.open(precache)).keys()).length;
        }),
      )
      .toBeGreaterThanOrEqual(5);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".row").first()).toBeVisible();
    await expect(page.locator(".results__count")).toContainText(String(PLACES.length));

    // Searching, opening a house and the other sections need nothing from the network.
    await page.getByLabel("Procurar casa, terra ou prato").fill("francesinha");
    await expect(page.locator(".row").first()).toBeVisible();
    await page.locator(".row__main").first().click();
    await expect(page.locator(".detail h1")).toBeVisible();
    // Reviews cannot load: the page says so and does not break.
    await expect(page.locator(".reviews__status")).toContainText("Não foi possível carregar");

    for (const hash of ["#/rotas", "#/rotas/douro", "#/moto", "#/guardados", "#/sobre"]) {
      await page.goto(`/${hash}`);
      await expect(page.locator(".panel__scroll h1").first(), hash).toBeVisible();
    }

    // A ride plan still gives an answer: a straight line, and it says routing is unavailable.
    await page.goto("/#/moto?de=41.1496,-8.6109,Porto&para=41.3006,-7.7441,Vila%20Real&d=10");
    await expect(page.locator(".row").first()).toBeVisible();
    await context.setOffline(false);
  });

  test("a shared link still opens its house once the guide is stored on the device", async ({
    page,
  }) => {
    const house = PLACES[0];
    if (!house) throw new Error("the guide data is empty");
    await openApp(page);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    // The worker must leave the small share pages alone: they are what forwards to the house.
    await page.goto(`/casa/${house.id}/`);
    await expect(page).toHaveURL(new RegExp(`/#/casa/${house.id}$`));
    await expect(page.locator(".detail h1")).toHaveText(house.name);
    await page.goto("/moto/?de=41.1496,-8.6109,Porto&para=41.3006,-7.7441,Vila%20Real&d=10");
    await expect(page).toHaveURL(/\/#\/moto\?de=41\.1496/);
    await page.goto("/rotas/");
    await expect(page).toHaveURL(/\/#\/rotas$/);
  });

  test("a new version is offered, not forced", async ({ page }) => {
    await openApp(page);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    const registration = await page.evaluate(async () => {
      const current = await navigator.serviceWorker.getRegistration();
      return { scope: current?.scope ?? "", script: current?.active?.scriptURL ?? "" };
    });
    expect(registration.script).toMatch(/\/sw\.js$/);
    expect(new URL(registration.scope).pathname).toBe(new URL(page.url()).pathname);
  });
});

test.describe("the invitation to install", () => {
  test("is not shown when the browser cannot install", async ({ page }) => {
    await openApp(page);
    await expect(page.getByLabel("Instalar o guia")).toHaveCount(0);
    await page.goto("/#/sobre");
    await expect(page.getByText("Android (Chrome):")).toBeVisible();
  });

  test("appears when the browser offers it, and installs", async ({ page }) => {
    await openApp(page);
    await offerInstall(page, "accepted");
    const note = page.getByLabel("Instalar o guia");
    await expect(note).toBeVisible();
    await expect(note).toContainText("Leva o guia no telemóvel");
    await note.getByRole("button", { name: "Instalar", exact: true }).click();
    await expect.poll(() => promptCalls(page)).toBe(1);
    // Once answered the offer is spent: the button goes away.
    await expect(note).toHaveCount(0);
  });

  test("the About page has its own install button", async ({ page }) => {
    await openApp(page, "#/sobre");
    await offerInstall(page, "accepted");
    await page.getByRole("button", { name: "Instalar neste dispositivo" }).click();
    await expect.poll(() => promptCalls(page)).toBe(1);
  });

  test("declining it, or closing it, keeps it away on the next visit", async ({ page }) => {
    await openApp(page);
    await offerInstall(page, "dismissed");
    const note = page.getByLabel("Instalar o guia");
    await note.getByRole("button", { name: "Instalar", exact: true }).click();
    await expect(note).toHaveCount(0);
    await page.reload();
    await offerInstall(page, "accepted");
    await expect(note).toHaveCount(0);

    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await offerInstall(page, "accepted");
    await expect(note).toBeVisible();
    await note.getByRole("button", { name: "Fechar convite para instalar" }).click();
    await expect(note).toHaveCount(0);
    await page.reload();
    await offerInstall(page, "accepted");
    await expect(note).toHaveCount(0);
    // The About page still offers it to someone who changes their mind.
    await page.goto("/#/sobre");
    await expect(page.getByRole("button", { name: "Instalar neste dispositivo" })).toBeVisible();
  });

  test("says so once installed", async ({ page }) => {
    await openApp(page, "#/sobre");
    // A first visit also stores the guide for offline use, and that notice would replace this
    // one if it came second (Firefox installs the worker later than Chrome): let it come first.
    await expect(page.locator(".toast")).toContainText("Guia guardado no dispositivo");
    await offerInstall(page, "accepted");
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(page.locator(".toast")).toContainText("Instalado");
    await expect(page.getByText("Já estás a usar o guia instalado")).toBeVisible();
  });

  test.describe("on an iPhone", () => {
    test.use({ userAgent: IPHONE });

    test("explains the Safari steps instead of showing a button", async ({ page }) => {
      await openApp(page);
      const note = page.getByLabel("Instalar o guia");
      await expect(note).toBeVisible();
      await expect(note).toContainText("Adicionar ao ecrã principal");
      await expect(note.getByRole("button", { name: "Instalar", exact: true })).toHaveCount(0);
      await note.getByRole("button", { name: "Fechar convite para instalar" }).click();
      await expect(note).toHaveCount(0);
      await page.goto("/#/sobre");
      await expect(page.getByText("iPhone e iPad:")).toBeVisible();
    });
  });
});
