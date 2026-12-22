import { AllApps } from "@/components/all-apps/AllApps";
import { AppShell } from "@/components/layout/AppShell";
import { canOpenGame } from "@/lib/auth/viewer";
import { readServerGames } from "@/lib/data/server-games";
import { currentViewer } from "@/server/auth/viewer";

export const dynamic = "force-dynamic";

const DEFAULT_ORG = "UA Center";

export default async function HomePage() {
  const viewer = await currentViewer();
  const games = (await readServerGames()).filter((game) => canOpenGame(viewer, game.id));
  return (
    <AppShell orgName={games[0]?.publisher ?? DEFAULT_ORG}>
      <AllApps games={games} />
    </AppShell>
  );
}
