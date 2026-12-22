import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { LOGIN_PATH, safeNext } from "@/lib/auth/next-path";

import { authConfig, normalizeEmail, type AuthConfig, type EnabledAuthConfig, type GoogleConfig } from "./config";
import { readCookie, setCookieHeader } from "./cookies";
import { sessionCookieFor } from "./handlers";
import { readSignedJson, signJson } from "./session";

/**
 * Đăng nhập bằng Google (OpenID Connect, luồng authorization code + PKCE).
 * 1. /api/auth/google/start: tạo state, nonce, PKCE verifier, lưu vào cookie tạm có chữ ký, chuyển sang Google.
 * 2. /api/auth/google/callback: kiểm state, đổi code lấy id_token ở token endpoint, kiểm claim,
 *    email phải có trong AUTH_USERS, rồi đặt cookie phiên như đăng nhập bằng mật khẩu.
 * id_token nhận thẳng từ token endpoint của Google qua TLS, nên theo OpenID Connect Core 3.1.3.7
 * không cần kiểm chữ ký JWT; vẫn kiểm iss, aud, exp, nonce, email_verified và tên miền.
 */

export const GOOGLE_ENDPOINTS = Object.freeze({
  authorize: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
});
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export const OAUTH_COOKIE = "ua_oauth";
const OAUTH_COOKIE_PATH = "/api/auth/google";
export const GOOGLE_LIMITS = Object.freeze({
  /** Thời gian tối đa từ lúc bấm nút tới lúc Google chuyển về. */
  flowMs: 10 * 60_000,
  tokenTimeoutMs: 10_000,
  /** Lệch đồng hồ cho phép khi kiểm exp / iat của id_token. */
  skewMs: 5 * 60_000,
});

/** Mã lỗi gửi về trang đăng nhập (`/login?error=`); trang đăng nhập đổi thành câu tiếng Việt. */
export type GoogleErrorCode = "google_cancel" | "google_expired" | "google_denied" | "google_failed";

interface Flow {
  readonly state: string;
  readonly verifier: string;
  readonly nonce: string;
  readonly next: string;
  readonly exp: number;
}

const random = () => randomBytes(32).toString("base64url");
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

function isFlow(value: unknown): value is Flow {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return ["state", "verifier", "nonce", "next"].every((k) => typeof v[k] === "string") && Number.isFinite(v.exp);
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Địa chỉ trang đăng nhập của Google cho một luồng. */
export function authorizeUrl(google: GoogleConfig, flow: Pick<Flow, "state" | "nonce" | "verifier">): string {
  const url = new URL(GOOGLE_ENDPOINTS.authorize);
  const params: Record<string, string> = {
    client_id: google.clientId,
    redirect_uri: google.redirectUri,
    response_type: "code",
    scope: "openid email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: challengeOf(flow.verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
    ...(google.domain ? { hd: google.domain } : {}),
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.href;
}

export interface IdClaims {
  readonly iss?: unknown;
  readonly aud?: unknown;
  readonly exp?: unknown;
  readonly iat?: unknown;
  readonly nonce?: unknown;
  readonly email?: unknown;
  readonly email_verified?: unknown;
  readonly hd?: unknown;
}

/** Payload của JWT (không kiểm chữ ký, xem chú thích đầu file). Hỏng thì null. */
export function decodeIdToken(idToken: unknown): IdClaims | null {
  if (typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof value === "object" && value !== null ? (value as IdClaims) : null;
  } catch {
    return null;
  }
}

export type ClaimCheck = { readonly email: string } | { readonly reason: string; readonly denied: boolean };

/** Email đã xác minh trong id_token nếu claim hợp lệ; không thì lý do (chỉ ghi log, không gửi ra client). */
export function checkClaims(claims: IdClaims, google: GoogleConfig, nonce: string, now: number): ClaimCheck {
  const bad = (reason: string, denied = false): ClaimCheck => ({ reason, denied });
  if (typeof claims.iss !== "string" || !ISSUERS.has(claims.iss)) return bad("iss sai");
  if (claims.aud !== google.clientId) return bad("aud sai");
  if (typeof claims.exp !== "number" || claims.exp * 1000 + GOOGLE_LIMITS.skewMs <= now) return bad("id_token hết hạn");
  if (typeof claims.iat === "number" && claims.iat * 1000 - GOOGLE_LIMITS.skewMs > now) return bad("iat ở tương lai");
  if (typeof claims.nonce !== "string" || !sameString(claims.nonce, nonce)) return bad("nonce sai");
  if (typeof claims.email !== "string" || claims.email_verified !== true) return bad("email chưa xác minh", true);
  const email = normalizeEmail(claims.email);
  if (google.domain) {
    const hd = typeof claims.hd === "string" ? claims.hd.toLowerCase() : "";
    if (hd !== google.domain || !email.endsWith(`@${google.domain}`)) return bad(`tài khoản ngoài tên miền ${google.domain}`, true);
  }
  return { email };
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Đổi authorization code lấy id_token. Lỗi mạng hay Google trả lỗi thì ném. */
export async function exchangeCode(google: GoogleConfig, code: string, verifier: string, fetchImpl: FetchLike): Promise<unknown> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: google.clientId,
    client_secret: google.clientSecret,
    redirect_uri: google.redirectUri,
    code_verifier: verifier,
  });
  const res = await fetchImpl(GOOGLE_ENDPOINTS.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(GOOGLE_LIMITS.tokenTimeoutMs),
  });
  // Không ghi body lỗi: chỉ mã trạng thái.
  if (!res.ok) throw new Error(`token endpoint trả ${res.status}`);
  const json = (await res.json()) as { id_token?: unknown };
  return json.id_token;
}

function redirect(location: string, cookies: readonly string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers });
}

const flowCookie = (value: string, maxAgeSeconds: number, cfg: EnabledAuthConfig) =>
  setCookieHeader(OAUTH_COOKIE, value, { maxAgeSeconds, secure: cfg.secureCookie, path: OAUTH_COOKIE_PATH });

type GoogleReady = EnabledAuthConfig & { readonly google: GoogleConfig };
const googleReady = (cfg: AuthConfig): cfg is GoogleReady => cfg.mode === "enabled" && cfg.google !== null;

export interface GoogleDeps {
  readonly config?: () => AuthConfig;
  readonly now?: () => number;
  readonly fetch?: FetchLike;
  readonly log?: (message: string) => void;
}

const defaultLog = (message: string) => console.error(`[auth] Google sign-in: ${message}`);

/** GET /api/auth/google/start?next=/duong-dan: chuyển sang trang đăng nhập của Google. */
export function createGoogleStartHandler({ config = authConfig, now = Date.now }: GoogleDeps = {}) {
  return async function GET(request: Request): Promise<Response> {
    const cfg = config();
    if (!googleReady(cfg)) return redirect(LOGIN_PATH);
    const flow: Flow = {
      state: random(),
      verifier: random(),
      nonce: random(),
      next: safeNext(new URL(request.url).searchParams.get("next")),
      exp: now() + GOOGLE_LIMITS.flowMs,
    };
    const cookie = flowCookie(signJson(flow, cfg.secret), GOOGLE_LIMITS.flowMs / 1000, cfg);
    return redirect(authorizeUrl(cfg.google, flow), [cookie]);
  };
}

/** GET /api/auth/google/callback?code&state: Google chuyển về đây sau khi người dùng chọn tài khoản. */
export function createGoogleCallbackHandler({ config = authConfig, now = Date.now, fetch: fetchImpl = fetch, log = defaultLog }: GoogleDeps = {}) {
  return async function GET(request: Request): Promise<Response> {
    const cfg = config();
    if (!googleReady(cfg)) return redirect(LOGIN_PATH);
    const { google } = cfg;
    const clear = flowCookie("", 0, cfg);
    const toLogin = (code: GoogleErrorCode) => redirect(`${google.publicUrl}${LOGIN_PATH}?error=${code}`, [clear]);

    const params = new URL(request.url).searchParams;
    const error = params.get("error");
    if (error) return toLogin(error === "access_denied" ? "google_cancel" : "google_failed");

    const flow = readSignedJson(readCookie(request, OAUTH_COOKIE), cfg.secret);
    const state = params.get("state") ?? "";
    const code = params.get("code") ?? "";
    if (!isFlow(flow) || flow.exp <= now() || !state || !sameString(state, flow.state) || !code) return toLogin("google_expired");

    let claims: IdClaims | null;
    try {
      claims = decodeIdToken(await exchangeCode(google, code, flow.verifier, fetchImpl));
    } catch (e) {
      log(e instanceof Error ? e.message : "lỗi không rõ khi đổi code");
      return toLogin("google_failed");
    }
    if (!claims) {
      log("id_token hỏng");
      return toLogin("google_failed");
    }
    const checked = checkClaims(claims, google, flow.nonce, now());
    if ("reason" in checked) {
      log(checked.reason);
      return toLogin(checked.denied ? "google_denied" : "google_failed");
    }
    if (!cfg.users.has(checked.email)) return toLogin("google_denied");
    return redirect(`${google.publicUrl}${safeNext(flow.next)}`, [clear, sessionCookieFor(cfg, checked.email, now())]);
  };
}
