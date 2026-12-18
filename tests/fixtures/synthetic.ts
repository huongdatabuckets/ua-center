// SYNTHETIC test data. Made-up numbers with realistic shapes, used ONLY by tests and the dev-only grid spike.
// Never show these on a real page. Columns follow docs/DATA.md "Cột bảng lá".
import Papa from "papaparse";

export const COHORT_MILESTONES = [0, 1, 2, 3, 7, 14, 30] as const;

const COHORT_COLUMNS = COHORT_MILESTONES.flatMap((n) => [`Ad_rev_D${n}`, `IAP_rev_D${n}`, `users_D${n}`]);

export const LEAF_COLUMNS = [
  "network", "campaign", "country", "date",
  "costs", "install_adnetwork", "install_att", "impressions", "clicks",
  ...COHORT_COLUMNS,
  "acc_ad_rev", "acc_iap_rev", "cohort_paid_users",
  "dau", "session_total", "time_total", "ad_rev", "ad_cnt",
  "inter_rev", "inter_cnt", "reward_rev", "reward_cnt", "other_rev", "other_cnt",
  "iap_rev", "iap_cnt", "daily_paid_users",
  "cohort_age",
] as const;

export type SyntheticLeaf = Record<string, string | number>;

export interface SyntheticOptions {
  seed: number;
  /** Last data date, yyyymmdd. */
  lastDate: number;
  days: number;
  networks: { network: string; campaigns: string[] }[];
  countries: string[];
}

const DAY_MS = 86_400_000;

/** Small deterministic PRNG (mulberry32). */
function makeRandom(seed: number): (min: number, max: number) => number {
  let state = seed >>> 0;
  return (min, max) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const unit = ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    return min + unit * (max - min);
  };
}

const round = (value: number, digits = 6) => Number(value.toFixed(digits));

function shiftDate(yyyymmdd: number, deltaDays: number): number {
  const s = String(yyyymmdd);
  const ms = Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8))) + deltaDays * DAY_MS;
  const d = new Date(ms);
  return d.getUTCFullYear() * 10_000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

/** Cumulative revenue multiplier for cohort day n (day 0 = 1). */
const revenueCurve = (n: number) => (1 + n) ** 0.6;
/** Share of installs still active on day n. */
const retention = (n: number) => (n === 0 ? 1 : 0.45 / Math.sqrt(n));

function makeLeaf(
  random: ReturnType<typeof makeRandom>,
  dims: { network: string; campaign: string; country: string; date: number; age: number },
): SyntheticLeaf {
  const paid = dims.network !== "organic";
  const installAtt = Math.round(random(5, 300));
  const installNetwork = paid ? Math.round(installAtt * random(0.9, 1.1)) : 0;
  const costs = paid ? round(installNetwork * random(0.5, 4), 4) : 0;
  const impressions = paid ? Math.round(installNetwork * random(100, 400)) : 0;
  const adArpu = installAtt * random(0.02, 0.15);
  const iapArpu = installAtt * random(0, 0.05);

  const cohort: SyntheticLeaf = {};
  for (const n of COHORT_MILESTONES) {
    const reached = Math.min(n, dims.age);
    cohort[`Ad_rev_D${n}`] = round(adArpu * revenueCurve(reached));
    cohort[`IAP_rev_D${n}`] = round(iapArpu * revenueCurve(reached));
    cohort[`users_D${n}`] = n > dims.age ? 0 : Math.round(installAtt * retention(n));
  }

  const dau = Math.round(installAtt * random(2, 4));
  const adCnt = Math.round(dau * random(5, 15));
  const adRev = round((adCnt * random(5, 20)) / 1000);
  const iapCnt = Math.round(dau * random(0, 0.02));

  return {
    network: dims.network, campaign: dims.campaign, country: dims.country, date: dims.date,
    costs, install_adnetwork: installNetwork, install_att: installAtt,
    impressions, clicks: paid ? Math.round(impressions * random(0.01, 0.05)) : 0,
    ...cohort,
    acc_ad_rev: round(adArpu * revenueCurve(dims.age)),
    acc_iap_rev: round(iapArpu * revenueCurve(dims.age)),
    cohort_paid_users: Math.round(installAtt * random(0.01, 0.04)),
    dau, session_total: Math.round(dau * random(2, 5)), time_total: Math.round(dau * random(300, 1500)),
    ad_rev: adRev, ad_cnt: adCnt,
    inter_rev: round(adRev * 0.6), inter_cnt: Math.round(adCnt * 0.5),
    reward_rev: round(adRev * 0.3), reward_cnt: Math.round(adCnt * 0.2),
    other_rev: round(adRev * 0.1), other_cnt: Math.round(adCnt * 0.3),
    iap_rev: round(iapCnt * random(1, 10)), iap_cnt: iapCnt, daily_paid_users: iapCnt,
    cohort_age: dims.age,
  };
}

export function makeSyntheticLeaves(options: SyntheticOptions): SyntheticLeaf[] {
  const random = makeRandom(options.seed);
  return options.networks.flatMap(({ network, campaigns }) =>
    campaigns.flatMap((campaign) =>
      options.countries.flatMap((country) =>
        Array.from({ length: options.days }, (_, i) => {
          const age = options.days - 1 - i;
          return makeLeaf(random, { network, campaign, country, date: shiftDate(options.lastDate, -age), age });
        }),
      ),
    ),
  );
}

const LARGE_COUNTRIES = ["US", "UK", "DE", "FR", "BR", "JP", "KR", "CA", "AU", "IN",
  "MX", "IT", "ES", "PL", "TR", "ID", "TH", "VN", "PH", "ZZ"];

/** ≥ 20,000 leaves (6 networks × 10 campaigns × 20 countries × 19 days) for performance checks. */
export function makeLargeSyntheticLeaves(seed = 1): SyntheticLeaf[] {
  const paidNetworks = ["applovin", "unity", "googleadwords_int", "tiktokglobal_int", "mintegral_int"];
  const networks = [
    ...paidNetworks.map((network) => ({
      network,
      campaigns: Array.from({ length: 10 }, (_, i) => `${network.slice(0, 3).toUpperCase()}_Campaign_${i + 1}`),
    })),
    { network: "organic", campaigns: Array.from({ length: 10 }, (_, i) => (i === 0 ? "none" : `organic_src_${i}`)) },
  ];
  return makeSyntheticLeaves({ seed, lastDate: 20261217, days: 19, networks, countries: LARGE_COUNTRIES });
}

export function toCsv(rows: readonly SyntheticLeaf[]): string {
  return Papa.unparse({ fields: [...LEAF_COLUMNS], data: rows.map((row) => LEAF_COLUMNS.map((c) => row[c])) });
}
