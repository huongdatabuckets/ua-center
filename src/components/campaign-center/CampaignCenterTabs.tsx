"use client";

// Card tabs of the Campaign Center page (docs/SPEC.md). The tab lives in the URL (?tab=adgroup-intel) like Cost Center.
// Step 5 fills Campaign Intel with the report form; the other two tabs stay empty in Phase 1.
import { Card, Empty, Tabs } from "antd";
import { usePathname, useRouter } from "next/navigation";
import { CAMPAIGN_TABS, DEFAULT_CAMPAIGN_TAB, type CampaignTab } from "./tabs";


const LABELS: Readonly<Record<CampaignTab, string>> = {
  "campaign-intel": "Campaign Intel",
  "adgroup-intel": "Ad Group Intel",
  "activity-logs": "Activity Logs",
};

export function CampaignCenterTabs({ gameId, tab }: { gameId: string; tab: CampaignTab }) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Tabs
      type="card"
      activeKey={tab}
      onChange={(key) => router.replace(key === DEFAULT_CAMPAIGN_TAB ? pathname : `${pathname}?tab=${key}`, { scroll: false })}
      tabBarStyle={{ marginBottom: 0 }}
      items={CAMPAIGN_TABS.map((key) => ({
        key,
        label: LABELS[key],
        children: (
          <Card style={{ borderStartStartRadius: key === DEFAULT_CAMPAIGN_TAB ? 0 : undefined }} data-testid={`tab-${key}`} data-game={gameId}>
            <Empty description={key === "campaign-intel" ? "The report form is being built" : "Coming soon"} />
          </Card>
        ),
      }))}
    />
  );
}
