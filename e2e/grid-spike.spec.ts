// Spike checks for AG Grid 37 behaviours the real table (step 6) depends on. Runs on SYNTHETIC data.
import { expect, test, type Locator, type Page } from "@playwright/test";

const SPIKE_URL = "/dev/grid-spike";

// AG Grid 37 DOM: one .ag-row element holds both pinned-left and scrolling cells.
const groupRows = (page: Page, level: number) => page.locator(`.ag-grid-scrolling-rows .ag-row-level-${level}`);
const pinnedGroupCells = (page: Page, level: number) =>
  page.locator(`.ag-grid-scrolling-rows .ag-row-level-${level} [col-id="ag-Grid-AutoColumn"]`);

async function expandFirst(page: Page, level: number): Promise<Locator> {
  const cell = pinnedGroupCells(page, level).first();
  await cell.getByTestId("group-chevron").click();
  return cell;
}

async function costOf(row: Locator): Promise<number> {
  const text = (await row.locator('[col-id="costs"]').innerText()).replace(/[^0-9.-]/g, "");
  return text === "" ? 0 : Number(text);
}

test.beforeEach(async ({ page }) => {
  await page.goto(SPIKE_URL);
  // First dev-server compile of the page can take a while when several workers hit it at once.
  await expect(page.getByTestId("spike-ready")).toHaveText(/rows: \d+/, { timeout: 60_000 });
});

test("paginates on top-level groups only", async ({ page }) => {
  await expect(page.locator(".ag-paging-row-summary-panel")).toContainText("of 6");
});

test("lowest group level (Date) has no expand chevron and leaf rows never render", async ({ page }) => {
  await expandFirst(page, 0);
  await expandFirst(page, 1);
  await expandFirst(page, 2);

  await expect(pinnedGroupCells(page, 3).first()).toBeVisible();
  await expect(pinnedGroupCells(page, 3).getByTestId("group-chevron")).toHaveCount(0);
  await expect(page.locator(".ag-row-level-4")).toHaveCount(0);
});

test("Date level keeps the newest date on top even when sorted by Cost", async ({ page }) => {
  await expandFirst(page, 0);
  await expandFirst(page, 1);
  await expandFirst(page, 2);
  // allInnerTexts does not wait: let the Date rows render first.
  await expect(pinnedGroupCells(page, 3).first()).toBeVisible();

  const dates = (await pinnedGroupCells(page, 3).allInnerTexts()).map((t) => Number(t.trim()));
  expect(dates.length).toBeGreaterThan(1);
  expect(dates).toEqual([...dates].sort((a, b) => b - a));
});

test("top-level groups are sorted by aggregated Cost, descending", async ({ page }) => {
  const rows = groupRows(page, 0);
  const costs: number[] = [];
  for (let i = 0; i < (await rows.count()); i++) costs.push(await costOf(rows.nth(i)));

  expect(costs).toEqual([...costs].sort((a, b) => b - a));
});

test("grand total row is pinned at the bottom and equals the sum of top-level groups", async ({ page }) => {
  const total = page.locator(".ag-grid-pinned-bottom-rows .ag-row").first();
  await expect(total).toContainText("Total");

  const rows = groupRows(page, 0);
  let sum = 0;
  for (let i = 0; i < (await rows.count()); i++) sum += await costOf(rows.nth(i));
  expect(await costOf(total)).toBeCloseTo(sum, 0);
});

test("ratio with cohort maturity is recomputed from sums at group level", async ({ page }) => {
  await expect(page.getByTestId("ltv-check")).toHaveText("ltv-check: ok");
});

test("column filter applies to aggregated group values (groupAggFiltering)", async ({ page }) => {
  await page.getByRole("button", { name: "Filter Cost > 100000" }).click();

  const rows = groupRows(page, 0);
  // setColumnFilterModel is async: wait until the zero-cost organic group is filtered out.
  await expect(rows.filter({ hasText: "organic" })).toHaveCount(0);
  await expect(rows).toHaveCount(5);
  for (let i = 0; i < (await rows.count()); i++) expect(await costOf(rows.nth(i))).toBeGreaterThan(100_000);
});

test("expand all visible groups opens one more level per click and never the lowest level", async ({ page }) => {
  const expandVisible = page.getByRole("button", { name: "Expand all visible groups" });

  await expandVisible.click();
  await expect(pinnedGroupCells(page, 1).first()).toBeVisible();
  await expect(pinnedGroupCells(page, 2)).toHaveCount(0);

  await expandVisible.click();
  await expandVisible.click();
  await expandVisible.click();
  await expect(pinnedGroupCells(page, 3).first()).toBeVisible();
  await expect(page.locator(".ag-row-level-4")).toHaveCount(0);
});

test("CSV export follows opened levels, skips leaves, keeps the total row", async ({ page }) => {
  await expandFirst(page, 0);

  await page.getByRole("button", { name: "Preview export" }).click();
  const csv = await page.getByTestId("export-preview").innerText();
  const lines = csv.trim().split("\n");

  // header + 6 networks + campaigns of the first network (10) + total
  expect(lines[0]).toContain("Cost");
  expect(lines).toHaveLength(1 + 6 + 10 + 1);
  expect(lines.at(-1)).toContain("Total");
});
