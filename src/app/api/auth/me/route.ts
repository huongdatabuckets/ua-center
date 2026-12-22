import { connection } from "next/server";

import { createMeHandler } from "@/server/auth/handlers";

const handler = createMeHandler();

/** Reads each request's cookie: never built ahead of time (the answer depends on who asks). */
export async function GET(request: Request): Promise<Response> {
  await connection();
  return handler(request);
}
