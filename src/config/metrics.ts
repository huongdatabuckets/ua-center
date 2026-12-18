// Metric registry: one entry per Cost Center column (`id` = Cost Center `field`), in Cost Center order.
// Formulas from docs/DATA.md "Chỉ số"; heat hues from reference/COSTCENTER-UI.md. Columns without data yet are kept
// with available: false so Phase 2 can switch them on. Never add a metric without a formula in DATA.md.
import { COHORT_MILESTONES, type CohortMilestone } from "@/lib/data/columns";
import { matureOf, sumOf, type Accumulator } from "@/lib/metrics/accumulator";
import { ratio } from "@/lib/metrics/ratio";

export type MetricFormat = "usd" | "int" | "pct" | "d2";
export type MetricPaint = { readonly kind: "bar" } | { readonly kind: "heat"; readonly hue: number } | { readonly kind: "none" };

export interface MetricDef {
  readonly id: string;
  /** Main header line, e.g. "Installs". */
  readonly name: string;
  /** Grey italic line above the name, e.g. "Attributed". */
  readonly prefix?: string;
  /** Tooltip text of the ? icon. */
  readonly help: string;
  readonly format: MetricFormat;
  readonly paint: MetricPaint;
  /** Cohort milestone: the metric only uses cohorts aged ≥ n. */
  readonly milestone?: CohortMilestone;
  readonly available: boolean;
  readonly value: (acc: Accumulator) => number | null;
}

const BAR: MetricPaint = { kind: "bar" };
const NONE: MetricPaint = { kind: "none" };
const heat = (hue: number): MetricPaint => ({ kind: "heat", hue });
/** Hue for columns Cost Center showed no numbers for when measured (OPEN-QUESTIONS #6). */
const UNMEASURED_HUE = 210;
const HUE = { ecpi: 190, ltv: 165, roas: 340, rr: 208, dau: 175, ipm: 65, ecpm: 80, rpm: 270, ipdau: 315, rpdau: 290 } as const;
const PER_MILLE = 1000;
const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;

const metric = (spec: Omit<MetricDef, "available">): MetricDef => ({ available: true, ...spec });

/** Cost Center column with no data source yet: listed, never shown in Phase 1. */
const unavailable = (id: string, name: string, prefix?: string): MetricDef => ({
  id, name, prefix, help: "Chưa có dữ liệu trên UA Center", format: "d2", paint: NONE, available: false, value: () => null,
});

const s = sumOf;

const cohort = (n: CohortMilestone) => ({
  ltv: metric({
    id: `d${n}ltv`, name: `LTV D${n}`, milestone: n, format: "usd", paint: heat(HUE.ltv),
    help: `Doanh thu (ad + IAP) cộng dồn tới ngày ${n} / Attributed Installs, chỉ cohort đủ ${n} ngày`,
    value: (a) => ratio(matureOf(a, n).adRev + matureOf(a, n).iapRev, matureOf(a, n).installs),
  }),
  roas: metric({
    id: `d${n}roas`, name: `ROAS D${n}`, milestone: n, format: "pct", paint: heat(HUE.roas),
    help: `Doanh thu cộng dồn tới ngày ${n} / Cost, chỉ cohort đủ ${n} ngày`,
    value: (a) => ratio(matureOf(a, n).adRev + matureOf(a, n).iapRev, matureOf(a, n).costs, PERCENT),
  }),
  rr: metric({
    id: `d${n}`, name: `RR D${n}`, milestone: n, format: "pct", paint: heat(HUE.rr),
    help: `User còn hoạt động ở ngày ${n} / Attributed Installs, chỉ cohort đủ ${n} ngày`,
    value: (a) => ratio(matureOf(a, n).users, matureOf(a, n).installs, PERCENT),
  }),
  adLtv: metric({
    id: `d${n}adltv`, name: `Ad LTV D${n}`, milestone: n, format: "usd", paint: heat(HUE.ltv),
    help: `Doanh thu quảng cáo cộng dồn tới ngày ${n} / Attributed Installs, chỉ cohort đủ ${n} ngày`,
    value: (a) => ratio(matureOf(a, n).adRev, matureOf(a, n).installs),
  }),
  iapLtv: metric({
    id: `d${n}iapltv`, name: `IAP LTV D${n}`, milestone: n, format: "usd", paint: heat(HUE.ltv),
    help: `Doanh thu IAP (đã trừ store fee) cộng dồn tới ngày ${n} / Attributed Installs, chỉ cohort đủ ${n} ngày`,
    value: (a) => ratio(matureOf(a, n).iapRev, matureOf(a, n).installs),
  }),
});

const C = Object.fromEntries(COHORT_MILESTONES.map((n) => [n, cohort(n)])) as Record<CohortMilestone, ReturnType<typeof cohort>>;
/** DATA.md lists Ad / IAP LTV only for these milestones. */
const SPLIT_LTV_MILESTONES = [1, 3, 7, 14] as const;

type AdFormat = "inter" | "reward" | "other";
const adFormat = (key: AdFormat, label: string, note = "") => [
  metric({
    id: `${key}ipdau`, name: "IPDAU", prefix: label, format: "d2", paint: heat(HUE.ipdau),
    help: `Lượt hiển thị ${label}${note} / DAU`, value: (a) => ratio(s(a, `${key}_cnt`), s(a, "dau")),
  }),
  metric({
    id: `${key}rpm`, name: "RPM", prefix: label, format: "usd", paint: heat(HUE.rpm),
    help: `Doanh thu ${label}${note} trên 1000 lượt hiển thị`, value: (a) => ratio(s(a, `${key}_rev`), s(a, `${key}_cnt`), PER_MILLE),
  }),
  metric({
    id: `${key}rpdau`, name: "RPDAU", prefix: label, format: "usd", paint: heat(HUE.rpdau),
    help: `Doanh thu ${label}${note} / DAU`, value: (a) => ratio(s(a, `${key}_rev`), s(a, "dau")),
  }),
];

export const METRICS: readonly MetricDef[] = [
  unavailable("bid", "Bid"),
  unavailable("totalbudget", "Total Budget"),
  unavailable("dailybudget", "Daily Budget"),
  metric({ id: "spend", name: "Cost", format: "usd", paint: BAR, help: "Chi phí UA (USD) theo ngày phát sinh", value: (a) => s(a, "costs") }),
  metric({ id: "installs", name: "Installs", prefix: "Ad Network", format: "int", paint: BAR, help: "Install do network báo", value: (a) => s(a, "install_adnetwork") }),
  metric({ id: "attinstalls", name: "Installs", prefix: "Attributed", format: "int", paint: BAR, help: "Install AppsFlyer theo ngày cài", value: (a) => s(a, "install_att") }),
  unavailable("skaninstalls", "Installs", "SKAN"),
  metric({ id: "ecpi", name: "eCPI", prefix: "Ad Network", format: "usd", paint: heat(HUE.ecpi), help: "Cost / Ad Network Installs", value: (a) => ratio(s(a, "costs"), s(a, "install_adnetwork")) }),
  metric({ id: "attecpi", name: "eCPI", prefix: "Attributed", format: "usd", paint: heat(HUE.ecpi), help: "Cost / Attributed Installs", value: (a) => ratio(s(a, "costs"), s(a, "install_att")) }),
  unavailable("skanecpi", "eCPI", "SKAN"),
  ...COHORT_MILESTONES.map((n) => C[n].ltv),
  ...COHORT_MILESTONES.map((n) => C[n].roas),
  ...COHORT_MILESTONES.map((n) => C[n].rr),
  metric({ id: "adrevenue", name: "Acc. Ad Revenue", format: "usd", paint: BAR, help: "Doanh thu quảng cáo cộng dồn của cohort tới hôm nay", value: (a) => s(a, "acc_ad_rev") }),
  metric({ id: "iaprevenue", name: "Acc. IAP Revenue", format: "usd", paint: BAR, help: "Doanh thu IAP (đã trừ store fee) cộng dồn của cohort tới hôm nay", value: (a) => s(a, "acc_iap_rev") }),
  metric({ id: "medadrevenue", name: "Ad Revenue", format: "usd", paint: BAR, help: "Doanh thu quảng cáo phát sinh trong ngày", value: (a) => s(a, "ad_rev") }),
  metric({ id: "mediaprevenue", name: "IAP Revenue", format: "usd", paint: BAR, help: "Doanh thu IAP (đã trừ store fee) phát sinh trong ngày", value: (a) => s(a, "iap_rev") }),
  metric({ id: "activeusers", name: "DAU", format: "int", paint: heat(HUE.dau), help: "Trung bình user hoạt động mỗi ngày (tổng user-ngày / số ngày)", value: (a) => ratio(s(a, "dau"), a.dates.size) }),
  metric({ id: "duration", name: "Play Time", format: "d2", paint: heat(UNMEASURED_HUE), help: "Phút chơi / DAU", value: (a) => ratio(s(a, "time_total"), s(a, "dau") * SECONDS_PER_MINUTE) }),
  metric({ id: "sessions", name: "Sessions", format: "d2", paint: heat(UNMEASURED_HUE), help: "Số phiên / DAU", value: (a) => ratio(s(a, "session_total"), s(a, "dau")) }),
  metric({ id: "ocvr", name: "IPM", format: "d2", paint: heat(HUE.ipm), help: "Install trên 1000 impression", value: (a) => ratio(s(a, "install_adnetwork"), s(a, "impressions"), PER_MILLE) }),
  metric({ id: "ecpm", name: "eCPM", format: "usd", paint: heat(HUE.ecpm), help: "Cost trên 1000 impression", value: (a) => ratio(s(a, "costs"), s(a, "impressions"), PER_MILLE) }),
  metric({ id: "cvr", name: "CTI", format: "pct", paint: heat(UNMEASURED_HUE), help: "Ad Network Installs / Clicks", value: (a) => ratio(s(a, "install_adnetwork"), s(a, "clicks"), PERCENT) }),
  metric({ id: "impressions", name: "Impressions", format: "int", paint: BAR, help: "Impression network báo", value: (a) => s(a, "impressions") }),
  metric({ id: "ctr", name: "CTR", format: "pct", paint: heat(UNMEASURED_HUE), help: "Clicks / Impressions", value: (a) => ratio(s(a, "clicks"), s(a, "impressions"), PERCENT) }),
  metric({ id: "clicks", name: "Clicks", format: "int", paint: BAR, help: "Click network báo", value: (a) => s(a, "clicks") }),
  metric({ id: "ecpc", name: "eCPC", format: "usd", paint: heat(UNMEASURED_HUE), help: "Cost / Clicks", value: (a) => ratio(s(a, "costs"), s(a, "clicks")) }),
  metric({ id: "rpdau", name: "RPDAU", format: "usd", paint: heat(HUE.rpdau), help: "Doanh thu quảng cáo / DAU", value: (a) => ratio(s(a, "ad_rev"), s(a, "dau")) }),
  metric({ id: "ipdau", name: "IPDAU", format: "d2", paint: heat(HUE.ipdau), help: "Lượt hiển thị quảng cáo / DAU", value: (a) => ratio(s(a, "ad_cnt"), s(a, "dau")) }),
  ...SPLIT_LTV_MILESTONES.map((n) => C[n].adLtv),
  ...SPLIT_LTV_MILESTONES.map((n) => C[n].iapLtv),
  unavailable("aduv24h", "Ad LTV 24h"),
  metric({ id: "rpm", name: "RPM", format: "usd", paint: heat(HUE.rpm), help: "Doanh thu quảng cáo trên 1000 lượt hiển thị", value: (a) => ratio(s(a, "ad_rev"), s(a, "ad_cnt"), PER_MILLE) }),
  metric({ id: "paidusers", name: "Daily Paid Users", format: "int", paint: BAR, help: "User trả tiền trong ngày", value: (a) => s(a, "daily_paid_users") }),
  metric({ id: "paidrate", name: "Paid Rate", format: "pct", paint: heat(UNMEASURED_HUE), help: "User trả tiền của cohort / Attributed Installs", value: (a) => ratio(s(a, "cohort_paid_users"), s(a, "install_att"), PERCENT) }),
  ...adFormat("inter", "Inter."),
  ...adFormat("reward", "Reward."),
  ...adFormat("other", "Other", " (banner, app open, khác)"),
  unavailable("banneripdau", "IPDAU", "Banner"),
  unavailable("bannerrpm", "RPM", "Banner"),
  unavailable("bannerrpdau", "RPDAU", "Banner"),
  unavailable("openipdau", "IPDAU", "App Open"),
  unavailable("openrpdau", "RPDAU", "App Open"),
  unavailable("advertisingoptinrate", "AdvertisingID %"),
  metric({ id: "arppu", name: "ARPPU", format: "usd", paint: heat(UNMEASURED_HUE), help: "Doanh thu IAP cộng dồn (đã trừ store fee) / user trả tiền của cohort", value: (a) => ratio(s(a, "acc_iap_rev"), s(a, "cohort_paid_users")) }),
  unavailable("extraiaprevenue", "Extra IAP Revenue"),
  unavailable("medextraiaprevenue", "Extra IAP Revenue"),
  metric({ id: "iaprpdau", name: "IAP RPDAU", format: "usd", paint: heat(UNMEASURED_HUE), help: "Doanh thu IAP trong ngày (đã trừ store fee) / DAU", value: (a) => ratio(s(a, "iap_rev"), s(a, "dau")) }),
  metric({ id: "totalrpdau", name: "Total RPDAU", format: "usd", paint: heat(HUE.rpdau), help: "(Doanh thu quảng cáo + IAP trong ngày) / DAU", value: (a) => ratio(s(a, "ad_rev") + s(a, "iap_rev"), s(a, "dau")) }),
  unavailable("benchmark", "Benchmark"),
  unavailable("predict", "Predict"),
  unavailable("update", "Update"),
  unavailable("skanminroas", "Min ROAS", "SKAN"),
  unavailable("skanmaxroas", "Max ROAS", "SKAN"),
  unavailable("skanroas", "ROAS", "SKAN"),
];

export const METRIC_BY_ID: ReadonlyMap<string, MetricDef> = new Map(METRICS.map((m) => [m.id, m]));

export const AVAILABLE_METRICS: readonly MetricDef[] = METRICS.filter((m) => m.available);
