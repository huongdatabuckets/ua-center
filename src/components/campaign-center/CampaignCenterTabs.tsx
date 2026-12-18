"use client";

// Card tabs of the Campaign Center page (docs/SPEC.md). The tab lives in the URL (?tab=adgroup-intel) like Cost Center.
// The other two tabs stay empty in Phase 1.
import { Card, Empty, Tabs } from "antd";
import { usePathname, useRouter } from "next/navigation";
import { CampaignIntel } from "./CampaignIntel";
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
        children:
          key === DEFAULT_CAMPAIGN_TAB ? (
            <CampaignIntel gameId={gameId} />
          ) : (
            <Card data-testid={`tab-${key}`}>
              <Empty description="Coming soon" />
            </Card>
          ),
      }))}
    />
  );
}
