// TEMPORARY dev-only page (delete at the end of step 6). Synthetic data; 404 in production builds.
import { notFound } from "next/navigation";
import { GridSpikeLoader } from "@/components/report-grid/spike/GridSpikeLoader";

export default function GridSpikePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <GridSpikeLoader />;
}
