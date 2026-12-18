import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { findServerGame } from "@/lib/data/server-games";

export default async function GameLayout({ children, params }: { children: ReactNode; params: Promise<{ game: string }> }) {
  const game = await findServerGame((await params).game);
  if (!game) notFound();
  return (
    <AppShell game={game} orgName={game.publisher}>
      {children}
    </AppShell>
  );
}
