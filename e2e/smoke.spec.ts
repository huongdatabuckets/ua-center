import { expect, test } from "@playwright/test";

test("home page responds and carries the UA Center name", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/UA Center/);
});

test("tables use IBM Plex Sans", async ({ page }) => {
  await page.goto("/");

  const fontVar = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--font-table").trim(),
  );

  expect(fontVar).toMatch(/IBM Plex Sans/);
});
