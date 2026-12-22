import "server-only";

import { fail, ok, readJson } from "../http/envelope";
import { clientKey, createRateLimiter, type RateLimiter } from "../http/rate-limit";
import { BusyError, createLimiter, type Limiter } from "../http/limiter";
import { authConfig, normalizeEmail, type AuthConfig, type EnabledAuthConfig } from "./config";
import { readCookie, setCookieHeader } from "./cookies";
import { decideAccess, viewerFor, type Viewer } from "./guard";
import { hashPassword, isPasswordHash, verifyPassword } from "./password";
import { SESSION_COOKIE, createSessionToken } from "./session";

export const LOGIN_LIMITS = Object.freeze({
  bodyBytes: 4 * 1024,
  /** Số lần thử mỗi IP và mỗi email trong một cửa sổ. */
  attempts: 10,
  windowMs: 15 * 60_000,
  /** Mỗi lần kiểm mật khẩu tốn khoảng 128 MiB: giới hạn số lần kiểm cùng lúc và số request chờ. */
  maxVerifying: 2,
  maxQueued: 8,
});

interface Credentials {
  readonly email: string;
  readonly password: string;
}

/** Exactly `{ email, password }`, both strings within bounds; anything else is refused. */
function readCredentials(value: unknown): Credentials | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { email, password, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || typeof email !== "string" || typeof password !== "string") return null;
  if (email.length < 3 || email.length > 254 || password.length < 1 || password.length > 1024) return null;
  return { email, password };
}

const WRONG = "Wrong email or password.";
const TOO_MANY = "Too many sign-in attempts. Wait 15 minutes and try again.";
const UNAVAILABLE = "Sign-in is not set up. Contact the administrator.";
const NOT_NEEDED = "Sign-in is turned off for this app.";
const CROSS_SITE = "The request is not valid.";
const BUSY = "The server is busy, try again in a few seconds.";
/** clientKey trả khoá này khi không xác định được IP thật (xem rate-limit.ts). */
const SHARED_CLIENT = "shared";

/**
 * Chỉ nhận POST từ chính trang của app: header Origin phải có và cùng host với request.
 * SameSite=Lax đã chặn gửi cookie từ trang khác; kiểm Origin chặn thêm đăng nhập giả (login CSRF).
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host;
}

function cookieHeader(value: string, maxAgeSeconds: number, secure: boolean): string {
  return setCookieHeader(SESSION_COOKIE, value, { maxAgeSeconds, secure });
}

/** Giá trị cookie phiên trong header Cookie của request, nếu có. */
export const sessionCookie = (request: Request): string | undefined => readCookie(request, SESSION_COOKIE);

/** Header Set-Cookie của một phiên mới cho `email`. */
export function sessionCookieFor(cfg: EnabledAuthConfig, email: string, now: number): string {
  return cookieHeader(createSessionToken(email, cfg.secret, now, cfg.sessionMs), Math.floor(cfg.sessionMs / 1000), cfg.secureCookie);
}

/** Người xem của request, kiểm lại ngay trong API route (lớp thứ hai sau proxy). Chưa đăng nhập thì null. */
export function requestViewer(request: Request, config: AuthConfig = authConfig(), now = Date.now()): Viewer | null {
  if (decideAccess(config, new URL(request.url).pathname, "", sessionCookie(request), now).kind !== "allow") return null;
  return viewerFor(config, sessionCookie(request), now);
}

export interface LoginDeps {
  readonly config?: () => AuthConfig;
  readonly now?: () => number;
  readonly limiter?: RateLimiter;
  readonly verifier?: Limiter;
  /** Chuỗi băm giả cho email không có mật khẩu. Mặc định dùng tham số scrypt thật; test truyền loại rẻ cho nhanh. */
  readonly dummyHash?: () => Promise<string>;
}

/** Chuỗi băm giả để email không tồn tại vẫn tốn cùng thời gian kiểm (không lộ email nào có tài khoản). */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(`no-such-account-${Math.random()}`));

const defaultLoginLimiter = () => createRateLimiter({ limit: LOGIN_LIMITS.attempts, windowMs: LOGIN_LIMITS.windowMs });

/** POST /api/auth/login: body `{ email, password }`. Đúng thì đặt cookie phiên HttpOnly, trả `{ email }`. */
export function createLoginHandler({
  config = authConfig,
  now = Date.now,
  limiter = defaultLoginLimiter(),
  verifier = createLimiter(LOGIN_LIMITS.maxVerifying, LOGIN_LIMITS.maxQueued),
  dummyHash = getDummyHash,
}: LoginDeps = {}) {
  return async function POST(request: Request): Promise<Response> {
    const cfg = config();
    if (cfg.mode === "disabled") return fail(400, NOT_NEEDED);
    if (cfg.mode === "misconfigured") return fail(503, UNAVAILABLE);
    if (!sameOrigin(request)) return fail(403, CROSS_SITE);
    // Không biết IP thật thì bỏ giới hạn theo IP: nếu tính chung, một người thử sai là khoá đăng nhập của mọi người.
    const ip = clientKey(request.headers);
    if (ip !== SHARED_CLIENT && !limiter.take(`ip:${ip}`)) return fail(429, TOO_MANY, { "Retry-After": "900" });
    const body = await readJson(request, LOGIN_LIMITS.bodyBytes);
    if (body instanceof Response) return body;
    const credentials = readCredentials(body.value);
    if (!credentials) return fail(400, "Enter an email and a password.");
    const email = normalizeEmail(credentials.email);
    if (!limiter.take(`email:${email}`)) return fail(429, TOO_MANY, { "Retry-After": "900" });
    // Tài khoản chỉ đăng nhập Google (`email=google`) không có mật khẩu: kiểm với chuỗi băm giả, luôn sai.
    const entry = cfg.users.get(email);
    const stored = entry && isPasswordHash(entry) ? entry : undefined;
    let valid: boolean;
    try {
      valid = await verifier.run(async () => verifyPassword(credentials.password, stored ?? (await dummyHash())));
    } catch (error) {
      if (error instanceof BusyError) return fail(503, BUSY, { "Retry-After": "5" });
      throw error;
    }
    if (!stored || !valid) return fail(401, WRONG);
    const response = ok({ email });
    response.headers.append("Set-Cookie", sessionCookieFor(cfg, email, now()));
    return response;
  };
}

/** POST /api/auth/logout: xoá cookie phiên. */
export function createLogoutHandler({ config = authConfig }: Pick<LoginDeps, "config"> = {}) {
  return async function POST(request: Request): Promise<Response> {
    if (!sameOrigin(request)) return fail(403, CROSS_SITE);
    const cfg = config();
    const response = ok({ email: null });
    response.headers.append("Set-Cookie", cookieHeader("", 0, cfg.mode === "enabled" && cfg.secureCookie));
    return response;
  };
}

/** GET /api/auth/me: `{ email, required, games, dashboards }`; khi tắt đăng nhập email là null, required là false. */
export function createMeHandler({ config = authConfig, now = Date.now }: Omit<LoginDeps, "limiter"> = {}) {
  return async function GET(request: Request): Promise<Response> {
    const cfg = config();
    const viewer = viewerFor(cfg, sessionCookie(request), now());
    return viewer ? ok({ email: viewer.email, required: cfg.mode === "enabled", games: viewer.games }) : fail(401, "Sign in first.");
  };
}
