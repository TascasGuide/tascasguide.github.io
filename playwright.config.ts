import { defineConfig } from "@playwright/test";
import type { Project } from "@playwright/test";

// End-to-end tests drive the built guide in real browsers. They need the local stack
// (`docker compose up --build -d`): the page on :8080, the reviews API on :3001 and its
// database on :5433. They never talk to the production reviews database.
//
//   pnpm test:e2e                         Chrome and Firefox, every screen size
//   pnpm test:e2e --project=chromium-390  one browser at one size
//   pnpm test:e2e:webkit                  Safari's engine, inside Playwright's Docker image

/** The layout changes at 860px: below it the map hides behind a button and tabs move down. */
const SIZES = [
  { name: "360", width: 360, height: 640, touch: true },
  { name: "390", width: 390, height: 844, touch: true },
  { name: "768", width: 768, height: 1024, touch: true },
  { name: "1024", width: 1024, height: 768, touch: false },
  { name: "1366", width: 1366, height: 768, touch: false },
  { name: "1920", width: 1920, height: 1080, touch: false },
] as const;

/** Every test runs at these sizes; the other sizes run only the tests tagged @layout. */
const FULL = new Set(["390", "1366"]);

const BROWSERS = ["chromium", "firefox", "webkit"] as const;

const projects: Project[] = BROWSERS.flatMap((browserName) =>
  SIZES.map((size): Project => {
    // Firefox cannot emulate a mobile device; there a phone is only a narrow window.
    const mobile = size.touch && browserName !== "firefox";
    return {
      name: `${browserName}-${size.name}`,
      ...(FULL.has(size.name) ? {} : { grep: /@layout/ }),
      use: {
        browserName,
        viewport: { width: size.width, height: size.height },
        hasTouch: mobile,
        ...(browserName === "firefox"
          ? // Headless Firefox has no WebGL on a machine without a graphics card (a CI runner, a
            // container), and the map never starts. With a window on a virtual display
            // (`xvfb-run`) it draws in software: E2E_FIREFOX_HEADED=1 asks for that.
            { headless: process.env["E2E_FIREFOX_HEADED"] !== "1" }
          : { isMobile: mobile }),
      },
    };
  }),
);

const workers = Number(process.env["E2E_WORKERS"] ?? 2);

// Each run writes to its own folder, so two runs at once never delete each other's traces.
// Workers inherit the variable and resolve the same folder.
const output = (process.env["E2E_OUTPUT"] ??= `test-results/run-${Date.now()}`);

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: output,
  globalSetup: "./tests/e2e/support/global-setup.ts",
  fullyParallel: true,
  workers,
  retries: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["json", { outputFile: `${output}/report.json` }]],
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:8080",
    locale: "pt-PT",
    timezoneId: "Europe/Lisbon",
    // A service worker fetches behind the tests' backs, past the stand-ins for the public
    // map and routing servers. Only pwa.spec.ts switches it on.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects,
});
