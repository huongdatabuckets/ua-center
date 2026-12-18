import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/layout/ComingSoon";
import { sectionBySlug } from "@/config/sections";

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const section = sectionBySlug((await params).section);
  if (!section) notFound();
  return <ComingSoon title={section.label} />;
}
