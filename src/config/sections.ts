// Sider menu of a game (docs/SPEC.md "Khung app"). Phase 1: only Campaign Center works; the rest show "Coming soon".
export interface Section {
  readonly slug: string;
  readonly label: string;
  readonly ready: boolean;
}

export const CAMPAIGN_CENTER_SLUG = "campaign-center";

export const SECTIONS: readonly Section[] = [
  { slug: "overview", label: "Overview", ready: false },
  { slug: "custom-dashboard", label: "Custom Dashboard", ready: false },
  { slug: CAMPAIGN_CENTER_SLUG, label: "Campaign Center", ready: true },
  { slug: "creative-center", label: "Creative Center", ready: false },
  { slug: "site-id-center", label: "Site ID Center", ready: false },
  { slug: "custom-report", label: "Custom Report", ready: false },
  { slug: "cohort", label: "Cohort", ready: false },
  { slug: "release-intel", label: "Release Intel", ready: false },
  { slug: "prediction", label: "Prediction", ready: false },
  { slug: "settings", label: "Settings", ready: false },
];

export const sectionBySlug = (slug: string): Section | undefined => SECTIONS.find((s) => s.slug === slug);

export const sectionHref = (gameId: string, slug: string): string =>
  `/apps/${encodeURIComponent(gameId)}/${slug}`;
