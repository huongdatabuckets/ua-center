import { AllApps } from "@/components/all-apps/AllApps";
import { AppShell } from "@/components/layout/AppShell";
import { readServerGames } from "@/lib/data/server-games";

export const dynamic = "force-dynamic";

const DEFAULT_ORG = "UA Center";

export default async function HomePage() {
  const games = await readServerGames();
  return (
    <AppShell orgName={games[0]?.publisher ?? DEFAULT_ORG}>
      <AllApps games={games} />
    </AppShell>
  );
}
