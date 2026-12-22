import "server-only";

/**
 * Giới hạn số request theo khoá (thường là IP) trong một cửa sổ thời gian cố định, giữ trong bộ nhớ.
 * Đủ cho một instance Phase 1. Chạy nhiều instance thì cần giới hạn ở proxy hoặc kho dùng chung.
 */
export interface RateLimiter {
  /** true nếu còn đủ `cost` lượt (mặc định 1) và trừ đi; không đủ thì không trừ. */
  take(key: string, cost?: number): boolean;
}

export interface RateLimitOptions {
  readonly limit: number;
  readonly windowMs: number;
  readonly now?: () => number;
  /** Số khoá tối đa giữ trong bộ nhớ trước khi dọn các khoá đã hết cửa sổ. */
  readonly maxKeys?: number;
}

export function createRateLimiter({ limit, windowMs, now = Date.now, maxKeys = 10_000 }: RateLimitOptions): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  /** Dọn khoá đã hết cửa sổ; vẫn đầy (khoá giả mạo hàng loạt) thì bỏ khoá cũ nhất để map không phình. */
  function makeRoom(t: number) {
    for (const [key, w] of windows) if (w.resetAt <= t) windows.delete(key);
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value;
      if (oldest === undefined) break;
      windows.delete(oldest);
    }
  }

  return {
    take(key, cost = 1) {
      const t = now();
      const w = windows.get(key);
      if (!w || w.resetAt <= t) {
        windows.delete(key);
        if (cost > limit) return false;
        if (windows.size >= maxKeys) makeRoom(t);
        windows.set(key, { count: cost, resetAt: t + windowMs });
        return true;
      }
      if (w.count + cost > limit) return false;
      windows.set(key, { count: w.count + cost, resetAt: w.resetAt });
      return true;
    },
  };
}

/** Khoá dùng khi không xác định được IP đáng tin: mọi request chung một giới hạn. */
const SHARED_KEY = "shared";

/**
 * Số proxy tin cậy đứng trước app (biến môi trường TRUSTED_PROXY_HOPS, mặc định 0).
 * 0: không tin x-forwarded-for vì client tự đặt được, mỗi giá trị giả sẽ thành một giới hạn mới.
 */
export function trustedProxyHops(env: Readonly<Record<string, string | undefined>> = process.env): number {
  const hops = Number(env.TRUSTED_PROXY_HOPS ?? 0);
  return Number.isInteger(hops) && hops > 0 ? hops : 0;
}

/**
 * Khoá client cho rate limit. Mỗi proxy nối IP nó thấy vào cuối x-forwarded-for, nên với N proxy tin cậy,
 * IP thật là mục thứ N tính từ cuối; các mục phía trước do client gửi, có thể giả.
 */
export function clientKey(headers: Headers, hops: number = trustedProxyHops()): string {
  if (hops < 1) return SHARED_KEY;
  const chain = (headers.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
  return chain.length >= hops ? chain[chain.length - hops]! : SHARED_KEY;
}
