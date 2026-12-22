import { NextResponse, type NextRequest } from "next/server";

import { LOGIN_PATH, safeNext } from "@/lib/auth/next-path";
import { authConfig } from "@/server/auth/config";
import { decideAccess } from "@/server/auth/guard";
import { SESSION_COOKIE } from "@/server/auth/session";

const NO_STORE = { "Cache-Control": "no-store" };
const UNAVAILABLE = "Sign-in is not set up. Contact the administrator.";

let loggedReason: string | undefined;

/**
 * Blocks every page, API and data file until the viewer has signed in (src/server/auth/guard.ts). The API routes
 * check the session again, so numbers stay private even if this proxy is bypassed.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const decision = decideAccess(authConfig(), pathname, search, request.cookies.get(SESSION_COOKIE)?.value, Date.now());
  switch (decision.kind) {
    case "allow":
      // Already signed in and opening the sign-in page: go where they were heading.
      if (pathname === LOGIN_PATH && decision.session) {
        return NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url));
      }
      return NextResponse.next();
    case "login": {
      const url = new URL(LOGIN_PATH, request.url);
      if (decision.next !== "/") url.searchParams.set("next", decision.next);
      return NextResponse.redirect(url);
    }
    case "forbidden":
      return NextResponse.redirect(new URL(decision.to, request.url));
    case "unauthorized":
      return NextResponse.json({ success: false, data: null, error: "Sign in first." }, { status: 401, headers: NO_STORE });
    case "unavailable":
      if (loggedReason !== decision.reason) {
        loggedReason = decision.reason;
        console.error(`[auth] sign-in is set up wrong, every request is blocked: ${decision.reason}`);
      }
      return pathname.startsWith("/api/")
        ? NextResponse.json({ success: false, data: null, error: UNAVAILABLE }, { status: 503, headers: NO_STORE })
        : new NextResponse(UNAVAILABLE, { status: 503, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
  }
}

export const config = {
  // Skips Next's own JS/CSS and the favicon, which hold no data. /data/*.csv snapshots do go through the proxy.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"],
};
