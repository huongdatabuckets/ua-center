import { connection } from "next/server";

import { createGoogleCallbackHandler } from "@/server/auth/google";

const handler = createGoogleCallbackHandler();

export async function GET(request: Request): Promise<Response> {
  await connection();
  return handler(request);
}
