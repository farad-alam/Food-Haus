// A tiny cache for public data (menu, offers, hours, notice, contact, zones), used INSTEAD of
// Next's `use cache` on this branch.
//
// Why: on Cloudflare Workers Next's `use cache` lets a request JOIN another request's still-pending
// invocation ("joining pending cross-request invocation"). That shared promise belongs to the first
// request, so if that request ends or is cancelled first (prefetches and abandoned page loads do this
// constantly) the others wait on, or inherit the failure of, something that will never finish. The
// Worker log for the failing /menu and /offers pointed exactly there (the `use cache` wrapper awaiting
// that pending entry, called from the offers component).
//
// This cache keeps only RESOLVED plain values. A miss means each request does its own load; nothing
// pending is ever shared between requests.
//
// - `cached()` keeps values in per-instance memory for TTL_MS (30 s) for non-DB sources (reviews, blog).
// - `cachedKv()` stores Neon-backed public data in Cloudflare KV (`NEXT_INC_CACHE_KV`) for 24 hours
//   (KV_TTL_MS), scoped by OpenNext build ID so every deploy starts fresh. Admin edits call
//   `deleteKvCacheKeys()` via lib/menu-cache.ts so changes go live immediately across all isolates.
//   Outside Workers (local dev, build, Vitest) it falls back to `cached()`.

export const TTL_MS = 30_000;
export const KV_TTL_MS = 24 * 60 * 60 * 1000;

type KvLike = {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
};

const CF_CTX_SYMBOL = Symbol.for("__cloudflare-context__");

function getKv(): KvLike | null {
  const ctx = (globalThis as Record<symbol, { env?: { NEXT_INC_CACHE_KV?: KvLike } } | undefined>)[CF_CTX_SYMBOL];
  const kv = ctx?.env?.NEXT_INC_CACHE_KV;
  return kv && typeof kv.get === "function" && typeof kv.put === "function" && typeof kv.delete === "function" ? kv : null;
}

function kvKey(key: string): string {
  const buildId = process.env.OPEN_NEXT_BUILD_ID || process.env.NEXT_BUILD_ID || "dev";
  return `fh-data:v1:${buildId}:${key}`;
}

const store = new Map<string, { value: unknown; expires: number }>();

export async function cached<T>(key: string, load: () => Promise<T>, ttlMs: number = TTL_MS): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return structuredClone(hit.value) as T; // callers may not change what others will read
  const value = await load(); // a failure is thrown, never stored
  store.set(key, { value: structuredClone(value), expires: Date.now() + ttlMs });
  return value;
}

/**
 * Cache plain JSON-serialisable data in Cloudflare KV for 24 hours by default.
 * Uses `{ v }` wrapping so a cached `null` value (like an empty notice bar) is
 * treated as a hit rather than a miss. Never uses the per-isolate Map when KV
 * is bound, so `deleteKvCacheKeys()` invalidates every Worker isolate at once.
 */
export async function cachedKv<T>(key: string, load: () => Promise<T>, ttlMs: number = KV_TTL_MS): Promise<T> {
  const kv = getKv();
  if (!kv) return cached(key, load, ttlMs);

  const fullKey = kvKey(key);
  try {
    const raw = await kv.get(fullKey, "json");
    if (raw && typeof raw === "object" && "v" in raw) {
      return (raw as { v: T }).v;
    }
  } catch (e) {
    if (!process.env.VITEST) console.error("kv cache read failed", key, e instanceof Error ? e.message : e);
  }

  const value = await load(); // a failure is thrown, never stored

  try {
    const expirationTtl = Math.max(60, Math.floor(ttlMs / 1000));
    await kv.put(fullKey, JSON.stringify({ v: value }), { expirationTtl });
  } catch (e) {
    if (!process.env.VITEST) console.error("kv cache write failed", key, e instanceof Error ? e.message : e);
  }

  return value;
}

/** Delete one or more keys from Cloudflare KV so the next request reloads live from Postgres. */
export async function deleteKvCacheKeys(keys: readonly string[]): Promise<void> {
  const kv = getKv();
  if (!kv || keys.length === 0) return;

  const results = await Promise.allSettled(keys.map((k) => kv.delete(kvKey(k))));
  if (!process.env.VITEST) {
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "rejected") {
        console.error("kv cache delete failed", keys[i], r.reason instanceof Error ? r.reason.message : r.reason);
      }
    }
  }
}

/** Forget everything whose key starts with `prefix` (all of it when omitted). */
export function clearLocalCache(prefix = ""): void {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
