import { readFileSync } from "node:fs";
import type { Page, TestInfo } from "@playwright/test";
import type { Road } from "../../../src/domain/moto.ts";
import type { Place } from "../../../src/domain/schema.ts";
import { formatPriceRange, PRICE_BAND, TYPE_LABEL } from "../../../src/domain/schema.ts";
import { expect, isPhone, openApp } from "./app.ts";

// Read fixtures directly: Node's ESM loader does not accept the app's bare JSON imports.
export const PLACES = JSON.parse(
  readFileSync(new URL("../../../src/data/places.json", import.meta.url), "utf8"),
) as Place[];
const ROADS = JSON.parse(
  readFileSync(new URL("../../../src/data/roads.json", import.meta.url), "utf8"),
) as Road[];

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

export function monthLabel(checked: string): string {
  const [year = "", month = ""] = checked.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} de ${year}` : checked;
}

export const REGIONS = [...new Set(PLACES.map((entry) => entry.region))].sort(
  (a, b) => Number(a === "Galiza") - Number(b === "Galiza") || a.localeCompare(b, "pt"),
);

export { PRICE_BAND, TYPE_LABEL };
export type { Place };

export function road(id: string): Road {
  const found = ROADS.find((entry) => entry.id === id);
  if (!found) throw new Error(`Unknown test road: ${id}`);
  return found;
}

export function place(id: string): Place {
  const found = PLACES.find((entry) => entry.id === id);
  if (!found) throw new Error(`Unknown test place: ${id}`);
  return found;
}

export function formatCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatRating(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

export function uniqueName(testInfo: TestInfo, label: string): string {
  return `E2E ${testInfo.project.name} ${label} r${testInfo.retry}`;
}

export async function expectHash(page: Page, hash: string): Promise<void> {
  await expect
    .poll(() => {
      const actual = new URL(page.url()).hash;
      return actual === "" ? "#/" : actual;
    })
    .toBe(hash);
}

export async function openHouse(page: Page, id: string): Promise<void> {
  await openApp(page, `#/casa/${id}`);
  await expect(page.locator(".detail")).toBeVisible();
}

export function resultRows(page: Page) {
  return page.locator(".results .row");
}

export function rowNamed(page: Page, name: string) {
  return page
    .locator(".row")
    .filter({ has: page.locator(".row__name", { hasText: name }) })
    .first();
}

export async function showMap(page: Page): Promise<void> {
  if (
    isPhone(page) &&
    !(await page.locator(".app").evaluate((el) => el.classList.contains("is-map")))
  ) {
    await page.getByRole("button", { name: /^Mapa/ }).click();
  }
  await expect(page.locator(".map")).toBeVisible();
}

export async function hideMap(page: Page): Promise<void> {
  if (
    isPhone(page) &&
    (await page.locator(".app").evaluate((el) => el.classList.contains("is-map")))
  ) {
    await page.getByRole("button", { name: "Lista", exact: true }).click();
  }
  await expect(page.locator(".app")).not.toHaveClass(/is-map/);
}

export async function openFilters(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: /^Filtros/ });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(page.locator("#facets")).toBeVisible();
}

export function detail(page: Page) {
  return page.locator(".detail");
}

export function fieldError(page: Page, message: string) {
  return page.locator(".field__error").filter({ hasText: message });
}

/** What the price slot shows: the real range in euros where known, otherwise "€" or "€€". */
export function priceText(p: Place): string {
  return p.priceRange ? formatPriceRange(p.priceRange) : "€".repeat(p.price);
}

export function expectedWhere(p: Place): string {
  const town = p.city.replace(/\s*\(.*\)\s*$/, "");
  if (town === p.region) return p.city;
  return `${p.city}/${p.region === "Galiza" ? "Galiza, Espanha" : `Distrito de ${p.region}`}`;
}

export function expectedType(p: Place): string {
  return TYPE_LABEL[p.type];
}

export function expectedPriceLabel(p: Place): string {
  return p.priceRange ? "por pessoa, sem vinho" : `${PRICE_BAND[p.price]} por pessoa`;
}
