// Golden test (docs/SPEC.md "Kiểm số"): for every leaf of the real CSV exports declared in data/games.json, the
// app's leaf metrics (store fee 0, no maturity) must match the ratio columns Databuckets exports, to 1e-6.
// While a CSV has not been downloaded the test shows as "todo" in the summary: a skip is not a pass.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import { describe, expect, test } from "vitest";
import { parseGamesJson } from "../../../scripts/games-schema.mjs";
import { toLeafRow } from "../data/to-leaf-row";
import { leafAccumulator, sumOf } from "./accumulator";
import { aggregateRows } from "./aggregate";
import { metricValue } from "./derive";

/** GOLDEN_DATA_DIR lets the test run on another folder with the same layout (games.json + CSVs). */
const DATA_DIR = process.env.GOLDEN_DATA_DIR ?? join(process.cwd(), "data");
const TOLERANCE = 1e-6;

/** App metric id → Databuckets ratio column (reference/insight-81523-formulas.txt). */
const DATABUCKETS_COLUMNS: Readonly<Record<string, string>> = {
  ecpi: "eCPI_adnetwork", attecpi: "eCPI_att", ocvr: "IMP", ecpm: "eCPM", cvr: "CTI", ctr: "CTR", ecpc: "eCPC",
  ...Object.fromEntries([0, 1, 2, 3, 7, 14, 30].flatMap((n) => [
    [`d${n}ltv`, `LTV_D${n}`], [`d${n}roas`, `ROAS_D${n}`], [`d${n}`, `RRate_D${n}`],
  ])),
  ...Object.fromEntries([1, 3, 7, 14].flatMap((n) => [[`d${n}adltv`, `Ad_LTV_D${n}`], [`d${n}iapltv`, `IAP_LTV_D${n}`]])),
  paidrate: "Paid_Rate", arppu: "ARPPU", iaprpdau: "IAP_RPDAU", rpm: "RPM", rpdau: "RPDAU", ipdau: "IPDAU",
  totalrpdau: "Total_RPDAU", sessions: "avg_session", duration: "avg_playtime",
  interipdau: "Inter_IPDAU", interrpm: "Inter_RPM", interrpdau: "Inter_RPDAU",
  rewardipdau: "Reward_IPDAU", rewardrpm: "Reward_RPM", rewardrpdau: "Reward_RPDAU",
  otheripdau: "Other_IPDAU", otherrpm: "Other_RPM", otherrpdau: "Other_RPDAU",
};

const files = existsSync(join(DATA_DIR, "games.json"))
  ? parseGamesJson(readFileSync(join(DATA_DIR, "games.json"), "utf8")).flatMap((g) => g.files.map((f) => ({ game: g.id, file: f })))
  : [];
const present = files.filter(({ file }) => existsSync(join(DATA_DIR, file)));
const missingFiles = files.filter((f) => !present.includes(f));

const readDatabucketsNumber = (cell: string | undefined): number | null => {
  if (cell === undefined || cell.trim() === "") return null;
  const n = Number(cell);
  return Number.isFinite(n) ? n : null;
};

describe.skipIf(present.length === 0)("golden: real CSV exports", () => {
  test.each(present)("$game / $file: leaf metrics match Databuckets ratio columns", ({ file }) => {
    const parsed = Papa.parse<Record<string, string>>(readFileSync(join(DATA_DIR, file), "utf8"), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
    });
    const headers = new Set(parsed.meta.fields);
    const missing = Object.values(DATABUCKETS_COLUMNS).filter((c) => !headers.has(c));
    expect(missing, "ratio columns missing from the export").toEqual([]);

    const lastDataDate = Math.max(...parsed.data.map((r) => Number(r.date)));
    const ctx = { storeFeePct: 0, lastDataDate, applyMaturity: false };
    const mismatches: string[] = [];
    parsed.data.forEach((record, i) => {
      const acc = leafAccumulator(toLeafRow(record, `${file} row ${i + 2}`), ctx);
      for (const [id, column] of Object.entries(DATABUCKETS_COLUMNS)) {
        const expected = readDatabucketsNumber(record[column]);
        const actual = metricValue(id, acc);
        const same = expected === null || actual === null
          ? expected === actual || (expected === 0 && actual === null)
          : Math.abs(actual - expected) <= TOLERANCE * Math.max(1, Math.abs(expected));
        if (!same && mismatches.length < 20) mismatches.push(`row ${i + 2} ${id}: app ${actual} vs ${column} ${expected}`);
      }
    });
    expect(mismatches).toEqual([]);
  });

  test.each(present)("$game / $file: Total equals the CSV column sums", ({ file }) => {
    const parsed = Papa.parse<Record<string, string>>(readFileSync(join(DATA_DIR, file), "utf8"), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
    });
    const rows = parsed.data.map((r, i) => toLeafRow(r, `${file} row ${i + 2}`));
    const total = aggregateRows(rows, { storeFeePct: 0, lastDataDate: Math.max(...rows.map((r) => r.date)) });
    for (const column of ["costs", "install_adnetwork", "install_att", "acc_ad_rev", "acc_iap_rev"] as const) {
      const csvSum = rows.reduce((s, r) => s + r[column], 0);
      expect(sumOf(total, column), column).toBeCloseTo(csvSum, 6);
    }
  });
});

for (const { file } of missingFiles) {
  test.todo(`golden: waiting for data/${file} (download it from Databuckets, docs/DATA.md)`);
}
if (files.length === 0) test.todo("golden: data/games.json lists no CSV export");
