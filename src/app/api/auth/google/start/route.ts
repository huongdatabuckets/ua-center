import { connection } from "next/server";

import { createGoogleStartHandler } from "@/server/auth/google";

const handler = createGoogleStartHandler();

/** Every click starts a new flow (random state and nonce): never built ahead of time. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  return handler(request);
}
