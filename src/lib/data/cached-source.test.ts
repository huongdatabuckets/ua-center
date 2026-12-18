import { describe, expect, test, vi } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { CachedSource, cacheKey } from "./cached-source";
import type { DataSource, LeafRow } from "./types";

const RANGE = { from: 20261210, to: 20261217 };

function setup(load: DataSource["load"] = async () => [leaf()]) {
  let time = 0;
  const inner: DataSource = { listGames: vi.fn(async () => []), load: vi.fn(load) };
  const cached = new CachedSource(inner, { ttlMs: 1000, maxEntries: 2, now: () => time });
  return { inner, cached, advance: (ms: number) => (time += ms) };
}

describe("cacheKey", () => {
  test("ignores the order and repeats of filter values", () => {
    expect(cacheKey("g", { ...RANGE, country: ["VN", "US", "US"] })).toBe(cacheKey("g", { ...RANGE, country: ["US", "VN"] }));
    expect(cacheKey("g", RANGE)).not.toBe(cacheKey("g", { ...RANGE, to: 20261216 }));
  });
});

describe("CachedSource", () => {
  test("answers the same request from one call while it is fresh", async () => {
    const { inner, cached, advance } = setup();

    const first = await cached.load("g", RANGE);
    advance(999);
    expect(await cached.load("g", RANGE)).toBe(first);
    expect(inner.load).toHaveBeenCalledTimes(1);

    advance(1);
    await cached.load("g", RANGE);
    expect(inner.load).toHaveBeenCalledTimes(2);
  });

  test("shares one call between requests that arrive while it runs", async () => {
    let finish: (rows: readonly LeafRow[]) => void = () => undefined;
    const { inner, cached } = setup(() => new Promise((resolve) => (finish = resolve)));

    const both = Promise.all([cached.load("g", RANGE), cached.load("g", RANGE)]);
    finish([leaf()]);
    const [a, b] = await both;

    expect(a).toBe(b);
    expect(inner.load).toHaveBeenCalledTimes(1);
  });

  test("does not keep a failure", async () => {
    let fail = true;
    const { inner, cached } = setup(async () => {
      if (fail) throw new Error("busy");
      return [leaf()];
    });

    await expect(cached.load("g", RANGE)).rejects.toThrow("busy");
    fail = false;
    await expect(cached.load("g", RANGE)).resolves.toHaveLength(1);
    expect(inner.load).toHaveBeenCalledTimes(2);
  });

  test("keeps at most maxEntries results, dropping the oldest", async () => {
    const { inner, cached } = setup();

    for (const to of [20261215, 20261216, 20261217]) await cached.load("g", { ...RANGE, to });
    await cached.load("g", { ...RANGE, to: 20261217 });
    await cached.load("g", { ...RANGE, to: 20261215 });

    expect(inner.load).toHaveBeenCalledTimes(4);
  });
});
