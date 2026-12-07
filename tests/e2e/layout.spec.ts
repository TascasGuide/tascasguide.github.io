import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { expect, isPhone, openApp, test } from "./support/app.ts";

// Every screen, at every size and in every browser: nothing spills off the side, no text is
// cut, every control can be reached and is big enough to press. Tagged @layout, which is what
// makes these run in all 18 projects (see playwright.config.ts).

type Screen = {
  name: string;
  hash: string;
  /** Extra steps after opening, such as opening the filters. */
  prepare?: (page: Page) => Promise<void>;
  /** The element holding the screen's content. Defaults to the list panel. */
  root?: string;
};

const HOUSE = "adega-rio-douro-casa-piedade-porto";
const PLAN = "#/moto?de=41.1496,-8.6109,Porto&para=41.3006,-7.7441,Vila%20Real&d=10&h=0930";

const SCREENS: Screen[] = [
  { name: "explore", hash: "#/" },
  {
    name: "explore with filters open",
    hash: "#/",
    prepare: async (page) => {
      await page.locator("button[aria-controls='facets']").click();
      await expect(page.locator("#facets")).toBeVisible();
    },
  },
  {
    name: "explore with no results",
    hash: "#/",
    prepare: async (page) => {
      await page
        .getByRole("searchbox")
        .or(page.getByLabel("Procurar casa, terra ou prato"))
        .first()
        .fill("zzzzqqq");
      await expect(page.locator(".row")).toHaveCount(0);
    },
  },
  { name: "house", hash: `#/casa/${HOUSE}`, root: ".detail" },
  {
    name: "house with the review form",
    hash: `#/casa/${HOUSE}`,
    root: ".detail",
    prepare: async (page) => {
      await page.getByRole("button", { name: "Escrever opinião" }).click();
      await expect(page.locator(".reviews form")).toBeVisible();
      // Send it empty, so the error messages are part of what has to fit.
      await page.getByRole("button", { name: "Enviar opinião" }).click();
      await expect(page.locator(".field__error").first()).toBeVisible();
    },
  },
  { name: "house that left the guide", hash: "#/casa/casa-que-nao-existe", root: ".detail" },
  { name: "routes", hash: "#/rotas" },
  { name: "route", hash: "#/rotas/tras-os-montes" },
  { name: "my route, empty", hash: "#/rotas/minha" },
  { name: "moto", hash: "#/moto" },
  {
    name: "moto with a plan",
    hash: PLAN,
    prepare: async (page) => {
      await expect(page.locator(".row").first()).toBeVisible();
    },
  },
  { name: "riding road", hash: "#/moto/n103-braga-chaves" },
  { name: "saved, empty", hash: "#/guardados" },
  {
    name: "saved, with houses",
    hash: "#/",
    prepare: async (page) => {
      for (let i = 0; i < 3; i++) {
        await page.locator(".row__save:not(.is-on)").first().click();
      }
      await page.goto("/#/guardados");
      await expect(page.locator(".row")).toHaveCount(3);
    },
  },
  {
    name: "suggest a house",
    hash: "#/sugerir",
    prepare: async (page) => {
      await page.locator("form button[type='submit']").click();
      await expect(page.locator(".field__error").first()).toBeVisible();
    },
  },
  { name: "about", hash: "#/sobre" },
];

type Audit = { problems: string[]; smallTargets: string[] };

/** Runs inside the page. Returns what is wrong with the layout of `rootSelector`. */
function auditInPage(rootSelector: string): Audit {
  const problems: string[] = [];
  const smallTargets: string[] = [];
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;

  const describe = (el: Element): string => {
    const cls =
      typeof el.className === "string" && el.className
        ? `.${el.className.trim().split(/\s+/).join(".")}`
        : "";
    const text = (el.getAttribute("aria-label") ?? el.textContent ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    return `<${el.tagName.toLowerCase()}${cls}> "${text}"`;
  };
  const shown = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1 && el.checkVisibility({ visibilityProperty: true });
  };
  const ignored = (el: Element): boolean =>
    el.closest(".maplibregl-map, .form__trap, [aria-hidden='true']") !== null;

  if (document.documentElement.scrollWidth > viewportWidth + 1) {
    problems.push(
      `the page scrolls sideways (${document.documentElement.scrollWidth}px wide in a ${viewportWidth}px window)`,
    );
  }

  const root = document.querySelector(rootSelector);
  if (!root) return { problems: [`${rootSelector} is not on the page`], smallTargets };

  // 1. Content wider than the box that holds it: cut off, or scrolling sideways.
  //    Two rows of chips scroll sideways on purpose on phones.
  const sidewaysOnPurpose = ".types, .starts";
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (!shown(el) || ignored(el) || el.matches(sidewaysOnPurpose)) continue;
    const style = getComputedStyle(el);
    if (style.overflowX === "visible" || style.textOverflow === "ellipsis") continue;
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
      const edge = el.getBoundingClientRect().right;
      const culprits = [...el.querySelectorAll("*")]
        .filter(
          (child) =>
            shown(child) &&
            !child.closest(sidewaysOnPurpose) &&
            child.getBoundingClientRect().right > edge + 1,
        )
        .slice(0, 3)
        .map(describe);
      problems.push(
        `content is wider than ${describe(el)} by ${el.scrollWidth - el.clientWidth}px: ${culprits.join(", ")}`,
      );
    }
  }

  // 2. Anything sticking out past the edge of the window.
  for (const el of root.querySelectorAll("*")) {
    if (!shown(el) || ignored(el) || el.closest(sidewaysOnPurpose)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.right > viewportWidth + 1 || rect.left < -1) {
      problems.push(
        `${describe(el)} sticks out of the window (left ${Math.round(rect.left)}, right ${Math.round(rect.right)} of ${viewportWidth})`,
      );
      if (problems.length > 12) break;
    }
  }

  // 3. Labels that do not fit their box.
  for (const el of root.querySelectorAll(
    "h1, h2, h3, button, .btn, dt, dd, .tag, .overline, .label",
  )) {
    if (!shown(el) || ignored(el)) continue;
    const style = getComputedStyle(el);
    if (style.textOverflow === "ellipsis" || el.clientWidth === 0) continue;
    if (el.scrollWidth > el.clientWidth + 1 && style.overflowX !== "visible") {
      problems.push(`text is cut in ${describe(el)}`);
    }
  }

  // 4. Controls: big enough to press, reachable by scrolling, and not hidden under something.
  const controls = [
    ...root.querySelectorAll("a[href], button, input, select, textarea, summary, [role='button']"),
  ].filter((el) => shown(el) && !ignored(el) && !(el as HTMLButtonElement).disabled);
  const step = Math.max(1, Math.ceil(controls.length / 70));
  controls.forEach((el, index) => {
    const type = el.getAttribute("type");
    const target = type === "checkbox" || type === "radio" ? (el.closest("label") ?? el) : el;
    const rect = target.getBoundingClientRect();
    const inline =
      el.tagName === "A" &&
      getComputedStyle(el).display.startsWith("inline") &&
      !el.matches(".btn, .nav__item");
    if (!inline) {
      if (rect.width < 24 || rect.height < 24) {
        problems.push(
          `${describe(target)} is too small to press: ${Math.round(rect.width)}×${Math.round(rect.height)}px`,
        );
      } else if (rect.width < 40 || rect.height < 40) {
        smallTargets.push(
          `${describe(target)} ${Math.round(rect.width)}×${Math.round(rect.height)}`,
        );
      }
    }
    if (index % step !== 0) return;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    const now = target.getBoundingClientRect();
    const x = now.left + now.width / 2;
    const y = now.top + now.height / 2;
    if (x < 0 || x > viewportWidth || y < 0 || y > viewportHeight) {
      problems.push(`${describe(el)} cannot be scrolled into view`);
      return;
    }
    const hit = document.elementFromPoint(x, y);
    // A passing notice ("guide saved for offline use") may sit on top for a few seconds.
    if (hit?.closest(".toasts")) return;
    if (hit === null || !(target.contains(hit) || hit.contains(target))) {
      problems.push(
        `${describe(el)} is covered by ${hit ? describe(hit) : "nothing"} at ${Math.round(x)},${Math.round(y)}`,
      );
    }
  });

  return { problems, smallTargets: [...new Set(smallTargets)] };
}

async function snapshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const dir = process.env["E2E_SHOTS_DIR"];
  if (!dir) return;
  const folder = join(dir, testInfo.project.name);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: join(folder, `${name.replace(/[^a-z0-9]+/gi, "-")}.png`) });
}

async function checkShell(page: Page): Promise<void> {
  const size = page.viewportSize();
  if (!size) throw new Error("no viewport");
  const tabs = page.locator(".nav--tabs");
  const top = page.locator(".nav--top");
  if (isPhone(page)) {
    await expect(top).toBeHidden();
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole("link")).toHaveCount(5);
    const box = await tabs.boundingBox();
    expect(box, "tab bar position").not.toBeNull();
    if (box) {
      expect(
        box.y + box.height,
        "the tab bar ends at the bottom of the window",
      ).toBeLessThanOrEqual(size.height + 1);
      expect(box.width).toBeGreaterThanOrEqual(size.width - 1);
    }
    for (const link of await tabs.getByRole("link").all()) {
      const item = await link.boundingBox();
      expect(
        item && item.x >= -1 && item.x + item.width <= size.width + 1,
        "every tab is inside the window",
      ).toBe(true);
    }
  } else {
    await expect(tabs).toBeHidden();
    await expect(top).toBeVisible();
    await expect(top.getByRole("link")).toHaveCount(5);
    await expect(page.locator(".map")).toBeVisible();
    const brand = await page.locator(".brand").boundingBox();
    const nav = await top.boundingBox();
    if (brand && nav) {
      expect(
        brand.x + brand.width,
        "the brand and the section links do not overlap",
      ).toBeLessThanOrEqual(nav.x + 1);
    }
  }
}

/** Brand, section links, "Sugerir" and the theme switch sit on one row, side by side. */
async function checkMasthead(page: Page): Promise<void> {
  const size = page.viewportSize();
  if (!size) throw new Error("no viewport");
  const masthead = page.locator(".masthead");
  const parts = [
    page.locator(".brand"),
    ...(isPhone(page) ? [] : [page.locator(".nav--top")]),
    masthead.getByRole("link", { name: "Sugerir", exact: true }),
    masthead.locator(".icon-btn"),
  ];
  const boxes = [];
  for (const part of parts) {
    const box = await part.boundingBox();
    expect(box, "masthead part is drawn").not.toBeNull();
    if (box) boxes.push(box);
  }
  const bar = await masthead.boundingBox();
  for (const [index, box] of boxes.entries()) {
    expect(box.x, "masthead part starts inside the window").toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, "masthead part ends inside the window").toBeLessThanOrEqual(
      size.width + 1,
    );
    if (bar) {
      expect(box.y, "masthead part stays on the bar").toBeGreaterThanOrEqual(bar.y - 8);
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height + 8);
    }
    const next = boxes[index + 1];
    if (next) {
      expect(box.x + box.width, "masthead parts do not overlap").toBeLessThanOrEqual(next.x + 1);
    }
  }
  // The name of the guide stays on one line.
  const name = await page.locator(".brand__name").boundingBox();
  expect(name?.height ?? 0, "the guide's name does not wrap").toBeLessThan(40);
  const sideways = await masthead.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sideways, "the masthead does not scroll sideways").toBeLessThanOrEqual(1);
}

async function auditScreen(page: Page, testInfo: TestInfo, screen: Screen): Promise<void> {
  await openApp(page, screen.hash);
  await screen.prepare?.(page);
  await checkShell(page);
  await checkMasthead(page);
  await snapshot(page, testInfo, screen.name);
  const audit = await page.evaluate(auditInPage, screen.root ?? ".panel__scroll");
  if (audit.smallTargets.length > 0) {
    testInfo.annotations.push({
      type: "small targets (under 40px)",
      description: audit.smallTargets.join(" | "),
    });
  }
  expect(audit.problems, `layout problems on "${screen.name}"`).toEqual([]);
}

for (const screen of SCREENS) {
  test(`${screen.name}: fits the window @layout`, async ({ page }, testInfo) => {
    await auditScreen(page, testInfo, screen);
  });
}

test("the map and its controls fit the window @layout", async ({ page }, testInfo) => {
  await openApp(page, "#/");
  const size = page.viewportSize();
  if (!size) throw new Error("no viewport");
  if (isPhone(page)) {
    await page.locator(".map-toggle").click();
    await expect(page.locator(".app")).toHaveClass(/is-map/);
  }
  const map = page.locator(".map");
  await expect(map).toBeVisible();
  await expect(page.locator(".pin").first()).toBeVisible();
  const box = await map.boundingBox();
  expect(box && box.width > 200 && box.height > 200, "the map has room").toBe(true);
  for (const control of await page.locator(".map__tools button").all()) {
    const b = await control.boundingBox();
    expect(
      b && b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height,
      "map control inside the window",
    ).toBe(true);
    expect(b && b.width >= 32 && b.height >= 32, "map control big enough").toBe(true);
  }
  if (isPhone(page)) {
    // The button that goes back to the list must stay on top of the map.
    const toggle = page.locator(".map-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText("Lista");
    await toggle.click();
    await expect(page.locator(".app")).not.toHaveClass(/is-map/);
  }
  await snapshot(page, testInfo, "map");
});

test("dark theme keeps text readable @layout", async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "tascas-do-norte:v1",
      JSON.stringify({ route: [], saved: [], visited: [], theme: "dark", themeV: 2 }),
    );
  });
  await openApp(page, `#/casa/${HOUSE}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await snapshot(page, testInfo, "house-dark");
  const ratio = await page.evaluate(() => {
    const parse = (value: string): number[] =>
      (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const luminance = (rgb: number[]): number => {
      const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const backgroundOf = (el: Element | null): string => {
      for (let node = el; node; node = node.parentElement) {
        const colour = getComputedStyle(node).backgroundColor;
        if (!/rgba\(.*, 0\)|transparent/.test(colour)) return colour;
      }
      return "rgb(255, 255, 255)";
    };
    const worst = { ratio: 21, what: "" };
    for (const el of document.querySelectorAll(
      ".detail h1, .detail p, .detail dd, .detail dt, .detail a, .detail button, .nav__item",
    )) {
      if (!el.checkVisibility() || (el.textContent ?? "").trim() === "") continue;
      const fg = luminance(parse(getComputedStyle(el).color));
      const bg = luminance(parse(backgroundOf(el)));
      const value = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      if (value < worst.ratio) {
        worst.ratio = value;
        worst.what = `${el.tagName.toLowerCase()}.${String(el.className)} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
      }
    }
    return worst;
  });
  expect(ratio.ratio, `lowest contrast in dark theme: ${ratio.what}`).toBeGreaterThanOrEqual(4.5);
});

// Two awkward windows that are not in the project list: a very narrow phone, and a phone
// turned sideways on a handlebar mount (wide but only 390px tall).
const ODD_WINDOWS = [
  { name: "320px-wide phone", width: 320, height: 568, on: "360" },
  { name: "phone turned sideways", width: 844, height: 390, on: "390" },
] as const;

for (const odd of ODD_WINDOWS) {
  test.describe(`${odd.name} @layout`, () => {
    test.beforeEach(async ({ page }, testInfo) => {
      test.skip(
        !testInfo.project.name.endsWith(`-${odd.on}`),
        `runs once per browser, in the ${odd.on} project`,
      );
      await page.setViewportSize({ width: odd.width, height: odd.height });
    });

    for (const screen of SCREENS) {
      test(`${screen.name}: fits`, async ({ page }, testInfo) => {
        await auditScreen(page, testInfo, { ...screen, name: `${odd.name} ${screen.name}` });
      });
    }

    test("the list still has room to scroll", async ({ page }) => {
      await openApp(page, "#/");
      const box = await page.locator(".panel__scroll").boundingBox();
      expect(
        box && box.height >= 150,
        `the list is ${box ? Math.round(box.height) : 0}px tall`,
      ).toBe(true);
    });
  });
}
