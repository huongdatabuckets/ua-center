import { expect, test, type Page } from "@playwright/test";
import { CAMPAIGN_CENTER, LEAVES, groupCells, inDefaultRange, openWithUploadedCsv, pick } from "./helpers";

const SHOTS = "artifacts/step5";
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const summary = (page: Page) => page.getByTestId("report-grid");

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
  test.slow(); // the longest flow: several runs and navigations on a dev server shared by parallel workers
  await openWithUploadedCsv(page);

  // Default range: the last 8 days with data.
  await expect(page.getByPlaceholder("Start date")).toHaveValue("2026-12-10");
  await expect(page.getByPlaceholder("End date")).toHaveValue("2026-12-17");
  await page.screenshot({ path: `${SHOTS}/form.png` });

  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(page).toHaveURL(/dateRange=/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  await expect(groupCells(page, 0)).toHaveCount(2);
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
  await expect(groupCells(page, 0)).toHaveCount(2);
  await page.getByTestId("report-toolbar").getByText("Not running", { exact: true }).click();
  await expect(page).toHaveURL(/campaign=notRunning/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(withoutUnity.filter((r) => r.campaign === "AL_VN").length));

  // Back returns to the first run (toolbar changes replace the entry instead of adding one).
  await page.goBack();
  await expect(page).not.toHaveURL(/dimensionsFilters=/);
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  await expect(page.getByTestId("dimension-filter-0")).toContainText("Select a dimension");
});

test("a filter value too long for the link is refused with a reason instead of running without the filter", async ({ page }) => {
  const longName = `AL_${"x".repeat(254)}`;
  await openWithUploadedCsv(page, LEAVES.map((row) => (row.campaign === "AL_VN" ? { ...row, campaign: longName } : row)));
  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  const before = page.url();

  await pick(page, "Dimension", "Campaign");
  await pick(page, "Filter values", longName);
  await page.keyboard.press("Escape");

  await expect(page.getByTestId("form-problems")).toContainText("Filters: values must be at most 256 characters");
  await expect(page.getByRole("button", { name: "Run Report" })).toBeDisabled();
  // Refresh keeps the report on screen and never runs the refused filter.
  await page.getByTestId("report-toolbar").getByRole("button", { name: "Refresh" }).click();
  await expect(summary(page)).toHaveAttribute("data-rows", String(inDefaultRange.length));
  expect(page.url()).toBe(before);
});
