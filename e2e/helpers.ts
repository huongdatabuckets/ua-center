// Shared e2e setup: synthetic leaves uploaded through Load CSV (data/ is never written by tests).
import { expect, type Page } from "@playwright/test";
import { makeSyntheticLeaves, toCsv, type SyntheticLeaf } from "../tests/fixtures/synthetic.ts";

export const CAMPAIGN_CENTER = "/apps/slicemaster/campaign-center";
export const LAST_DATE = 20261217;
export const DEFAULT_FROM = 20261210;

// AL_VN spends nothing on the last day, so it is "Not running"; the other campaigns are "Running".
export const LEAVES: SyntheticLeaf[] = makeSyntheticLeaves({
  seed: 5,
  lastDate: LAST_DATE,
  days: 12,
  networks: [
    { network: "applovin", campaigns: ["AL_US", "AL_VN"] },
    { network: "unity", campaigns: ["UN_ALL"] },
  ],
  countries: ["US", "VN"],
}).map((row) => (row.campaign === "AL_VN" && row.date === LAST_DATE ? { ...row, costs: 0 } : row));

export const inDefaultRange = LEAVES.filter((r) => Number(r.date) >= DEFAULT_FROM && Number(r.date) <= LAST_DATE);

export async function openWithUploadedCsv(page: Page, leaves: readonly SyntheticLeaf[] = LEAVES) {
  await page.goto("/");
  await page.getByTestId("game-card-slicemaster").locator('input[type="file"]').setInputFiles({
    name: "slicemaster.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(toCsv([...leaves])),
  });
  await expect(page.getByText(/rows loaded for Slice Master/)).toBeVisible();
  // Client-side navigation keeps the uploaded CSV, which lives in memory for the session.
  await page.getByTestId("game-card-slicemaster").getByText("Slice Master").click();
  await expect(page).toHaveURL(CAMPAIGN_CENTER);
}

export async function pick(page: Page, label: string, option: string) {
  // Click the select box itself: once it has a value, the shown value covers the search input.
  await page.locator(".ant-select").filter({ has: page.getByLabel(label, { exact: true }) }).last().click();
  await page.locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${option}"]`).click();
}

// AG Grid 37 DOM: one .ag-row element holds both pinned-left and scrolling cells.
export const groupRows = (page: Page, level: number) => page.locator(`.ag-grid-scrolling-rows .ag-row-level-${level}`);
export const groupCells = (page: Page, level: number) =>
  page.locator(`.ag-grid-scrolling-rows .ag-row-level-${level} [col-id="ag-Grid-AutoColumn"]`);
