import type { Page } from "@playwright/test";
import { PLACES } from "./guide-data.ts";
import { combo, planHash } from "./moto-helpers.ts";
import {
  numberedPins,
  seedStorage,
  storedLists,
  toasts,
  VALHALLA_ANSWER,
} from "./route-helpers.ts";
import { API_URL, expect, isPhone, openApp, test } from "./support/app.ts";
import { expectHash, showMap } from "./support/guide.ts";
import { town } from "./guide-data.ts";

// Things that were broken once, found by reading the code or by the other tests here.
// Each test covers one of those fixes, so the same fault cannot come back unnoticed.

const [FIRST, SECOND, THIRD] = PLACES;
if (!FIRST || !SECOND || !THIRD) throw new Error("the guide data is empty");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Accept, apikey, Authorization, Prefer",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const search = (page: Page) => page.getByLabel("Procurar casa, terra ou prato");

test.describe("a house page on top of the list", () => {
  test("closing it gives keyboard focus back to the row that opened it", async ({ page }) => {
    await openApp(page);
    const row = page.locator(".results .row__main").first();
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".detail h1")).toBeVisible();
    // The list underneath cannot be reached by Tab or by a screen reader meanwhile.
    await expect(page.locator(".panel__scroll")).toHaveJSProperty("inert", true);
    await page.keyboard.press("Escape");
    await expect(page.locator(".detail")).toHaveCount(0);
    await expect(page.locator(".panel__scroll")).toHaveJSProperty("inert", false);
    await expect(row).toBeFocused();
  });

  test("hopping to a nearby house and closing still returns to the first row", async ({ page }) => {
    await openApp(page);
    const row = page.locator(".results .row__main").first();
    await row.focus();
    await page.keyboard.press("Enter");
    const title = page.locator(".detail h1");
    const first = await title.innerText();
    await page.locator(".detail .list--inset .row__main").first().click();
    await expect(title).not.toHaveText(first);
    await page.keyboard.press("Escape");
    await expect(page.locator(".detail")).toHaveCount(0);
    // One step back, not two: the list, and the row the person started from.
    await expectHash(page, "#/");
    await expect(row).toBeFocused();
  });

  test("the '/' shortcut does not reach the search box underneath", async ({ page }) => {
    await openApp(page);
    await page.locator(".results .row__main").first().click();
    await expect(page.locator(".detail h1")).toBeFocused();
    await page.keyboard.press("/");
    await expect(search(page)).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".detail")).toHaveCount(0);
    await page.locator("body").press("/");
    await expect(search(page)).toBeFocused();
  });

  test("a house that left the guide announces itself", async ({ page }) => {
    await openApp(page, "#/casa/esta-casa-nao-existe");
    const title = page.locator("#detail-missing");
    await expect(title).toHaveText("Esta casa já não está no guia.");
    await expect(title).toBeFocused();
  });

  test("a review being sent does not thank the reader on the next house", async ({ page }) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`${API_URL}/reviews**`, async (route) => {
      const method = route.request().method();
      if (method === "OPTIONS") return route.fulfill({ status: 204, body: "", headers: CORS });
      if (method === "POST") {
        await gate;
        return route.fulfill({ status: 201, body: "", headers: CORS });
      }
      return route.fulfill({ status: 200, json: [], headers: CORS });
    });
    await openApp(page, `#/casa/${FIRST.id}`);
    const section = page.locator(".reviews");
    await section.getByRole("button", { name: "Escrever opinião" }).click();
    await section.getByRole("textbox", { name: /^O teu nome ou alcunha/ }).fill("Teste");
    await section.getByRole("radio", { name: "4 em 5", exact: true }).click();
    await section
      .getByRole("textbox", { name: /^Como foi/ })
      .fill("Prato do dia bem servido e a conta foi pequena.");
    await section.getByRole("button", { name: "Enviar opinião" }).click();
    await expect(section.getByRole("button", { name: /A enviar/ })).toBeDisabled();

    // While it is still in the air, the reader moves on to a house nearby.
    await page.locator(".detail .list--inset .row__main").first().click();
    await expect(page.locator(".detail h1")).not.toHaveText(FIRST.name);
    const answered = page.waitForResponse(
      (response) => response.url().includes("/reviews") && response.request().method() === "POST",
    );
    release();
    await answered;
    await expect(section.getByRole("button", { name: "Escrever opinião" })).toBeVisible();
    await expect(section).not.toContainText("Obrigado");
    await expect(section.locator("form")).toHaveCount(0);
  });
});

test.describe("the phone's map", () => {
  test.beforeEach(({ page }) => {
    test.skip(!isPhone(page), "wide windows always show list and map side by side");
  });

  test("the name at the top returns to the list", async ({ page }) => {
    await openApp(page);
    await showMap(page);
    await expect(page.locator(".app")).toHaveClass(/is-map/);
    await page.getByRole("link", { name: "Tascas do Norte — início" }).click();
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
    await expect(page.locator(".results .row").first()).toBeVisible();
  });

  test("another section opens on its list, and so does coming back", async ({ page }) => {
    await openApp(page);
    await showMap(page);
    await page.getByRole("navigation").getByRole("link", { name: "Rotas" }).click();
    await expectHash(page, "#/rotas");
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
    await expect(page.locator(".panel__scroll h1")).toBeVisible();
    await page.goBack();
    await expectHash(page, "#/");
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
  });

  test("a toast's link leaves the map for the screen it names", async ({ page }) => {
    await openApp(page);
    await page
      .locator(".results .row")
      .first()
      .getByRole("button", { name: /Guardar/ })
      .click();
    await showMap(page);
    await toasts(page).getByRole("button", { name: "Ver guardados" }).click();
    await expectHash(page, "#/guardados");
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
    await expect(page.locator(".list .row")).toHaveCount(1);
  });
});

test.describe("the list that follows the map", () => {
  test("ticking it lists only what the map shows, and says so", async ({ page }) => {
    await openApp(page);
    await showMap(page);
    const count = page.locator(".results__count");
    await page.getByLabel("Listar só o que está no mapa").check();
    for (let step = 0; step < 4; step += 1) {
      await page.getByRole("button", { name: "Aproximar" }).click();
    }
    if (isPhone(page)) await page.getByRole("button", { name: "Lista", exact: true }).click();
    await expect(count).toContainText("nesta zona do mapa");
    await expect
      .poll(async () => Number((await count.locator("b").innerText()).replace(/\s/g, "")))
      .toBeLessThan(PLACES.length);
    // "Limpar filtros" lets go of the map again.
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(count).not.toContainText("nesta zona do mapa");
    await expect(count.locator("b")).toHaveText(String(PLACES.length));
  });

  test("left ticked, it does not stop a route from framing its own stops", async ({ page }) => {
    await openApp(page);
    await showMap(page);
    await page.getByLabel("Listar só o que está no mapa").check();
    // Zoom far into the middle of the map, away from the Minho.
    for (let step = 0; step < 6; step += 1) {
      await page.getByRole("button", { name: "Aproximar" }).click();
    }
    if (isPhone(page)) await page.getByRole("button", { name: "Lista", exact: true }).click();
    await page.goto("/#/rotas/alto-minho");
    await showMap(page);
    await expect(numberedPins(page).first()).toBeVisible();
    await expect
      .poll(async () => {
        const frame = await page.locator(".map").boundingBox();
        if (!frame) return "no map";
        const boxes = await numberedPins(page).evaluateAll((pins) =>
          pins.map((pin) => {
            const box = pin.getBoundingClientRect();
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          }),
        );
        const outside = boxes.filter(
          (at) =>
            at.x < frame.x ||
            at.x > frame.x + frame.width ||
            at.y < frame.y ||
            at.y > frame.y + frame.height,
        );
        return `${outside.length} of ${boxes.length} stops outside the map`;
      })
      .toMatch(/^0 of [1-9]/);
  });
});

test.describe("a ride when the routing server does not answer", () => {
  test("'Tentar de novo' asks again and replaces the straight line", async ({ page }) => {
    let calls = 0;
    await page.route(/^https:\/\/valhalla1\.openstreetmap\.de\/route\?/, (route) => {
      calls += 1;
      return calls === 1
        ? route.fulfill({ status: 503, json: { error: "stubbed in tests" } })
        : route.fulfill({ json: VALHALLA_ANSWER });
    });
    await openApp(page, planHash({ from: town("Porto"), to: town("Vila Real"), detour: 10 }));
    const notice = page.locator(".notices--page").filter({ hasText: "Percurso em linha reta." });
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(notice).toHaveCount(0);
    await expect(page.locator(".row").first()).toBeVisible();
    expect(calls).toBe(2);
  });

  test("a second failure keeps the straight line and the button", async ({ page }) => {
    await openApp(page, planHash({ from: town("Porto"), to: town("Vila Real"), detour: 10 }));
    const notice = page.locator(".notices--page").filter({ hasText: "Percurso em linha reta." });
    await notice.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(notice.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(page.locator(".row").first()).toBeVisible();
  });
});

test.describe("'Onde estou agora' in the ride planner", () => {
  test("says it is looking, then fills the start", async ({ page }) => {
    await page.addInitScript(() => {
      const waiting: (() => void)[] = [];
      (window as unknown as { answerPosition: () => void }).answerPosition = () => {
        waiting.splice(0).forEach((answer) => answer());
      };
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (done: (position: unknown) => void) => {
            waiting.push(() => done({ coords: { latitude: 41.1496, longitude: -8.6109 } }));
          },
        },
      });
    });
    await openApp(page, "#/moto");
    const from = combo(page, "De");
    await from.click();
    await page.getByRole("option", { name: "Onde estou agora" }).click();
    await expect(from).toHaveValue("A localizar…");
    await expect(from).toHaveAttribute("aria-busy", "true");
    await page.evaluate(() =>
      (window as unknown as { answerPosition: () => void }).answerPosition(),
    );
    await expect(from).not.toHaveValue("A localizar…");
    await expect(from).not.toHaveValue("");
    await expect(from).not.toHaveAttribute("aria-busy", "true");
    await expect.poll(() => new URL(page.url()).hash).toContain("de=41.1496");
  });

  test("when the device refuses, the field goes back to what it had", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (_done: unknown, failed: (error: unknown) => void) => {
            window.setTimeout(() => failed({ code: 1, PERMISSION_DENIED: 1 }), 50);
          },
        },
      });
    });
    await openApp(page, planHash({ from: town("Porto") }));
    const from = combo(page, "De");
    await from.click();
    await page.getByRole("option", { name: "Onde estou agora" }).click();
    await expect(toasts(page)).toContainText("Sem permissão para usar a localização");
    await expect(from).toHaveValue("Porto");
  });
});

test.describe("routes made from other lists", () => {
  test("'Fazer uma rota' from the saved list replaces the route and can be undone", async ({
    page,
  }) => {
    await seedStorage(page, { saved: [FIRST.id, SECOND.id], route: [THIRD.id] });
    await openApp(page, "#/guardados");
    await page.getByRole("button", { name: "Fazer uma rota com 2 casas" }).click();
    await expectHash(page, "#/rotas/minha");
    expect([...(await storedLists(page)).route].sort()).toEqual([FIRST.id, SECOND.id].sort());
    const toast = toasts(page).filter({ hasText: "Substituiu a anterior" });
    await toast.getByRole("button", { name: "Anular" }).click();
    await expect.poll(async () => (await storedLists(page)).route).toEqual([THIRD.id]);
    await expect(page.locator(".panel__scroll .row__name")).toHaveText([THIRD.name]);
  });

  test("with no route yet there is nothing to undo, and one saved house offers no route", async ({
    page,
  }) => {
    await seedStorage(page, { saved: [FIRST.id, SECOND.id] });
    await openApp(page, "#/guardados");
    await page.getByRole("button", { name: "Fazer uma rota com 2 casas" }).click();
    await expectHash(page, "#/rotas/minha");
    await expect(page.locator(".panel__scroll .row")).toHaveCount(2);
    await expect(toasts(page).filter({ hasText: "Substituiu a anterior" })).toHaveCount(0);

    await page.evaluate(() => window.localStorage.clear());
    await page.addInitScript((id) => {
      window.localStorage.setItem(
        "tascas-do-norte:v1",
        JSON.stringify({ route: [], saved: [id], visited: [], theme: "light" }),
      );
    }, FIRST.id);
    await page.goto("/#/guardados");
    await page.reload();
    await expect(page.locator(".list .row")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /Fazer uma rota/ })).toHaveCount(0);
  });

  test("a received link with no house the guide knows says so, once", async ({ page }) => {
    await seedStorage(page, { route: [FIRST.id] });
    await openApp(page, "#/rotas/minha?s=casa-que-fechou,outra-que-saiu");
    await expect(page.getByText("Nenhuma destas casas está no guia.")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Guardar como a minha rota" })).toHaveCount(0);
    await page.getByRole("link", { name: "Ir para a minha rota" }).click();
    await expectHash(page, "#/rotas/minha");
    // The reader's own route was never touched.
    await expect(page.locator(".panel__scroll .row__name")).toHaveText([FIRST.name]);
    expect((await storedLists(page)).route).toEqual([FIRST.id]);
  });
});
