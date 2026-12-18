import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { campaignKey, campaignStatuses } from "./campaign-status";

const LAST = 20261217;

describe("campaignStatuses (docs/DATA.md 'Trạng thái campaign')", () => {
  const rows = [
    leaf({ campaign: "live", date: 20261216, costs: 5 }),
    leaf({ campaign: "live", date: LAST, costs: 3 }),
    leaf({ campaign: "paused", date: 20261216, costs: 5 }),
    leaf({ campaign: "paused", date: LAST, costs: 0, install_att: 4 }),
    leaf({ network: "organic", campaign: "none", date: LAST, install_att: 40 }),
    leaf({ campaign: "installs-only", date: 20261216, install_att: 2 }),
  ];
  const statuses = campaignStatuses(rows, LAST);

  test("Running: cost > 0 on the last data date", () => {
    expect(statuses.get(campaignKey("applovin", "live"))).toBe("running");
  });

  test("Not running: cost in the range but 0 on the last date", () => {
    expect(statuses.get(campaignKey("applovin", "paused"))).toBe("notRunning");
  });

  test("Unknown: never any cost", () => {
    expect(statuses.get(campaignKey("organic", "none"))).toBe("unknown");
    expect(statuses.get(campaignKey("applovin", "installs-only"))).toBe("unknown");
  });

  test("the same campaign name under two networks is two campaigns", () => {
    const twin = campaignStatuses([leaf({ network: "unity", campaign: "live", date: LAST, costs: 0 }), ...rows], LAST);
    expect(twin.get(campaignKey("unity", "live"))).toBe("unknown");
    expect(twin.get(campaignKey("applovin", "live"))).toBe("running");
  });

  test("cost summed over countries on the last date decides", () => {
    const split = campaignStatuses(
      [leaf({ campaign: "c", country: "US", date: LAST, costs: 0 }), leaf({ campaign: "c", country: "DE", date: LAST, costs: 1 })],
      LAST,
    );
    expect(split.get(campaignKey("applovin", "c"))).toBe("running");
  });
});
