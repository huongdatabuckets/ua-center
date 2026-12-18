import { expect, test, type Page } from "@playwright/test";
import { makeSyntheticLeaves, toCsv, type SyntheticLeaf } from "../tests/fixtures/synthetic.ts";

const CAMPAIGN_CENTER = "/apps/slicemaster/campaign-center";
const LAST_DATE = 20261217;
const SHOTS = "artifacts/step5";

// AL_VN spends nothing on the last day, so it is "Not running"; the other campaigns are "Running".
const LEAVES: SyntheticLeaf[] = makeSyntheticLeaves({
  seed: 5,
  lastDate: LAST_DATE,
  days: 12,
  networks: [
    { network: "applovin", campaigns: ["AL_US", "AL_VN"] },
    { network: "unity", campaigns: ["UN_ALL"] },
  ],
  countries: ["US", "VN"],
}).map((row) => (row.campaign === "AL_VN" && row.date === LAST_DATE ? { ...row, costs: 0 } : row));

const DEFAULT_FROM = 20261210;
const inDefaultRange = LEAVES.filter((r) => Number(r.date) >= DEFAULT_FROM && Number(r.date) <= LAST_DATE);

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function openWithUploadedCsv(page: Page) {
  await page.goto("/");
  await page.getByTestId("game-card-slicemaster").locator('input[type="file"]').setInputFiles({
    name: "slicemaster.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(toCsv(LEAVES)),
  });
  await expect(page.getByText(/rows loaded for Slice Master/)).toBeVisible();
  // Client-side navigation keeps the uploaded CSV, which lives in memory for the session.
  await page.getByTestId("game-card-slicemaster").getByText("Slice Master").click();
  await expect(page).toHaveURL(CAMPAIGN_CENTER);
}

async function pick(page: Page, label: string, option: string) {
  // Click the select box itself: once it has a value, the shown value covers the search input.
  await page.locator(".ant-select").filter({ has: page.getByLabel(label, { exact: true }) }).last().click();
  await page.locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${option}"]`).click();
}

const summary = (page: Page) => page.getByTestId("report-summary");

test("without data the form says where to get the CSV and cannot run", async ({ page }) => {
  await page.goto(CAMPAIGN_CENTER);

  await expect(page.getByTestId("data-missing")).toContainText("has not been added yet");
  await expect(page.getByTestId("tab-campaign-intel").getByText("Super")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run Report" })).toBeDisabled();
  await expect(page.getByTestId("report-toolbar")).toHaveCount(0);
});

test("a link with broken settings says which ones were reset", async ({ page }) => {
  await page.goto(`${CAMPAIGN_CENTER}?dateRange=%25%25&view=skan&storeFee=500`);

  const issues = page.getByTestId("link-issues");
  await expect(issues).toContainText("dateRange:");
  await expect(issues).toContainText("view: must be one of default, country");
  await expect(issues).toContainText("storeFee: must be a number from 0 to 100");
});

test("a shared link fills the form and the toolbar", async ({ page }) => {
  const query = new URLSearchParams({
    dateRange: b64({ from: "2026-12-11", to: "2026-12-16" }),
    storeFee: "15",
    dimensionsFilters: b64([{ dimension: "network", op: "notEqual", values: ["unity"] }]),
    metricsFilters: b64([{ metricId: "spend", min: 10, max: null }]),
    campaign: "running",
    view: "country",
  });

  await page.goto(`${CAMPAIGN_CENTER}?${query}`);

  await expect(page.getByPlaceholder("Start date")).toHaveValue("2026-12-11");
  await expect(page.getByPlaceholder("End date")).toHaveValue("2026-12-16");
  await expect(page.getByLabel("Store fee %")).toHaveValue("15");
  const dimensionLine = page.getByTestId("dimension-filter-0");
  await expect(dimensionLine).toContainText("Ad Network");
  await expect(dimensionLine).toContainText("not equal");
  await expect(dimensionLine).toContainText("unity");
  await expect(page.getByTestId("metric-filter-0")).toContainText("Cost");
  await expect(page.getByRole("spinbutton", { name: "Min" })).toHaveValue("10");
  const toolbar = page.getByTestId("report-toolbar");
  await expect(toolbar.locator(".ant-segmented-item-selected")).toHaveText(["Running", "Country"]);
});

test("Run Report, filters, toolbar and Back all follow the URL", async ({ page }) => {
  await openWithUploadedCsv(page);

  // Default range: the last 8 days with data.
  await expect(page.getByPlaceholder("Start date")).toHaveValue("2026-12-10");
  await expect(page.getByPlaceholder("End date")).toHaveValue("2026-12-17");
  await page.screenshot({ path: `${SHOTS}/form.png` });

  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(page).toHaveURL(/dateRange=/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  await expect(summary(page)).toContainText("2 network groups");
  await page.screenshot({ path: `${SHOTS}/after-run.png` });

  // A not-equal filter runs only after Run Report.
  await pick(page, "Dimension", "Ad Network");
  await pick(page, "Operator", "not equal");
  await pick(page, "Filter values", "Unity");
  await page.keyboard.press("Escape");
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(page).toHaveURL(/dimensionsFilters=/);
  const withoutUnity = inDefaultRange.filter((r) => r.network !== "unity");
  await expect(summary(page)).toHaveAttribute("data-rows", String(withoutUnity.length));

  // Toolbar choices apply at once.
  await page.getByTestId("report-toolbar").getByText("Country", { exact: true }).click();
  await expect(page).toHaveURL(/view=country/);
  await expect(summary(page)).toContainText("2 country groups");
  await page.getByTestId("report-toolbar").getByText("Not running", { exact: true }).click();
  await expect(page).toHaveURL(/campaign=notRunning/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(withoutUnity.filter((r) => r.campaign === "AL_VN").length));

  // Back returns to the first run (toolbar changes replace the entry instead of adding one).
  await page.goBack();
  await expect(page).not.toHaveURL(/dimensionsFilters=/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  await expect(page.getByTestId("dimension-filter-0")).toContainText("Select a dimension");
});
