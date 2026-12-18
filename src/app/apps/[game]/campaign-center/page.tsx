import { CampaignCenterTabs } from "@/components/campaign-center/CampaignCenterTabs";
import { DEFAULT_CAMPAIGN_TAB, isCampaignTab } from "@/components/campaign-center/tabs";

export default async function CampaignCenterPage({
  params,
  searchParams,
}: {
  params: Promise<{ game: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ game }, query] = await Promise.all([params, searchParams]);
  return <CampaignCenterTabs gameId={game} tab={isCampaignTab(query.tab) ? query.tab : DEFAULT_CAMPAIGN_TAB} />;
}
