// The Campaign Intel table on synthetic data uploaded through Load CSV.
import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { groupCells, groupRows, openWithUploadedCsv } from "./helpers";

const SHOTS = "artifacts/step6";

async function runReport(page: Page) {
  await openWithUploadedCsv(page);
  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(groupCells(page, 0).first()).toBeVisible();
}

async function numberIn(row: Locator, colId: string): Promise<number> {
  const text = (await row.locator(`[col-id="${colId}"]`).innerText()).replace(/[^0-9.-]/g, "");
  return text === "" ? 0 : Number(text);
}

/** Values of one column in display order: AG Grid moves rows with transforms, so DOM order is not display order. */
async function columnValues(rows: Locator, colId: string): Promise<number[]> {
  const cells = await rows.evaluateAll(
    (els, id) => els.map((el) => [Number(el.getAttribute("row-index")), (el.querySelector(`[col-id="${id}"]`) as HTMLElement | null)?.innerText ?? ""] as const),
    colId,
  );
  return cells
    .sort((a, b) => a[0] - b[0])
    .map(([, text]) => text.replace(/[^0-9.-]/g, ""))
    .map((text) => (text === "" ? 0 : Number(text)));
}

async function expandFirst(page: Page, level: number) {
  await groupCells(page, level).first().getByTestId("group-chevron").click();
  await expect(groupCells(page, level + 1).first()).toBeVisible();
}

const totalRow = (page: Page) => page.locator(".ag-grid-pinned-bottom-rows .ag-row").first();

test("networks sorted by Cost, Total is their sum, cells painted except Total", async ({ page }) => {
  await runReport(page);

  const header = page.locator('.ag-header-cell[col-id="ag-Grid-AutoColumn"]');
  await expect(header).toContainText("Ad Network, Campaign, Country, Date");
  const costs = await columnValues(groupRows(page, 0), "spend");
  expect(costs).toHaveLength(2);
  expect(costs).toEqual([...costs].sort((a, b) => b - a));
  await expect(totalRow(page)).toContainText("Total");
  expect(await numberIn(totalRow(page), "spend")).toBeCloseTo(costs[0]! + costs[1]!, 0);

  const topCost = groupRows(page, 0).first().locator('[col-id="spend"]');
  await expect(topCost).toHaveCSS("background-image", /linear-gradient/);
  await expect(totalRow(page).locator('[col-id="spend"]')).toHaveCSS("background-image", "none");
  await page.screenshot({ path: `${SHOTS}/network-level.png` });
});

test("campaigns show status and copy; the Date level is newest first without a chevron", async ({ page }) => {
  await runReport(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

  await expandFirst(page, 0);
  const applovin = groupCells(page, 0).filter({ hasText: "AppLovin" });
  await expect(applovin).toHaveCount(1);
  const vn = groupCells(page, 1).filter({ hasText: "AL_VN" });
  if ((await vn.count()) > 0) await expect(vn.locator('[data-status="notRunning"]')).toHaveCount(1);
  const firstCampaign = groupCells(page, 1).first();
  await expect(firstCampaign.locator("[data-status]")).toHaveCount(1);
  await firstCampaign.getByRole("button", { name: "Copy campaign name" }).click();
  await expect(page.getByText("Copied")).toBeVisible();

  await expandFirst(page, 1);
  await expandFirst(page, 2);
  const dateCells = groupCells(page, 3);
  await expect(dateCells.getByTestId("group-chevron")).toHaveCount(0);
  await expect(page.locator(".ag-row-level-4")).toHaveCount(0);
  const dates = (await dateCells.allInnerTexts()).map((t) => t.trim().slice(0, 10));
  expect(dates[0]).toMatch(/^2026-12-17$/);
  expect(dates).toEqual([...dates].sort().reverse());
  await expect(dateCells.first()).toContainText("2026-12-17 (Thu)");
  await page.screenshot({ path: `${SHOTS}/expanded.png` });
});

test("expand all visible groups opens one more level per click, never past Date", async ({ page }) => {
  await runReport(page);
  const expandVisible = page.getByRole("button", { name: "Expand all visible groups" });

  await expandVisible.click();
  await expect(groupCells(page, 1).first()).toBeVisible();
  await expect(groupCells(page, 2)).toHaveCount(0);
  for (let i = 0; i < 3; i++) await expandVisible.click();
  await expect(groupCells(page, 3).first()).toBeVisible();
  await expect(page.locator(".ag-row-level-4")).toHaveCount(0);
});

test("sorting, View and Row Groups are written to the URL", async ({ page }) => {
  await runReport(page);

  await page.locator('.ag-header-cell[col-id="installs"] .ag-header-cell-label').click();
  await expect(page).toHaveURL(/sort=installs%3Aasc/);
  const installs = await columnValues(groupRows(page, 0), "installs");
  expect(installs).toEqual([...installs].sort((a, b) => a - b));

  await page.getByTestId("report-toolbar").getByText("Country", { exact: true }).click();
  await expect(page).toHaveURL(/view=country/);
  await expect(page.locator('.ag-header-cell[col-id="ag-Grid-AutoColumn"]')).toContainText("Country, Ad Network, Campaign, Date");
  await expect(groupCells(page, 0)).toHaveCount(2);
  await page.screenshot({ path: `${SHOTS}/view-country.png` });

  // Columns panel: removing Date from Row Groups makes Campaign the lowest level.
  await page.getByRole("tab", { name: "Columns" }).click();
  const rowGroups = page.getByRole("listbox", { name: "Row Groups" });
  // The panel redraws after the View change: wait for the new order before using it.
  await expect(rowGroups.getByRole("option").first()).toHaveAccessibleName(/^Country\./);
  const date = rowGroups.getByRole("option", { name: /^Date\./ });
  await date.focus();
  await date.press("Delete");
  await expect(page).toHaveURL(/groupBy=country%2Cnetwork%2Ccampaign/);
  await expect(page.getByTestId("report-toolbar").locator(".ant-segmented-item-selected")).toHaveText(["All"]);
});

test("hiding a column in the Columns panel is written to the URL", async ({ page }) => {
  await runReport(page);

  await page.getByRole("tab", { name: "Columns" }).click();
  await page.getByRole("textbox", { name: "Search columns" }).fill("Ad Network Installs");
  await page.locator(".ag-column-select-list .ag-column-select-column").filter({ hasText: "Ad Network Installs" }).locator("input[type=checkbox]").uncheck();
  await expect(page).toHaveURL(/columns=spend%2Cattinstalls/);
  await expect(page.locator('.ag-header-cell[col-id="installs"]')).toHaveCount(0);
});

test("the table follows dark mode", async ({ page }) => {
  await runReport(page);
  const grid = page.locator(".ag-root-wrapper").first();
  const lightBackground = await grid.evaluate((el) => getComputedStyle(el).backgroundColor);

  await page.getByRole("button", { name: "Switch to dark mode" }).click();

  await expect.poll(() => grid.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(lightBackground);
  await page.screenshot({ path: `${SHOTS}/dark.png` });
});

test("dragging Date to the top of Row Groups groups by date first (reference 02)", async ({ page }) => {
  await runReport(page);
  await page.getByRole("tab", { name: "Columns" }).click();
  const rowGroups = page.getByRole("listbox", { name: "Row Groups" });
  const date = rowGroups.getByRole("option", { name: /^Date\./ });
  await date.focus();
  await date.press("Delete");
  await expect(page).toHaveURL(/groupBy=network%2Ccampaign%2Ccountry/);

  const network = rowGroups.getByRole("option", { name: /^Ad Network\./ });
  const target = await network.boundingBox();
  await page.getByRole("textbox", { name: "Search columns" }).fill("Date");
  // AG Grid starts a drag from the item's handle, after the pointer has moved a few pixels.
  const source = page
    .locator(".ag-column-select-list .ag-column-select-column")
    .filter({ has: page.getByText("Date", { exact: true }) })
    .locator(".ag-drag-handle");
  // The list redraws while the search applies: take the handle's place once it is steady.
  await expect(source).toHaveCount(1);
  await expect(source).toBeVisible();
  // The box is null for a moment while the list redraws.
  let box: Awaited<ReturnType<typeof source.boundingBox>> = null;
  await expect.poll(async () => (box = await source.boundingBox())).not.toBeNull();
  const start = box!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 5 });
  await page.mouse.move(target!.x + 20, target!.y + 4, { steps: 20 });
  // A second move over the drop place lets AG Grid settle the insert position before the drop.
  await page.mouse.move(target!.x + 22, target!.y + 3, { steps: 3 });
  await expect(page.locator(".ag-dnd-ghost")).toBeVisible();
  await page.mouse.up();

  await expect(page).toHaveURL(/groupBy=date%2Cnetwork%2Ccampaign%2Ccountry/);
  await expect(groupCells(page, 0).first()).toContainText("2026-12-17 (Thu)");
  await page.getByRole("tab", { name: "Columns" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/02-group-by-date.png` });
});

test("a column filter on Cost keeps the Total equal to the rows left on screen, also in the CSV", async ({ page }) => {
  await runReport(page);
  const costs = await columnValues(groupRows(page, 0), "spend");
  const between = Math.round((costs[0]! + costs[1]!) / 2);

  await page.getByRole("tab", { name: "Filters" }).click();
  const panel = page.getByRole("tabpanel", { name: "Filters" });
  await panel.getByRole("button", { name: "Cost", exact: true }).click();
  await panel.getByRole("combobox", { name: "Cost Filtering Operator" }).click();
  await page.getByRole("option", { name: "Greater than", exact: true }).click();
  // Once a value is typed AG Grid adds a second condition with an input of the same name.
  const value = panel.getByRole("spinbutton", { name: "Cost Filter Value" }).first();
  await value.fill(String(between));

  await expect(groupRows(page, 0)).toHaveCount(1);
  await expect.poll(() => numberIn(totalRow(page), "spend")).toBeCloseTo(costs[0]!, 0);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const lines = (await readFile((await download.path())!, "utf8")).trim().split("\n");
  const cost = (line: string) => Number(line.split(",")[1]!.replaceAll('"', ""));
  expect(lines).toHaveLength(3);
  expect(cost(lines.at(-1)!)).toBeCloseTo(cost(lines[1]!), 6);

  // Clearing the filter brings the whole Total back.
  await value.fill("");
  await expect(groupRows(page, 0)).toHaveCount(2);
  await expect.poll(() => numberIn(totalRow(page), "spend")).toBeCloseTo(costs[0]! + costs[1]!, 0);
});
