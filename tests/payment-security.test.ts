import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { deriveSubkey } from "@/lib/auth/kdf";
import { payloadFingerprint } from "@/lib/checkout-service";
import { checkoutSchema } from "@/lib/checkout-schema";
import { MAX_WEBHOOK_BYTES, POST as webhookPost } from "@/app/api/stripe/webhook/route";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());

describe("Stripe webhook size cap (F-02)", () => {
  it("rejects oversized payloads with 413 before signature verification (even without Content-Length)", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_cap");
    const big = "x".repeat(MAX_WEBHOOK_BYTES + 1024);
    const withLen = await webhookPost(
      new Request("https://foodhaus.test/api/stripe/webhook", {
        method: "POST",
        headers: { "content-length": String(big.length) },
        body: big,
      }),
    );
    expect(withLen.status).toBe(413);

    // Chunked stream without Content-Length is still capped during streaming read.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("a".repeat(70_000)));
        controller.enqueue(new TextEncoder().encode("b".repeat(70_000)));
        controller.close();
      },
    });
    const chunked = await webhookPost(
      new Request("https://foodhaus.test/api/stripe/webhook", {
        method: "POST",
        body: stream,
        // @ts-expect-error -- Node fetch requires duplex for ReadableStream bodies
        duplex: "half",
      }),
    );
    expect(chunked.status).toBe(413);
  });
});

describe("HKDF subkey separation (F-13)", () => {
  it("derives distinct 32-byte subkeys for different purposes from one master secret", async () => {
    const master = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    const a = await deriveSubkey(master, "food-haus:ip-hash:v1");
    const b = await deriveSubkey(master, "food-haus:password-pepper:v1");
    const a2 = await deriveSubkey(master, "food-haus:ip-hash:v1");
    expect(a).toHaveLength(32);
    expect(b).toHaveLength(32);
    expect([...a]).toEqual([...a2]);
    expect([...a]).not.toEqual([...b]);
  });
});

describe("checkout payloadFingerprint (F-06)", () => {
  const sample = (over: Record<string, unknown> = {}) =>
    checkoutSchema.parse({
      idempotencyKey: crypto.randomUUID(),
      items: [{ itemId: "burgers-classic-burger", quantity: 1, optionIds: ["b", "a"] }],
      orderType: "collection",
      paymentMethod: "card",
      name: "Alice",
      phone: "07123456789",
      email: "alice@example.test",
      ...over,
    });

  it("is stable across option ordering and detects basket or payment tampering", async () => {
    const h1 = await payloadFingerprint(sample({ items: [{ itemId: "burgers-classic-burger", quantity: 1, optionIds: ["b", "a"] }] }));
    const h2 = await payloadFingerprint(sample({ items: [{ itemId: "burgers-classic-burger", quantity: 1, optionIds: ["a", "b"] }] }));
    const h3 = await payloadFingerprint(sample({ items: [{ itemId: "burgers-classic-burger", quantity: 2, optionIds: ["a", "b"] }] }));
    const h4 = await payloadFingerprint(sample({ paymentMethod: "cash" }));
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toBe(h4);
  });
});

describe("strict nonce CSP proxy (F-08)", () => {
  it("issues unique per-request nonces with NO unsafe-inline in script-src and blocks GA4 on /checkout and /admin", () => {
    const r1 = proxy(new NextRequest("https://foodhaus.test/checkout"));
    const r2 = proxy(new NextRequest("https://foodhaus.test/checkout"));
    const csp1 = r1.headers.get("content-security-policy")!;
    const csp2 = r2.headers.get("content-security-policy")!;

    expect(csp1).toContain("'nonce-");
    expect(csp1).not.toBe(csp2); // unique per-request nonce
    const scriptDir = csp1.split(";").find((d) => d.trim().startsWith("script-src"))!;
    expect(scriptDir).not.toContain("'unsafe-inline'");
    expect(scriptDir).not.toContain("googletagmanager.com");
    expect(scriptDir).not.toContain("js.stripe.com");
    expect(r1.headers.get("referrer-policy")).toBe("no-referrer");

    const admin = proxy(new NextRequest("https://foodhaus.test/admin/orders"));
    const adminCsp = admin.headers.get("content-security-policy")!;
    expect(adminCsp).toContain("form-action 'self'");
    expect(adminCsp).not.toContain("checkout.stripe.com");
    expect(adminCsp).not.toContain("googletagmanager.com");
    expect(admin.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
