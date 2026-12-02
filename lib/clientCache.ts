/**
 * Lightweight client-side in-memory SWR cache + in-flight request deduplication.
 * Prevents duplicate parallel RPC/Server Action calls and enables instant UI hydration
 * when switching between routes/tabs across Student, Teacher, and Assistant portals.
 */

interface CacheEntry<T> {
  value: T;
  timestamp: number;
  ttlMs: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function getCachedValue<T>(key: string, allowStale = false): T | undefined {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  const age = Date.now() - entry.timestamp;
  if (!allowStale && age > entry.ttlMs) {
    return undefined;
  }
  return entry.value;
}

export function setCachedValue<T>(key: string, value: T, ttlMs = 30_000): void {
  memoryCache.set(key, {
    value,
    timestamp: Date.now(),
    ttlMs,
  });
}

export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { ttlMs?: number; forceRefresh?: boolean }
): Promise<T> {
  const ttlMs = options?.ttlMs ?? 30_000;
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh) {
    const hit = getCachedValue<T>(key, false);
    if (hit !== undefined) {
      return hit;
    }
  }

  const inflight = inflightRequests.get(key) as Promise<T> | undefined;
  if (inflight) {
    return inflight;
  }

  const promise = fetcher()
    .then((result) => {
      setCachedValue(key, result, ttlMs);
      return result;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}

export function invalidateCache(prefixOrKey?: string): void {
  if (!prefixOrKey) {
    memoryCache.clear();
    inflightRequests.clear();
    return;
  }
  for (const key of Array.from(memoryCache.keys())) {
    if (key === prefixOrKey || key.startsWith(prefixOrKey)) {
      memoryCache.delete(key);
    }
  }
  for (const key of Array.from(inflightRequests.keys())) {
    if (key === prefixOrKey || key.startsWith(prefixOrKey)) {
      inflightRequests.delete(key);
    }
  }
}

export function clearAllClientCache(): void {
  memoryCache.clear();
  inflightRequests.clear();
}
