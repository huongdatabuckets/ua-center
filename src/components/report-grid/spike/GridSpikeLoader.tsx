"use client";
// TEMPORARY (delete at the end of step 6). AG Grid touches `window`, so it only renders on the client.
import dynamic from "next/dynamic";

const GridSpike = dynamic(() => import("./GridSpike"), { ssr: false, loading: () => <p>Loading grid…</p> });

export function GridSpikeLoader() {
  return <GridSpike />;
}
