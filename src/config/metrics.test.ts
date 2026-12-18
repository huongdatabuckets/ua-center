// Every available metric against its docs/DATA.md formula, on one leaf where each column has its own value.
import { expect, test } from "vitest";
import { leaf } from "../../tests/fixtures/leaf.ts";
import { leafAccumulator } from "@/lib/metrics/accumulator";
import { metricValue } from "@/lib/metrics/derive";
import { AVAILABLE_METRICS, METRICS } from "./metrics";

const R = leaf({
  costs: 500, install_adnetwork: 200, install_att: 160, impressions: 80_000, clicks: 900,
  Ad_rev_D0: 10, IAP_rev_D0: 2, users_D0: 160, Ad_rev_D1: 20, IAP_rev_D1: 4, users_D1: 70,
  Ad_rev_D2: 26, IAP_rev_D2: 5, users_D2: 50, Ad_rev_D3: 30, IAP_rev_D3: 6, users_D3: 40,
  Ad_rev_D7: 45, IAP_rev_D7: 9, users_D7: 25, Ad_rev_D14: 60, IAP_rev_D14: 12, users_D14: 15,
  Ad_rev_D30: 80, IAP_rev_D30: 16, users_D30: 8,
  acc_ad_rev: 90, acc_iap_rev: 18, cohort_paid_users: 6,
  dau: 400, session_total: 1_200, time_total: 96_000, ad_rev: 33, ad_cnt: 4_000,
  inter_rev: 20, inter_cnt: 1_000, reward_rev: 10, reward_cnt: 2_500, other_rev: 3, other_cnt: 500,
  iap_rev: 7, iap_cnt: 3, daily_paid_users: 2, cohort_age: 30,
});
const ACC = leafAccumulator(R, { storeFeePct: 0, lastDataDate: R.date });

const cohortFormulas = Object.fromEntries(
  ([0, 1, 2, 3, 7, 14, 30] as const).flatMap((n) => {
    const ad = R[`Ad_rev_D${n}`];
    const iap = R[`IAP_rev_D${n}`];
    return [
      [`d${n}ltv`, (ad + iap) / R.install_att],
      [`d${n}roas`, (100 * (ad + iap)) / R.costs],
      [`d${n}`, (100 * R[`users_D${n}`]) / R.install_att],
      [`d${n}adltv`, ad / R.install_att],
      [`d${n}iapltv`, iap / R.install_att],
    ];
  }),
);

const EXPECTED: Record<string, number> = {
  ...cohortFormulas,
  spend: R.costs, installs: R.install_adnetwork, attinstalls: R.install_att,
  ecpi: R.costs / R.install_adnetwork, attecpi: R.costs / R.install_att,
  adrevenue: R.acc_ad_rev, iaprevenue: R.acc_iap_rev, medadrevenue: R.ad_rev, mediaprevenue: R.iap_rev,
  activeusers: R.dau, duration: R.time_total / R.dau / 60, sessions: R.session_total / R.dau,
  ocvr: (1000 * R.install_adnetwork) / R.impressions, ecpm: (1000 * R.costs) / R.impressions,
  cvr: (100 * R.install_adnetwork) / R.clicks, impressions: R.impressions, ctr: (100 * R.clicks) / R.impressions,
  clicks: R.clicks, ecpc: R.costs / R.clicks, rpdau: R.ad_rev / R.dau, ipdau: R.ad_cnt / R.dau,
  rpm: (1000 * R.ad_rev) / R.ad_cnt, paidusers: R.daily_paid_users, paidrate: (100 * R.cohort_paid_users) / R.install_att,
  interipdau: R.inter_cnt / R.dau, interrpm: (1000 * R.inter_rev) / R.inter_cnt, interrpdau: R.inter_rev / R.dau,
  rewardipdau: R.reward_cnt / R.dau, rewardrpm: (1000 * R.reward_rev) / R.reward_cnt, rewardrpdau: R.reward_rev / R.dau,
  otheripdau: R.other_cnt / R.dau, otherrpm: (1000 * R.other_rev) / R.other_cnt, otherrpdau: R.other_rev / R.dau,
  arppu: R.acc_iap_rev / R.cohort_paid_users, iaprpdau: R.iap_rev / R.dau, totalrpdau: (R.ad_rev + R.iap_rev) / R.dau,
};

test.each(AVAILABLE_METRICS.map((m) => [m.id]))("%s matches its DATA.md formula", (id) => {
  expect(EXPECTED[id], `no expected value written for ${id}`).toBeDefined();
  expect(metricValue(id, ACC)).toBeCloseTo(EXPECTED[id]!, 10);
});

test("unavailable metrics always give a blank cell", () => {
  for (const m of METRICS.filter((x) => !x.available)) {
    expect(metricValue(m, ACC), m.id).toBeNull();
    expect(m.value(ACC), m.id).toBeNull();
  }
});

test("unknown metric ids are rejected", () => {
  expect(() => metricValue("nope", ACC)).toThrow(/nope/);
});
