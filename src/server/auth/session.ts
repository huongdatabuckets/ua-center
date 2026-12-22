import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token phiên đăng nhập, lưu trong cookie HttpOnly: `payload.chữ ký`, payload là JSON base64url
 * `{ v, sub, iat, exp }`, chữ ký HMAC-SHA256 bằng AUTH_SECRET. Đổi AUTH_SECRET là mọi phiên hết hiệu lực.
 */

export const SESSION_COOKIE = "ua_session";
const VERSION = 1;
/** Token dài hơn mức này thì bỏ qua, không tốn công giải mã. */
const MAX_TOKEN_LENGTH = 1024;

export interface Session {
  /** Email người dùng. */
  readonly sub: string;
  /** Thời điểm tạo và hết hạn, ms. */
  readonly iat: number;
  readonly exp: number;
}

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest();

/** Ký một giá trị JSON: `payload.chữ ký`, payload là JSON base64url, chữ ký HMAC-SHA256. */
export function signJson(value: unknown, secret: string): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${sign(payload, secret).toString("base64url")}`;
}

/** Giá trị JSON của token đã ký, hoặc null nếu sai chữ ký, hỏng hay quá dài. */
export function readSignedJson(token: string | undefined, secret: string): unknown {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const dot = token.indexOf(".");
  if (dot < 1 || dot !== token.lastIndexOf(".")) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), "base64url");
  const expected = sign(payload, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function createSessionToken(sub: string, secret: string, now: number, ttlMs: number): string {
  return signJson({ v: VERSION, sub, iat: now, exp: now + ttlMs }, secret);
}

function isSession(value: unknown): value is Session & { v: number } {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return v.v === VERSION && typeof v.sub === "string" && v.sub.length > 0 && Number.isFinite(v.iat) && Number.isFinite(v.exp);
}

/** Kiểm chữ ký và hạn của token. Sai, hỏng hoặc hết hạn thì trả null. */
export function verifySessionToken(token: string | undefined, secret: string, now: number): Session | null {
  const value = readSignedJson(token, secret);
  if (!isSession(value) || value.exp <= now || value.iat > now) return null;
  return { sub: value.sub, iat: value.iat, exp: value.exp };
}
