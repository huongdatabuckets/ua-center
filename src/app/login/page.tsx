import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoginCard } from "@/components/auth/LoginCard";
import { authConfig } from "@/server/auth/config";

export const metadata: Metadata = { title: "Sign in · UA Center", robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}

/** The Google button shows only when the server has Google sign-in set up (read per request, not at build time). */
async function SignIn() {
  await connection();
  const config = authConfig();
  return <LoginCard google={config.mode === "enabled" && config.google !== null} />;
}
