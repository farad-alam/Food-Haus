// Minimal Stripe Checkout client over fetch (no SDK: smaller bundle, runs on
// Workers). Only what the order flow needs. `fetchImpl` is injectable for tests.

/** Card payment window. Stripe's minimum is 30; asking for 31 survives clock skew. The terms page says "about 30 minutes". */
export const CHECKOUT_EXPIRY_MINUTES = 31;

/** Pinned Stripe API version so dashboard upgrades cannot silently change response or webhook shapes. */
export const STRIPE_API_VERSION = "2024-06-20";
export const STRIPE_TIMEOUT_MS = 15_000;
export const STRIPE_CHECKOUT_ORIGIN = "https://checkout.stripe.com";

export type CheckoutSessionInput = {
  secretKey: string;
  orderId: number;
  orderNumber: number;
  amountPence: number;
  email: string;
  successUrl: string;
  cancelUrl: string;
  now: Date;
  /** Immutable order creation time used to derive deterministic `expires_at` across idempotent retries. */
  createdAt?: Date;
  fetchImpl?: typeof fetch;
};

export type StripeSession = { id: string; url: string };
export type RetrievedStripeSession = { id: string; url: string | null; status: "open" | "complete" | "expired" | string };

const API = "https://api.stripe.com/v1/checkout/sessions";

/** Key classification helpers for livemode validation and preflight checks. */
export const isLiveStripeKey = (key: string): boolean => /^(sk|rk)_live_/.test(key.trim());
export const isTestStripeKey = (key: string): boolean => /^(sk|rk)_test_/.test(key.trim());
export const isRestrictedStripeKey = (key: string): boolean => /^rk_(live|test)_/.test(key.trim());
export function stripeKeyLivemode(key: string | undefined): boolean | undefined {
  if (!key) return undefined;
  if (isLiveStripeKey(key)) return true;
  if (isTestStripeKey(key)) return false;
  return undefined;
}

/** Ensures Stripe Checkout redirect URLs only ever point at Stripe's hosted checkout origin. */
export function isValidStripeCheckoutUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.origin === STRIPE_CHECKOUT_ORIGIN;
  } catch {
    return false;
  }
}

function apiVersion(): string {
  return process.env.STRIPE_API_VERSION?.trim() || STRIPE_API_VERSION;
}

type RawSessionBody = { id?: string; url?: string | null; status?: string; error?: { message?: string; param?: string } } | null;

async function readBody(res: Response): Promise<RawSessionBody> {
  return (await res.json().catch(() => null)) as RawSessionBody;
}

function parseCreated(res: Response, body: RawSessionBody): StripeSession {
  if (!res.ok || !body?.id || typeof body.url !== "string" || !isValidStripeCheckoutUrl(body.url)) {
    throw new Error(`Stripe error ${res.status}: ${body?.error?.message ?? "unexpected response"}`);
  }
  return { id: body.id, url: body.url };
}

function buildCreateForm(i: CheckoutSessionInput, expiresBase: Date): URLSearchParams {
  return new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "gbp",
    "line_items[0][price_data][unit_amount]": String(i.amountPence),
    "line_items[0][price_data][product_data][name]": `Food Haus order ${i.orderNumber}`,
    customer_email: i.email,
    client_reference_id: String(i.orderId),
    "metadata[order_id]": String(i.orderId),
    "metadata[order_number]": String(i.orderNumber),
    // Checkout Session metadata does NOT propagate automatically to PaymentIntent/Charge; attach explicitly
    // so dashboard records, refunds, and chargeback webhooks map straight back to the order.
    "payment_intent_data[metadata][order_id]": String(i.orderId),
    "payment_intent_data[metadata][order_number]": String(i.orderNumber),
    "payment_intent_data[description]": `Food Haus order #${i.orderNumber}`,
    success_url: i.successUrl,
    cancel_url: i.cancelUrl,
    // R8.2: about 30 minutes. Stripe's minimum is 30, so ask for 31 to survive clock skew.
    // Anchored to `createdAt` so idempotent retries send identical parameters.
    expires_at: String(Math.floor(expiresBase.getTime() / 1000) + CHECKOUT_EXPIRY_MINUTES * 60),
  });
}

async function postCreate(f: typeof fetch, secretKey: string, idempotencyKey: string, form: URLSearchParams) {
  const res = await f(API, {
    method: "POST",
    signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": apiVersion(),
      "Idempotency-Key": idempotencyKey,
    },
    body: form,
  });
  return { res, body: await readBody(res) };
}

/**
 * One line item for the whole basket at the server-computed total. Offers can
 * make the total differ from the sum of lines, and Stripe cannot take a
 * negative line, so the single summary line is what guarantees the customer is
 * charged exactly the total we stored. Itemisation lives in our own emails.
 */
export async function createCheckoutSession(i: CheckoutSessionInput): Promise<StripeSession> {
  const f = i.fetchImpl ?? fetch;
  const anchor = i.createdAt ?? i.now;
  // Same order -> same parameters & idempotency key even if we retry after a network/DB failure.
  const first = await postCreate(f, i.secretKey, `food-haus-order-${i.orderId}`, buildCreateForm(i, anchor));
  if (first.res.ok) return parseCreated(first.res, first.body);

  // If the very first attempt never succeeded at Stripe (e.g. Stripe outage) and the customer retried >60s later,
  // `anchor + 31m` can fall under Stripe's 30-minute minimum. Fall back once to a fresh key anchored at `now`.
  if (
    first.res.status === 400 &&
    i.createdAt &&
    i.now.getTime() - i.createdAt.getTime() > 60_000 &&
    (first.body?.error?.param === "expires_at" || /expires_at/i.test(first.body?.error?.message ?? ""))
  ) {
    const retryKey = `food-haus-order-${i.orderId}-r${Math.floor(i.now.getTime() / 60_000)}`;
    const retry = await postCreate(f, i.secretKey, retryKey, buildCreateForm(i, i.now));
    return parseCreated(retry.res, retry.body);
  }
  return parseCreated(first.res, first.body);
}

export async function retrieveCheckoutSession(
  secretKey: string,
  sessionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RetrievedStripeSession> {
  const res = await fetchImpl(`${API}/${encodeURIComponent(sessionId)}`, {
    signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": apiVersion(),
    },
  });
  const body = await readBody(res);
  if (!res.ok || !body?.id) {
    throw new Error(`Stripe error ${res.status}: ${body?.error?.message ?? "unexpected response"}`);
  }
  const url = typeof body.url === "string" && body.url.length > 0 ? body.url : null;
  if (url !== null && !isValidStripeCheckoutUrl(url)) {
    throw new Error("Stripe error: unexpected checkout redirect origin");
  }
  return { id: body.id, url, status: typeof body.status === "string" ? body.status : url ? "open" : "expired" };
}
