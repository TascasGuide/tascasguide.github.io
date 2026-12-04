import { expect, nav, openApp, test } from "./support/app.ts";

test("the guide opens and lists the houses", async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle(/Tascas do Norte/);
  await expect(page.locator(".row").first()).toBeVisible();
  await expect(nav(page).getByRole("link")).toHaveCount(5);
});
