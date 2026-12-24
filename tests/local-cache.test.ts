import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached, cachedKv, clearLocalCache, deleteKvCacheKeys, KV_TTL_MS, TTL_MS } from "@/lib/local-cache";

const CF_CTX_SYMBOL = Symbol.for("__cloudflare-context__");

function createFakeKv() {
  const data = new Map<string, { raw: string; expirationTtl?: number }>();
  return {
    data,
    get: vi.fn(async (key: string, type: "json") => {
      const entry = data.get(key);
      if (!entry) return null;
      return type === "json" ? JSON.parse(entry.raw) : entry.raw;
    }),
    put: vi.fn(async (key: string, value: string, options?: { expirationTtl?: number }) => {
      data.set(key, { raw: value, expirationTtl: options?.expirationTtl });
    }),
    delete: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  clearLocalCache();
});
afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as Record<symbol, unknown>)[CF_CTX_SYMBOL];
});

describe("per-instance cache for the public data", () => {
  it("serves a loaded value until it is 30 seconds old, then loads again", async () => {
    const load = vi.fn(async () => ({ n: load.mock.calls.length }));
    expect((await cached("k", load)).n).toBe(1);
    expect((await cached("k", load)).n).toBe(1);
    vi.advanceTimersByTime(TTL_MS - 1);
    expect((await cached("k", load)).n).toBe(1);
    vi.advanceTimersByTime(2);
    expect((await cached("k", load)).n).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("NEVER shares work between concurrent requests: every miss does its own load", async () => {
    const gates: (() => void)[] = [];
    const load = vi.fn(() => new Promise<string>((resolve) => gates.push(() => resolve("v"))));
    const a = cached("k", load);
    const b = cached("k", load); // a second request arriving while the first is still loading
    expect(load).toHaveBeenCalledTimes(2);
    gates[1](); // the second finishes while the first never does (its request was cancelled)
    expect(await b).toBe("v");
    gates[0]();
    expect(await a).toBe("v");
  });
  it("a request that never finishes cannot block a later one", async () => {
    let first = true;
    const load = vi.fn(() => (first ? ((first = false), new Promise<string>(() => {})) : Promise.resolve("ok")));
    void cached("k", load); // abandoned: never settles
    expect(await cached("k", load)).toBe("ok");
  });
  it("a failure is thrown to that request and not remembered", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce("fine");
    await expect(cached("k", load)).rejects.toThrow("db down");
    expect(await cached("k", load)).toBe("fine");
  });
  it("callers get their own copy: changing it does not change what the next caller reads", async () => {
    const a = await cached("k", async () => ({ items: [1, 2] }));
    a.items.push(3);
    const b = await cached("k", async () => ({ items: [9] }));
    expect(b.items).toEqual([1, 2]);
  });
  it("clearing by prefix forgets only that group", async () => {
    await cached("menu", async () => 1);
    await cached("offers:public", async () => 2);
    await cached("settings:notice", async () => 3);
    clearLocalCache("offers");
    expect(await cached("menu", async () => 10)).toBe(1);
    expect(await cached("offers:public", async () => 20)).toBe(20);
    expect(await cached("settings:notice", async () => 30)).toBe(3);
    clearLocalCache();
    expect(await cached("menu", async () => 11)).toBe(11);
  });
});

describe("Cloudflare KV 24-hour cache (cachedKv & deleteKvCacheKeys)", () => {
  it("stores { v } with 86400s TTL on miss and serves subsequent reads from KV without calling load again", async () => {
    const kv = createFakeKv();
    (globalThis as Record<symbol, unknown>)[CF_CTX_SYMBOL] = { env: { NEXT_INC_CACHE_KV: kv } };

    const load = vi.fn(async () => ({ items: ["Classic Burger"] }));
    expect(await cachedKv("menu", load)).toEqual({ items: ["Classic Burger"] });
    expect(load).toHaveBeenCalledTimes(1);
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(kv.put.mock.calls[0][2]).toEqual({ expirationTtl: KV_TTL_MS / 1000 });
    expect(kv.put.mock.calls[0][2]?.expirationTtl).toBe(86_400);
    expect(JSON.parse(kv.put.mock.calls[0][1])).toEqual({ v: { items: ["Classic Burger"] } });

    expect(await cachedKv("menu", load)).toEqual({ items: ["Classic Burger"] });
    expect(load).toHaveBeenCalledTimes(1);
    expect(kv.get).toHaveBeenCalledTimes(2);
  });

  it("caches null values as hits instead of treating them as misses", async () => {
    const kv = createFakeKv();
    (globalThis as Record<symbol, unknown>)[CF_CTX_SYMBOL] = { env: { NEXT_INC_CACHE_KV: kv } };

    const load = vi.fn(async () => null as string | null);
    expect(await cachedKv("settings:notice", load)).toBeNull();
    expect(await cachedKv("settings:notice", load)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("never caches a rejected load call", async () => {
    const kv = createFakeKv();
    (globalThis as Record<symbol, unknown>)[CF_CTX_SYMBOL] = { env: { NEXT_INC_CACHE_KV: kv } };

    const load = vi.fn().mockRejectedValueOnce(new Error("neon down")).mockResolvedValueOnce("recovered");
    await expect(cachedKv("menu", load)).rejects.toThrow("neon down");
    expect(kv.put).not.toHaveBeenCalled();

    expect(await cachedKv("menu", load)).toBe("recovered");
    expect(kv.put).toHaveBeenCalledTimes(1);
  });

  it("deleteKvCacheKeys purges the targeted key so the next read reloads fresh data", async () => {
    const kv = createFakeKv();
    (globalThis as Record<symbol, unknown>)[CF_CTX_SYMBOL] = { env: { NEXT_INC_CACHE_KV: kv } };

    const load = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    expect(await cachedKv("menu", load)).toBe("old");
    expect(await cachedKv("menu", load)).toBe("old");

    await deleteKvCacheKeys(["menu"]);
    expect(kv.delete).toHaveBeenCalledTimes(1);
    expect(await cachedKv("menu", load)).toBe("new");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("falls back to in-memory cache when NEXT_INC_CACHE_KV is not bound", async () => {
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    expect(await cachedKv("menu", load)).toBe(1);
    expect(await cachedKv("menu", load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);

    clearLocalCache("menu");
    expect(await cachedKv("menu", load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
