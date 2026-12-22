import { isPasswordHash } from "./password";

type Env = Readonly<Record<string, string | undefined>>;

export const AUTH_DEFAULTS = Object.freeze({
  sessionHours: 12,
  maxSessionHours: 24 * 30,
  minSecretLength: 32,
});

export type AuthConfig =
  /** AUTH_DISABLED=1: không cần đăng nhập (chỉ dùng khi chạy test, hoặc khi đã có lớp đăng nhập phía trước app). */
  | { readonly mode: "disabled" }
  /** Thiếu hoặc sai cấu hình: chặn mọi trang và API (đóng khi lỗi), lý do chỉ ghi log ở server. */
  | { readonly mode: "misconfigured"; readonly reason: string }
  | {
      readonly mode: "enabled";
      readonly secret: string;
      /** email (chữ thường) → chuỗi băm mật khẩu, hoặc GOOGLE_ONLY. */
      readonly users: ReadonlyMap<string, string>;
      /** email → games they may open (null: every game). Map null: AUTH_GAMES not set, every account opens every game. */
      readonly games: ReadonlyMap<string, readonly string[] | null> | null;
      readonly sessionMs: number;
      readonly secureCookie: boolean;
      /** Đăng nhập bằng Google (SSO). null: chưa cấu hình, trang đăng nhập không hiện nút Google. */
      readonly google: GoogleConfig | null;
    };

export type EnabledAuthConfig = Extract<AuthConfig, { mode: "enabled" }>;

export interface GoogleConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** Địa chỉ gốc công khai của app (AUTH_PUBLIC_URL), dùng dựng redirect URI và chuyển hướng sau đăng nhập. */
  readonly publicUrl: string;
  /** `${publicUrl}/api/auth/google/callback`: phải khai đúng chuỗi này trong Google Cloud Console. */
  readonly redirectUri: string;
  /** Chỉ nhận tài khoản Google Workspace của tên miền này (claim `hd`). null: không giới hạn. */
  readonly domain: string | null;
}

/** Giá trị trong AUTH_USERS cho tài khoản chỉ đăng nhập bằng Google, không có mật khẩu. */
export const GOOGLE_ONLY = "google";
export const GOOGLE_CALLBACK_PATH = "/api/auth/google/callback";
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const EMAIL = /^[^\s@,=]+@[^\s@,=]+\.[^\s@,=]+$/;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * AUTH_USERS: `email=chuỗi-băm` cách nhau bằng dấu phẩy. Chuỗi băm tạo bằng `npm run auth:hash`.
 * `email=google`: tài khoản chỉ đăng nhập bằng Google. Tài khoản có mật khẩu cũng đăng nhập Google được.
 */
function parseUsers(raw: string): ReadonlyMap<string, string> | string {
  const users = new Map<string, string>();
  for (const entry of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const eq = entry.indexOf("=");
    const email = normalizeEmail(entry.slice(0, Math.max(eq, 0)));
    const hash = entry.slice(eq + 1).trim();
    if (eq < 1 || !EMAIL.test(email)) return `AUTH_USERS có mục không phải "email=chuỗi-băm" (mục thứ ${users.size + 1}).`;
    if (hash !== GOOGLE_ONLY && !isPasswordHash(hash)) return `AUTH_USERS: chuỗi băm của ${email} không hợp lệ, tạo lại bằng npm run auth:hash.`;
    if (users.has(email)) return `AUTH_USERS: ${email} khai hai lần.`;
    users.set(email, hash);
  }
  return users.size ? users : "AUTH_USERS chưa có tài khoản nào.";
}

/** "Every game" in AUTH_GAMES. */
export const ALL = "*";
const LIST_SEPARATOR = "|";
/** Same shape as the game ids in data/games.json; whether a game exists is checked where it is opened. */
const GAME_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

/** null: every game. */
function parseGameList(items: readonly string[]): readonly string[] | null | string {
  if (items.length === 1 && items[0] === ALL) return null;
  const bad = items.find((g) => !GAME_ID.test(g));
  if (bad !== undefined) return `"${bad.slice(0, 40)}" is not a game id (use ids from data/games.json, or ${ALL})`;
  return [...new Set(items)];
}

/**
 * Danh sách quyền theo email: `email=a|b` cách nhau bằng dấu phẩy, `*` là tất cả. Để trống: không giới hạn (trả null).
 * Đã khai thì tài khoản nào không có trong danh sách sẽ không xem được gì (đóng khi thiếu).
 */
function parsePerUser<T>(
  name: string,
  raw: string,
  users: ReadonlyMap<string, string>,
  parseList: (items: readonly string[]) => T | string,
): ReadonlyMap<string, T> | null | string {
  const entries = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (!entries.length) return null;
  const out = new Map<string, T>();
  for (const entry of entries) {
    const eq = entry.indexOf("=");
    const email = normalizeEmail(entry.slice(0, Math.max(eq, 0)));
    if (eq < 1 || !EMAIL.test(email)) return `${name} có mục không phải "email=a|b" (mục thứ ${out.size + 1}).`;
    if (!users.has(email)) return `${name}: ${email} không có trong AUTH_USERS.`;
    if (out.has(email)) return `${name}: ${email} khai hai lần.`;
    const items = entry.slice(eq + 1).split(LIST_SEPARATOR).map((s) => s.trim()).filter(Boolean);
    if (!items.length) return `${name}: ${email}: chưa khai mục nào.`;
    const list = parseList(items);
    if (typeof list === "string") return `${name}: ${email}: ${list}.`;
    out.set(email, list);
  }
  return out;
}

/** GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_PUBLIC_URL, AUTH_GOOGLE_DOMAIN. Không khai client thì null (tắt SSO). */
function readGoogle(env: Env): GoogleConfig | null | string {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) return "Đăng nhập Google cần cả GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET.";
  const rawUrl = env.AUTH_PUBLIC_URL?.trim() ?? "";
  if (!URL.canParse(rawUrl)) return "Đăng nhập Google cần AUTH_PUBLIC_URL, ví dụ https://ua.example.com.";
  const url = new URL(rawUrl);
  const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if ((url.protocol !== "https:" && !local) || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    return "AUTH_PUBLIC_URL phải là địa chỉ gốc https (http chỉ cho localhost), không có đường dẫn.";
  }
  const domain = env.AUTH_GOOGLE_DOMAIN?.trim().toLowerCase() || null;
  if (domain !== null && !DOMAIN.test(domain)) return "AUTH_GOOGLE_DOMAIN phải là tên miền, ví dụ example.com.";
  const publicUrl = url.origin;
  return { clientId, clientSecret, publicUrl, redirectUri: `${publicUrl}${GOOGLE_CALLBACK_PATH}`, domain };
}

/** Đọc cấu hình đăng nhập từ biến môi trường ở server. Không bao giờ trả lý do lỗi ra client. */
export function readAuthConfig(env: Env): AuthConfig {
  if (env.AUTH_DISABLED?.trim() === "1") return { mode: "disabled" };
  const secret = env.AUTH_SECRET?.trim() ?? "";
  if (secret.length < AUTH_DEFAULTS.minSecretLength) {
    return { mode: "misconfigured", reason: `AUTH_SECRET cần ít nhất ${AUTH_DEFAULTS.minSecretLength} ký tự ngẫu nhiên.` };
  }
  const users = parseUsers(env.AUTH_USERS ?? "");
  if (typeof users === "string") return { mode: "misconfigured", reason: users };
  const games = parsePerUser("AUTH_GAMES", env.AUTH_GAMES ?? "", users, parseGameList);
  if (typeof games === "string") return { mode: "misconfigured", reason: games };
  const google = readGoogle(env);
  if (typeof google === "string") return { mode: "misconfigured", reason: google };
  if (!google && [...users.values()].includes(GOOGLE_ONLY)) {
    return { mode: "misconfigured", reason: "AUTH_USERS có tài khoản chỉ đăng nhập Google nhưng chưa cấu hình GOOGLE_CLIENT_ID." };
  }
  const hoursRaw = env.AUTH_SESSION_HOURS?.trim();
  const hours = hoursRaw ? Number(hoursRaw) : AUTH_DEFAULTS.sessionHours;
  if (!Number.isFinite(hours) || hours <= 0 || hours > AUTH_DEFAULTS.maxSessionHours) {
    return { mode: "misconfigured", reason: `AUTH_SESSION_HOURS phải trong khoảng (0, ${AUTH_DEFAULTS.maxSessionHours}].` };
  }
  return {
    mode: "enabled",
    secret,
    users,
    games,
    sessionMs: hours * 3_600_000,
    secureCookie: env.AUTH_COOKIE_SECURE?.trim() !== "0",
    google,
  };
}

let cached: { readonly env: Env; readonly config: AuthConfig } | undefined;

/** Cấu hình của process này (đọc một lần từ process.env). */
export function authConfig(): AuthConfig {
  if (cached?.env !== process.env) cached = { env: process.env, config: readAuthConfig(process.env) };
  return cached.config;
}
