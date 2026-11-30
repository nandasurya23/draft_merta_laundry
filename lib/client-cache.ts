interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const DEFAULT_TTL_MS = 30_000; // 30 seconds fresh window; stale data still returned immediately for SWR

/**
 * Returns cached entry if present (even if stale, marked with isFresh: false for SWR background refresh).
 */
export function getCached<T>(key: string): { data: T; isFresh: boolean } | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  return {
    data: entry.data as T,
    isFresh: Date.now() < entry.expiresAt,
  };
}

/**
 * Stores data in memory cache with a freshness TTL.
 */
export function setCached<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): void {
  // Prevent unbounded growth in long-running POS browser sessions
  if (cacheStore.size > 200) {
    const firstKey = cacheStore.keys().next().value;
    if (firstKey !== undefined) {
      cacheStore.delete(firstKey);
    }
  }
  cacheStore.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

/**
 * Invalidates all cache entries whose key starts with the given prefix.
 */
export function invalidateCache(prefix: string): void {
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
}

/**
 * Clears the entire client cache (used on login/logout to avoid cross-account data leaks).
 */
export function clearAllCache(): void {
  cacheStore.clear();
}
