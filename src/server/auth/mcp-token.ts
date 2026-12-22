import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

/**
 * A viewer's Databuckets MCP token, kept in an encrypted HttpOnly cookie: `v1.<base64url(iv | tag | ciphertext)>`,
 * AES-256-GCM. The key is derived from AUTH_SECRET with HKDF; the viewer's email is the additional authenticated
 * data, so one person's cookie does not open in another person's session. Changing AUTH_SECRET makes everyone enter
 * their token again. The token is never sent back to the browser in readable form and never logged.
 */

export const MCP_TOKEN_COOKIE = "ua_mcp";
export const MCP_TOKEN_DEFAULTS = Object.freeze({
  /** Entered once: the cookie lasts 180 days (or until the viewer removes it, or Databuckets revokes the token). */
  maxAgeSeconds: 180 * 24 * 60 * 60,
  minSecretLength: 32,
});

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** A longer cookie is ignored without trying to decrypt it. */
const MAX_COOKIE_LENGTH = 1024;
const TOKEN_PATTERN = /^dbmcp_[A-Za-z0-9_-]{20,200}$/;

type Env = Readonly<Record<string, string | undefined>>;

export const isMcpToken = (value: unknown): value is string => typeof value === "string" && TOKEN_PATTERN.test(value);

/** The secret the token cookie is encrypted with (AUTH_SECRET), or null when it is missing or too short. */
export function mcpTokenSecret(env: Env): string | null {
  const secret = env.AUTH_SECRET?.trim() ?? "";
  return secret.length >= MCP_TOKEN_DEFAULTS.minSecretLength ? secret : null;
}

const keyOf = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "ua-center", "mcp-token-cookie/v1", 32));

/** The viewer's email in lower case; "-" when sign-in is off. */
const aadOf = (subject: string | null) => Buffer.from(`ua-mcp/${VERSION}/${subject?.toLowerCase() ?? "-"}`);

/** Encrypts a token into the cookie value. */
export function sealMcpToken(token: string, secret: string, subject: string | null): string {
  if (!isMcpToken(token)) throw new Error("not a Databuckets MCP token");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  cipher.setAAD(aadOf(subject));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")}`;
}

/** Decrypts the cookie. Wrong key, wrong person, changed, broken or not an MCP token: null. */
export function openMcpToken(value: string | undefined, secret: string | null, subject: string | null): string | null {
  if (!secret || !value || value.length > MAX_COOKIE_LENGTH || !value.startsWith(`${VERSION}.`)) return null;
  const raw = Buffer.from(value.slice(VERSION.length + 1), "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, IV_BYTES));
    decipher.setAAD(aadOf(subject));
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const token = Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
    return isMcpToken(token) ? token : null;
  } catch {
    return null;
  }
}

/** A stable key (sha256) of a token: used as a cache key, never reveals the token. */
export const tokenKey = (token: string): string => createHash("sha256").update(token).digest("hex");
