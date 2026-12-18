import { AntdRegistry } from "@ant-design/nextjs-registry";
import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { ibmPlexSans } from "./fonts";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "UA Center",
  description: "Campaign Center for the UA team",
};

/** Live numbers from Databuckets when the server has Databuckets MCP configured (docs/DATA.md "Phase 2"). */
async function liveDataConfigured(): Promise<boolean> {
  // Read per request, not at build time, so setting .env.local and restarting is enough.
  await connection();
  return Boolean(process.env.DATABUCKETS_MCP_URL && process.env.DATABUCKETS_MCP_TOKEN);
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const live = await liveDataConfigured();
  return (
    <html lang="en" className={ibmPlexSans.variable}>
      <body>
        <AntdRegistry>
          <Providers live={live}>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
