// Short-lived result cache in front of a DataSource. Every Databuckets query runs for real and the
// organization has a request limit (HTTP 429), so the same report asked twice within a few minutes, or by two
// people at once, is answered from one call (docs/DATA.md "Phase 2").
import type { DataSource, LeafRow, LoadParams } from "./types";

export interface CacheOptions {
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly now?: () => number;
}

interface Entry {
  readonly expires: number;
  readonly rows: Promise<readonly LeafRow[]>;
}

const sortedList = (values: readonly string[] | undefined) => [...new Set(values ?? [])].sort();

/** Same key for the same request whatever the order of filter values. */
export function cacheKey(gameId: string, params: LoadParams): string {
  return JSON.stringify([gameId, params.from, params.to, sortedList(params.network), sortedList(params.campaign), sortedList(params.country)]);
}

export class CachedSource implements DataSource {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(
    private readonly inner: DataSource,
    private readonly options: CacheOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  listGames() {
    return this.inner.listGames();
  }

  load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    const key = cacheKey(gameId, params);
    const now = this.now();
    const hit = this.entries.get(key);
    if (hit && hit.expires > now) return hit.rows;

    const rows = this.inner.load(gameId, params);
    this.remember(key, { expires: now + this.options.ttlMs, rows });
    // A failure is not kept: the next request tries again.
    rows.catch(() => {
      if (this.entries.get(key)?.rows === rows) this.entries.delete(key);
    });
    return rows;
  }

  private remember(key: string, entry: Entry): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
    const now = this.now();
    for (const [oldKey, old] of this.entries) {
      if (this.entries.size <= this.options.maxEntries && old.expires > now) break;
      if (oldKey !== key) this.entries.delete(oldKey);
    }
  }
}
