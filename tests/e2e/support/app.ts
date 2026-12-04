import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export { expect };

/** Where the local reviews API answers (see docker-compose.yml). */
export const API_URL = process.env["E2E_API_URL"] ?? "http://localhost:3001";

/** The layout switches to the phone arrangement below this width. */
export const PHONE_MAX = 860;

export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) <= PHONE_MAX;
}

/** A blank map: the page's own pins, lines and controls work on it, with no tile downloads. */
const BLANK_STYLE = {
  version: 8,
  name: "blank",
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#e8e8e4" } }],
};

type Fixtures = {
  /** Uncaught errors and console.error calls seen during the test. */
  pageErrors: string[];
  /** Set to true in a test that expects errors: `test.use({ allowPageErrors: true })`. */
  allowPageErrors: boolean;
  /** Keeps the tests off the free public servers the page normally calls. */
  quietNetwork: void;
};

export const test = base.extend<Fixtures>({
  allowPageErrors: [false, { option: true }],

  // The map tiles, the routing server and the town search are free public services. Tests
  // answer for them: a blank map, "routing unavailable" (the page then draws a straight line)
  // and "no towns found". A test that needs a real answer registers its own page.route(),
  // which takes precedence. E2E_REAL_SERVICES=1 lets everything through.
  quietNetwork: [
    async ({ page }, use) => {
      if (process.env["E2E_REAL_SERVICES"] !== "1") {
        await page.route("https://tiles.openfreemap.org/**", (route) => {
          const url = route.request().url();
          if (/\/styles\/[a-z]+$/.test(url)) {
            return route.fulfill({ json: BLANK_STYLE });
          }
          return route.fulfill({ status: 204, body: "" });
        });
        await page.route("https://valhalla1.openstreetmap.de/**", (route) =>
          route.fulfill({ status: 503, json: { error: "stubbed in tests" } }),
        );
        await page.route("https://photon.komoot.io/**", (route) =>
          route.fulfill({ json: { type: "FeatureCollection", features: [] } }),
        );
      }
      await use();
    },
    { auto: true },
  ],

  pageErrors: [
    async ({ page, allowPageErrors }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const text = message.text();
        // The browser logs every failed request; tests that stub a failure expect those.
        if (text.startsWith("Failed to load resource")) return;
        errors.push(`console.error: ${text}`);
      });
      await use(errors);
      if (!allowPageErrors) {
        expect(errors, "the page logged errors").toEqual([]);
      }
    },
    { auto: true },
  ],
});

/** Opens the guide at a hash such as "#/moto" and waits for the screen to be drawn. */
export async function openApp(page: Page, hash = ""): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(page.locator(".app .panel__scroll")).toBeVisible();
}

/** The section links: the row in the header on wide screens, the tab bar on phones. */
export function nav(page: Page) {
  return page.locator(isPhone(page) ? ".nav--tabs" : ".nav--top");
}
