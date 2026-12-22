import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { TokenCard } from "@/components/auth/TokenCard";

export const metadata: Metadata = { title: "Databuckets MCP token · UA Center", robots: { index: false, follow: false } };

export default function TokenPage() {
  return (
    <Suspense>
      <EnterToken />
    </Suspense>
  );
}

/** Whether this server reads Databuckets through MCP is read per request, not at build time. */
async function EnterToken() {
  await connection();
  return <TokenCard live={Boolean(process.env.DATABUCKETS_MCP_URL?.trim())} />;
}
