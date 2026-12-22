import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";

import type { Viewer } from "@/lib/auth/viewer";

import { authConfig } from "./config";
import { viewerFor } from "./guard";
import { SESSION_COOKIE } from "./session";

const NOBODY: Viewer = Object.freeze({ email: null, games: [] });

/** Who is looking, read from the session cookie while a page renders on the server. Not signed in: sees nothing. */
export async function currentViewer(): Promise<Viewer> {
  // Depends on the person and on the time (session expiry): worked out per request, never at build time.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return viewerFor(authConfig(), token, Date.now()) ?? NOBODY;
}
