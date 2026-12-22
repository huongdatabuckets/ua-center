/**
 * Băm và kiểm mật khẩu bằng scrypt (node:crypto). Không import "server-only" để script
 * `npm run auth:hash` (chạy bằng node) dùng chung được; file này không chứa bí mật nào.
 *
 * Định dạng: `scrypt:N:r:p:salt:hash` (salt và hash là base64url). Không dùng `$` vì Next đọc .env
 * có mở rộng biến, `$N` sẽ bị thay mất.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

export interface ScryptParams {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}

/** Tham số tối thiểu OWASP khuyến nghị cho scrypt (N = 2^17, r = 8, p = 1), tốn khoảng 128 MiB mỗi lần kiểm. */
export const PASSWORD_PARAMS: ScryptParams = Object.freeze({ N: 2 ** 17, r: 8, p: 1 });
export const MIN_PASSWORD_LENGTH = 12;

const KEY_BYTES = 32;
const SALT_BYTES = 16;
/** Chặn chuỗi băm có tham số quá lớn (làm treo server khi kiểm). */
const MAX_N = 2 ** 20;
const MAX_RP = 16;

function scryptAsync(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  const options: ScryptOptions = { N: params.N, r: params.r, p: params.p, maxmem: 256 * params.N * params.r + 1024 * 1024 };
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFC"), salt, KEY_BYTES, options, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

interface Parsed {
  readonly params: ScryptParams;
  readonly salt: Buffer;
  readonly hash: Buffer;
}

const isPowerOfTwo = (n: number) => Number.isInteger(n) && n > 1 && (n & (n - 1)) === 0;

function parse(stored: string): Parsed | null {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [N, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
  if (!isPowerOfTwo(N) || N > MAX_N) return null;
  if (![r, p].every((x) => Number.isInteger(x) && x >= 1 && x <= MAX_RP)) return null;
  const salt = Buffer.from(parts[4]!, "base64url");
  const hash = Buffer.from(parts[5]!, "base64url");
  if (salt.length < 8 || hash.length !== KEY_BYTES) return null;
  return { params: { N, r, p }, salt, hash };
}

export const isPasswordHash = (stored: string): boolean => parse(stored) !== null;

export async function hashPassword(password: string, params: ScryptParams = PASSWORD_PARAMS): Promise<string> {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`The password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  const salt = randomBytes(SALT_BYTES);
  const hash = await scryptAsync(password, salt, params);
  return ["scrypt", params.N, params.r, params.p, salt.toString("base64url"), hash.toString("base64url")].join(":");
}

/** So mật khẩu với chuỗi băm, thời gian so không phụ thuộc vị trí lệch. Chuỗi băm hỏng thì trả false. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  const actual = await scryptAsync(password, parsed.salt, parsed.params);
  return timingSafeEqual(actual, parsed.hash);
}
