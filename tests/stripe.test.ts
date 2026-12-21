import { describe, expect, it } from "vitest";
import {
  createCheckoutSession,
  isLiveStripeKey,
  isRestrictedStripeKey,
  isTestStripeKey,
  isValidStripeCheckoutUrl,
  retrieveCheckoutSession,
  STRIPE_API_VERSION,
  stripeKeyLivemode,
} from "@/lib/stripe";

const base = {
  secretKey: "sk_test_x",
  orderId: 7,
  orderNumber: 1007,
  amountPence: 1598,
  email: "a@b.co",
  successUrl: "https://x.test/order/tok",
  cancelUrl: "https://x.test/checkout?cancelled=1",
  now: new Date("2026-11-04T12:00:00Z"),
};

describe("stripe checkout session", () => {
  it("sends exactly the server total, pinned API version, PaymentIntent metadata, idempotency key and ~31 minute expiry", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/c/1" });
    }) as unknown as typeof fetch;
    const s = await createCheckoutSession({ ...base, fetchImpl });
    expect(s).toEqual({ id: "cs_test_1", url: "https://checkout.stripe.com/c/1" });
    const body = new URLSearchParams(seen!.init.body as URLSearchParams);
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("1598");
    expect(body.get("line_items[0][price_data][currency]")).toBe("gbp");
    expect(body.get("metadata[order_id]")).toBe("7");
    expect(body.get("metadata[order_number]")).toBe("1007");
    expect(body.get("payment_intent_data[metadata][order_id]")).toBe("7");
    expect(body.get("payment_intent_data[metadata][order_number]")).toBe("1007");
    expect(body.get("payment_intent_data[description]")).toBe("Food Haus order #1007");
    expect(Number(body.get("expires_at"))).toBe(Math.floor(base.now.getTime() / 1000) + 31 * 60);
    const h = seen!.init.headers as Record<string, string>;
    expect(h["Idempotency-Key"]).toBe("food-haus-order-7");
    expect(h["Stripe-Version"]).toBe(STRIPE_API_VERSION);
    expect(h.Authorization).toBe("Bearer sk_test_x");
  });

  it("anchors expires_at to createdAt so retries keep identical parameters under Idempotency-Key", async () => {
    const createdAt = new Date("2026-11-04T12:00:00Z");
    const later = new Date("2026-11-04T12:00:45Z");
    const expires: string[] = [];
    const keys: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      expires.push(new URLSearchParams(init.body as URLSearchParams).get("expires_at")!);
      keys.push((init.headers as Record<string, string>)["Idempotency-Key"]);
      return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/c/1" });
    }) as unknown as typeof fetch;
    await createCheckoutSession({ ...base, createdAt, now: createdAt, fetchImpl });
    await createCheckoutSession({ ...base, createdAt, now: later, fetchImpl });
    expect(expires[0]).toBe(expires[1]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("retries once with a fresh idempotency key if Stripe rejects stale expires_at >60s after a failed initial attempt", async () => {
    const createdAt = new Date("2026-11-04T12:00:00Z");
    const later = new Date("2026-11-04T12:05:00Z");
    const keys: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)["Idempotency-Key"]);
      if (keys.length === 1) {
        return Response.json({ error: { param: "expires_at", message: "expires_at must be at least 30 minutes" } }, { status: 400 });
      }
      return Response.json({ id: "cs_test_retry", url: "https://checkout.stripe.com/c/retry" });
    }) as unknown as typeof fetch;
    const s = await createCheckoutSession({ ...base, createdAt, now: later, fetchImpl });
    expect(s).toEqual({ id: "cs_test_retry", url: "https://checkout.stripe.com/c/retry" });
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe("food-haus-order-7");
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("throws on Stripe errors without leaking the key and rejects untrusted redirect URLs", async () => {
    const fetchImpl = (async () => Response.json({ error: { message: "bad" } }, { status: 400 })) as unknown as typeof fetch;
    await expect(createCheckoutSession({ ...base, fetchImpl })).rejects.toThrow(/Stripe error 400: bad/);
    await expect(createCheckoutSession({ ...base, fetchImpl })).rejects.not.toThrow(/sk_test/);

    const evil = (async () => Response.json({ id: "cs_1", url: "https://evil.example/pay" })) as unknown as typeof fetch;
    await expect(createCheckoutSession({ ...base, fetchImpl: evil })).rejects.toThrow(/unexpected response/);
    expect(isValidStripeCheckoutUrl("https://checkout.stripe.com/c/pay/cs_123")).toBe(true);
    expect(isValidStripeCheckoutUrl("https://checkout.stripe.com.evil.example/c/pay")).toBe(false);
    expect(isValidStripeCheckoutUrl("http://checkout.stripe.com/c/pay")).toBe(false);
  });

  it("retrieves open and expired sessions safely without throwing on null url", async () => {
    const openFetch = (async () => Response.json({ id: "cs_1", status: "open", url: "https://checkout.stripe.com/c/1" })) as unknown as typeof fetch;
    expect(await retrieveCheckoutSession("sk_test_x", "cs_1", openFetch)).toEqual({
      id: "cs_1",
      status: "open",
      url: "https://checkout.stripe.com/c/1",
    });

    const expiredFetch = (async () => Response.json({ id: "cs_1", status: "expired", url: null })) as unknown as typeof fetch;
    expect(await retrieveCheckoutSession("sk_test_x", "cs_1", expiredFetch)).toEqual({
      id: "cs_1",
      status: "expired",
      url: null,
    });
  });

  it("classifies Stripe key modes and restricted keys", () => {
    expect(isLiveStripeKey("rk_live_123")).toBe(true);
    expect(isLiveStripeKey("sk_live_123")).toBe(true);
    expect(isTestStripeKey("rk_test_123")).toBe(true);
    expect(isRestrictedStripeKey("rk_live_123")).toBe(true);
    expect(isRestrictedStripeKey("sk_live_123")).toBe(false);
    expect(stripeKeyLivemode("rk_live_123")).toBe(true);
    expect(stripeKeyLivemode("sk_test_123")).toBe(false);
    expect(stripeKeyLivemode(undefined)).toBeUndefined();
  });
});
