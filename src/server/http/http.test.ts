import { describe, expect, test } from "vitest";

import { BusyError, createLimiter } from "./limiter";
import { clientKey, createRateLimiter, trustedProxyHops } from "./rate-limit";

describe("createRateLimiter", () => {
  test("weighted takes never pass what is left", () => {
    const limiter = createRateLimiter({ limit: 4, windowMs: 100, now: () => 0 });

    expect([limiter.take("a", 3), limiter.take("a", 2), limiter.take("a", 1), limiter.take("a")]).toEqual([true, false, true, false]);
  });

  test("allows up to the limit inside a window and opens again in the next one", () => {
    let t = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 100, now: () => t });

    expect([limiter.take("a"), limiter.take("a"), limiter.take("a"), limiter.take("b")]).toEqual([true, true, false, true]);
    t = 100;
    expect(limiter.take("a")).toBe(true);
  });

  test("drops keys whose window has passed once it holds too many", () => {
    let t = 0;
    const limiter = createRateLimiter({ limit: 1, windowMs: 10, now: () => t, maxKeys: 2 });
    limiter.take("a");
    limiter.take("b");
    t = 20;
    limiter.take("c");

    expect(limiter.take("a")).toBe(true);
  });
});

describe("clientKey", () => {
  const headers = (forwarded: string) => new Headers({ "x-forwarded-for": forwarded });

  test("without a trusted proxy every client shares one key, whatever the header says", () => {
    expect(trustedProxyHops({})).toBe(0);
    expect(clientKey(headers("1.1.1.1"), 0)).toBe("shared");
  });

  test("with N trusted proxies the client is the Nth address from the end", () => {
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: "2" })).toBe(2);
    expect(clientKey(headers("9.9.9.9, 1.1.1.1"), 1)).toBe("1.1.1.1");
    expect(clientKey(headers("9.9.9.9, 1.1.1.1, 10.0.0.1"), 2)).toBe("1.1.1.1");
    expect(clientKey(headers("1.1.1.1"), 2)).toBe("shared");
  });
});

describe("createLimiter", () => {
  test("runs at most the limit at once and refuses past the queue", async () => {
    const limiter = createLimiter(1, 1);
    let release!: () => void;
    const first = limiter.run(() => new Promise<string>((resolve) => (release = () => resolve("first"))));
    const second = limiter.run(async () => "second");

    await expect(limiter.run(async () => "third")).rejects.toBeInstanceOf(BusyError);
    expect([limiter.active, limiter.queued]).toEqual([1, 1]);
    release();
    expect(await Promise.all([first, second])).toEqual(["first", "second"]);
  });

  test("refuses a limit that is not a positive whole number", () => {
    expect(() => createLimiter(0)).toThrow(RangeError);
  });
});
