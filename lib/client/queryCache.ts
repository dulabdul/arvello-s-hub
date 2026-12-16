"use client";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const DEFAULT_TTL_MS = 60_000;

export function getCached<T>(key: string, maxAgeMs = DEFAULT_TTL_MS): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    store.delete(key);
    return undefined;
  }
  return entry.data as T;
}

export function setCached<T>(key: string, data: T): void {
  store.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export async function fetchJsonCached<T>(url: string, force = false): Promise<T> {
  if (!force) {
    const pending = inflight.get(url);
    if (pending) return pending as Promise<T>;
  }

  const req = fetch(url)
    .then(async (res) => {
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setCached(url, json);
      return json as T;
    })
    .finally(() => {
      inflight.delete(url);
    });

  inflight.set(url, req);
  return req;
}
