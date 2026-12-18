import { expect, test, type Page } from "@playwright/test";
import { makeSyntheticLeaves, toCsv } from "../tests/fixtures/synthetic.ts";

const SHOTS = "artifacts/step4";
const CAMPAIGN_CENTER = "/apps/slicemaster/campaign-center";

const sider = (page: Page) => page.getByTestId("app-sider");

test("All Apps lists the games from data/games.json", async ({ page }) => {
  await page.goto("/");

  const card = page.getByTestId("game-card-slicemaster");
  await expect(card).toContainText("Slice Master");
  await expect(card).toContainText("Super Game");
  await expect(card).toContainText("Android");
  await expect(card).toContainText("Avg. Daily Cost");
  await expect(card.getByTestId("game-data-range")).not.toBeEmpty();
  await page.screenshot({ path: `${SHOTS}/all-apps.png` });
});

test("Load CSV fills the card with figures from the uploaded file", async ({ page }) => {
  await page.goto("/");
  const csv = toCsv(
    makeSyntheticLeaves({ seed: 9, lastDate: 20261217, days: 4, networks: [{ network: "applovin", campaigns: ["A"] }], countries: ["US"] }),
  );

  await page.getByTestId("game-card-slicemaster").locator('input[type="file"]').setInputFiles({
    name: "slicemaster_upload.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });

  await expect(page.getByText("4 rows loaded for Slice Master")).toBeVisible();
  await expect(page.getByTestId("game-data-range")).toHaveText("2026-12-14 → 2026-12-17");
});

test("Load CSV reports a file with missing columns", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("game-card-slicemaster").locator('input[type="file"]').setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("network,campaign\napplovin,A\n"),
  });

  await expect(page.getByText(/bad\.csv: missing columns country, date, costs/)).toBeVisible();
});

test("a game card opens its Campaign Center with the game in the sider", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("game-card-slicemaster").getByText("Slice Master").click();

  await expect(page).toHaveURL(CAMPAIGN_CENTER);
  await expect(sider(page).getByTestId("sider-game")).toContainText("Slice Master");
  await expect(sider(page).locator(".ant-menu-item-selected")).toHaveText("Campaign Center");
  await expect(page.getByRole("tab", { name: "Campaign Intel" })).toHaveAttribute("aria-selected", "true");
  await page.screenshot({ path: `${SHOTS}/campaign-center.png` });
});

test("the sider menu has every section; unfinished ones show Coming soon", async ({ page }) => {
  await page.goto(CAMPAIGN_CENTER);
  for (const label of ["Overview", "Custom Dashboard", "Creative Center", "Site ID Center", "Custom Report", "Cohort", "Release Intel", "Prediction", "Settings"]) {
    await expect(sider(page).getByRole("menuitem", { name: label })).toBeVisible();
  }

  await sider(page).getByRole("menuitem", { name: "Cohort" }).click();

  await expect(page).toHaveURL("/apps/slicemaster/cohort");
  await expect(page.getByTestId("coming-soon")).toBeVisible();
});

test("tabs follow ?tab= like Cost Center", async ({ page }) => {
  await page.goto(`${CAMPAIGN_CENTER}?tab=adgroup-intel`);
  await expect(page.getByRole("tab", { name: "Ad Group Intel" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: "Activity Logs" }).click();
  await expect(page).toHaveURL(`${CAMPAIGN_CENTER}?tab=activity-logs`);
});

test("/apps/<game> opens Campaign Center; unknown games and sections are 404", async ({ page }) => {
  await page.goto("/apps/slicemaster");
  await expect(page).toHaveURL(CAMPAIGN_CENTER);

  expect((await page.goto("/apps/nope/campaign-center"))?.status()).toBe(404);
  expect((await page.goto("/apps/slicemaster/not-a-section"))?.status()).toBe(404);
});

test("the menu button collapses the sider to icons", async ({ page }) => {
  await page.goto(CAMPAIGN_CENTER);
  await expect(sider(page)).toHaveCSS("width", "210px");

  await page.getByRole("button", { name: "Collapse menu" }).click();

  await expect(sider(page)).toHaveCSS("width", "80px");
  await expect(sider(page).getByTestId("sider-game")).not.toContainText("Slice Master");
});

test("dark mode switches the page and survives a reload", async ({ page }) => {
  await page.goto(CAMPAIGN_CENTER);
  const header = page.locator(".ant-layout-header");
  await expect(header).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(header).not.toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  await expect(header).not.toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.screenshot({ path: `${SHOTS}/campaign-center-dark.png` });
});
