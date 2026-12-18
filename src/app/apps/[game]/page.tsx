import { redirect } from "next/navigation";
import { CAMPAIGN_CENTER_SLUG, sectionHref } from "@/config/sections";

export default async function GamePage({ params }: { params: Promise<{ game: string }> }) {
  redirect(sectionHref((await params).game, CAMPAIGN_CENTER_SLUG));
}
