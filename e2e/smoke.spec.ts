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

test("/api/report answers 501 while Databuckets is not configured", async ({ request }) => {
  test.skip(Boolean(process.env.DATABUCKETS_MCP_TOKEN), "Databuckets is configured in this environment");

  const response = await request.get("/api/report?game=slicemaster&from=20261129&to=20261217");

  expect(response.status()).toBe(501);
  expect(await response.json()).toEqual({ success: false, data: null, error: expect.any(String) });
});
