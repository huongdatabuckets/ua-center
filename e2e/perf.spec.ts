// docs/SPEC.md "Kiểm số · Hiệu năng": 20,000 leaf rows, run the report and open a group in under 1 second.
// All 20,000 leaves fall inside the default Date Range (last 8 days), so the whole set is grouped and painted.
import { expect, test, type Page } from "@playwright/test";
import { makeSyntheticLeaves, toCsv } from "../tests/fixtures/synthetic.ts";
import { CAMPAIGN_CENTER, LAST_DATE, groupCells } from "./helpers";

const BUDGET_MS = 1_000;
const DAYS = 8;
const NETWORKS = Array.from({ length: 10 }, (_, n) => ({
  network: `net${n}`,
  campaigns: Array.from({ length: 10 }, (_, c) => `N${n}_C${c}`),
}));
const COUNTRIES = ["US", "VN", "GB", "DE", "FR", "JP", "KR", "BR", "IN", "ID", "TH", "PH", "MX", "CA", "AU", "IT", "ES", "NL", "PL", "TR", "SA", "AE", "EG", "NG", "ZA"];
const LEAVES = makeSyntheticLeaves({ seed: 8, lastDate: LAST_DATE, days: DAYS, networks: NETWORKS, countries: COUNTRIES });

/** Milliseconds from a click to the first frame where the result shows; -1 when it never does within 10 s. */
function timeInPage(page: Page, action: "run" | "open"): Promise<number> {
  return page.evaluate((what) => {
    const grid = document.querySelector('[data-testid="report-grid"]')!;
    const started = performance.now();
    let sawLoading = false;
    const isDone = () => {
      if (what === "open") return grid.querySelector(".ag-row-level-1") !== null;
      if (grid.getAttribute("data-loading") === "true") sawLoading = true;
      return sawLoading && grid.getAttribute("data-loading") === "false" && grid.querySelectorAll(".ag-row-level-0").length >= 10;
    };
    const target =
      what === "run"
        ? [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Run Report")
        : grid.querySelector('.ag-row-level-0 [data-testid="group-chevron"]');
    (target as HTMLButtonElement).click();
    return new Promise<number>((resolve) => {
      const tick = () => {
        const elapsed = performance.now() - started;
        if (isDone()) resolve(elapsed);
        else if (elapsed > 10_000) resolve(-1);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, action);
}

test.skip(process.env.E2E_PROD !== "1", "timed on the production build only: npm run e2e:perf");

test("20,000 leaf rows: Run Report and opening a group each take under 1 second", async ({ page }) => {
  test.slow();
  expect(LEAVES).toHaveLength(20_000);

  await page.goto("/");
  await page.getByTestId("game-card-slicemaster").locator('input[type="file"]').setInputFiles({
    name: "slicemaster.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(toCsv(LEAVES)),
  });
  await expect(page.getByText(/20,000 rows loaded/)).toBeVisible();
  await page.getByTestId("game-card-slicemaster").getByText("Slice Master").click();
  await expect(page).toHaveURL(CAMPAIGN_CENTER);

  // Warm-up run: the first one also downloads and compiles the grid code, which is not report time.
  await page.getByRole("button", { name: "Run Report" }).click();
  await expect(groupCells(page, 0)).toHaveCount(10);
  await expect(page.getByTestId("report-grid")).toHaveAttribute("data-rows", "20000");

  // A new store fee makes every leaf accumulator be rebuilt: the heaviest Run. Timed inside the page, frame by
  // frame, from the click until the grid has left its loading state and shows the groups again.
  await page.getByLabel("Store fee %").fill("15");
  const runMs = await timeInPage(page, "run");
  const openMs = await timeInPage(page, "open");

  test.info().annotations.push({ type: "perf", description: `run ${Math.round(runMs)} ms, open group ${Math.round(openMs)} ms` });
  console.log(`PERF run=${Math.round(runMs)}ms open=${Math.round(openMs)}ms`);
  expect(runMs).toBeGreaterThan(0);
  expect(openMs).toBeGreaterThan(0);
  expect(runMs).toBeLessThan(BUDGET_MS);
  expect(openMs).toBeLessThan(BUDGET_MS);
});
