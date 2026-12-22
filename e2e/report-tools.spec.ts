// Mini chart, Export CSV, Full screen and the AI panel, on synthetic data uploaded through Load CSV.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { groupCells, inDefaultRange, openWithUploadedCsv } from "./helpers";

const SHOTS = "artifacts/step7";
const toolbar = (page: Page) => page.getByTestId("report-toolbar");

async function runReport(page: Page) {
  await openWithUploadedCsv(page);
  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(groupCells(page, 0).first()).toBeVisible();
}

test("a metric cell opens a daily mini chart; Date rows and Total have none", async ({ page }) => {
  await runReport(page);

  const firstCost = page.locator('.ag-grid-scrolling-rows .ag-row-level-0 [col-id="spend"]').first();
  await firstCost.getByTestId("mini-chart-button").click();
  const popover = page.locator(".ant-popover:visible");
  await expect(popover.locator(".ant-popover-title")).toHaveText("Cost");
  await expect(popover.locator("canvas")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10-mini-chart.png` });
  await page.keyboard.press("Escape");

  await expect(page.locator(".ag-grid-pinned-bottom-rows").getByTestId("mini-chart-button")).toHaveCount(0);
  await page.getByRole("button", { name: "Expand all visible groups" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Expand all visible groups" }).click();
  await expect(groupCells(page, 3).first()).toBeVisible();
  await expect(page.locator(".ag-grid-scrolling-rows .ag-row-level-3").getByTestId("mini-chart-button")).toHaveCount(0);
});

test("Export CSV writes the open levels with raw numbers and the Total row", async ({ page }) => {
  await runReport(page);
  await groupCells(page, 0).filter({ hasText: "Applovin" }).getByTestId("group-chevron").click();
  await expect(groupCells(page, 1).first()).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), toolbar(page).getByRole("button", { name: "Export CSV" }).click()]);

  expect(download.suggestedFilename()).toBe("slicemaster_campaign_2026-12-10_2026-12-17.csv");
  const lines = (await readFile((await download.path())!, "utf8")).trim().split("\n");
  expect(lines[0]).toContain("Cost");
  const labels = lines.slice(1).map((line) => line.split(",")[0]!.replaceAll('"', ""));
  expect(labels).toEqual(expect.arrayContaining(["applovin", "applovin -> AL_US", "applovin -> AL_VN", "unity", "Total"]));
  expect(labels).toHaveLength(5);
  const totalCost = Number(lines.at(-1)!.split(",")[1]!.replaceAll('"', ""));
  const leafCost = inDefaultRange.reduce((sum, row) => sum + Number(row.costs), 0);
  expect(totalCost).toBeCloseTo(leafCost, 6);
});

test("Full screen covers the window, keeps open groups, and Esc leaves it", async ({ page }) => {
  await runReport(page);
  await groupCells(page, 0).first().getByTestId("group-chevron").click();
  await expect(groupCells(page, 1).first()).toBeVisible();

  await toolbar(page).getByRole("button", { name: "Full screen" }).click();
  const panel = page.getByTestId("report-panel");
  await expect(panel).toHaveAttribute("data-fullscreen", "true");
  expect(await panel.boundingBox()).toMatchObject({ x: 0, y: 0, width: 1920, height: 1080 });
  await expect(page.locator(".ag-grid-pinned-bottom-rows")).toContainText("Total");
  await expect(page.locator(".ag-paging-panel")).toBeInViewport();
  await expect(groupCells(page, 1).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/13-full-screen.png` });

  await page.keyboard.press("Escape");
  await expect(panel).toHaveAttribute("data-fullscreen", "false");
  await expect(toolbar(page).getByRole("button", { name: "Full screen" })).toBeVisible();
  await expect(groupCells(page, 1).first()).toBeVisible();
});

test("the AI button opens the AI Chat panel with a locked input", async ({ page }) => {
  await runReport(page);

  await toolbar(page).getByRole("button", { name: "AI" }).click();
  const drawer = page.locator(".ant-drawer-content");
  await expect(drawer).toContainText("AI Chat");
  await expect(drawer).toContainText("coming soon");
  await expect(drawer.getByRole("textbox", { name: "Ask AI" })).toBeDisabled();
  // The page narrows instead of being covered: the toolbar's right end stays left of the panel.
  const panelLeft = (await drawer.boundingBox())!.x;
  await expect.poll(async () => {
    const box = await toolbar(page).getByRole("button", { name: "Full screen" }).boundingBox();
    return box ? box.x + box.width : Infinity;
  }).toBeLessThanOrEqual(panelLeft);
  await page.mouse.move(0, 0);
  await page.locator("body").focus();
  await page.screenshot({ path: `${SHOTS}/15-ai-chat.png` });

  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--ua-side-panel-width"))).toBe("");
});

test("Refresh runs what the form shows: a changed Store fee is not ignored", async ({ page }) => {
  await runReport(page);
  await expect(page).not.toHaveURL(/storeFee=50/);

  await page.getByLabel("Store fee %").fill("50");
  await toolbar(page).getByRole("button", { name: "Refresh" }).click();

  await expect(page).toHaveURL(/storeFee=50/);
  await expect(page.getByLabel("Store fee %")).toHaveValue("50");
  await expect(groupCells(page, 0).first()).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: "Export CSV" })).toBeEnabled();
});

test("with every Row Group removed the table and the CSV list the detail rows by Date, Ad Network, Campaign and Country", async ({ page }) => {
  await runReport(page);
  await page.getByRole("tab", { name: "Columns" }).click();
  const rowGroups = page.getByRole("listbox", { name: "Row Groups" });
  for (const label of ["Date", "Country", "Campaign", "Ad Network"]) {
    const item = rowGroups.getByRole("option", { name: new RegExp(`^${label}\\.`) });
    await item.focus();
    await item.press("Delete");
  }
  await expect(page).toHaveURL(/groupBy=(&|$)/);
  await page.getByRole("tab", { name: "Columns" }).click();

  // On screen each line is named by its dimensions.
  const firstRow = page.locator(".ag-row-level-0").first();
  await expect(firstRow.locator('[col-id="network"]')).toHaveText(/applovin|unity/);
  await expect(firstRow.locator('[col-id="date"]')).toHaveText(/^2026-12-\d\d$/);

  const [download] = await Promise.all([page.waitForEvent("download"), toolbar(page).getByRole("button", { name: "Export CSV" }).click()]);
  const lines = (await readFile((await download.path())!, "utf8")).trim().split(/\r?\n/);

  expect(lines[0]).toMatch(/^"Date","Ad Network","Campaign","Country","Cost"/);
  // Every detail row of the range, then the Total.
  expect(lines).toHaveLength(inDefaultRange.length + 2);
  expect(lines[1]).toMatch(/^"2026-12-\d\d","(applovin|unity)","[A-Z_]+","(US|VN)",/);
  const costOf = (line: string) => Number(line.split(",")[4]!.replaceAll('"', ""));
  const total = lines.at(-1)!;
  expect(total).toMatch(/^"Total","","","",/);
  expect(lines.slice(1, -1).reduce((sum, line) => sum + costOf(line), 0)).toBeCloseTo(costOf(total), 4);
});
