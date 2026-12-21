import { and, eq, gte, lte, ne, or, sql } from "drizzle-orm";
import { closure, offer, openingHours, order, orderItem } from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { loadMenuRows, loadOffers, loadSettings, loadZones } from "@/lib/db/menu-repo";
import type { ClosureRow, HoursRow } from "@/lib/hours";
import { closedMessage, shopState } from "@/lib/shop-status";
import { rowsToMenu, type Menu } from "@/lib/menu-model";
import { parsePostcode, priceOrder, type OfferRule, type PricingError, type Zone } from "@/lib/pricing";
import type { CheckoutInput } from "@/lib/checkout-schema";
import { CHECKOUT_EXPIRY_MINUTES, createCheckoutSession, retrieveCheckoutSession } from "@/lib/stripe";
import { isPromoError, promoBlocked, recordPromoFailure } from "@/lib/promo-throttle";
import { newOrderToken } from "@/lib/token";
import { verifyTurnstile } from "@/lib/turnstile";
import { deriveSubkey } from "@/lib/auth/kdf";

// Order creation (R8.2, R8.6, R13.7). Flow:
//   idempotency lookup (with payload fingerprint & open/expiry guards) ->
//   bot check -> open/paused -> server-side pricing ->
//   card pending-order caps / cash caps -> reserve promo use ->
//   insert order + lines atomically ->
//   cash: received | card: create Stripe Checkout Session, return its URL.
// The browser's prices are never read: only ids and quantities reach pricing.
// Card orders stay `pending_payment` until the Stripe webhook (separate
// handler) marks them paid; they never reach the kitchen board before that.

export const MAX_PENDING_CARD_PER_IP = 5;
export const MAX_PENDING_CARD_PER_CONTACT = 3;
export const PENDING_CARD_WINDOW_MINUTES = 45;
export const ASYNC_PAYMENT_EXPIRY_HOURS = 72;

export type CheckoutContext = {
  menu: Menu;
  zones: Zone[];
  offers: OfferRule[];
  hours: HoursRow[];
  closures: ClosureRow[];
  settings: {
    paused: boolean;
    pausedMessage: string | null;
    cashMaxPence: number | null;
    cashDailyCapPerPhone: number;
    cashDailyCapPerIp: number;
  };
};

export async function loadCheckoutContext(db: Db): Promise<CheckoutContext> {
  const [rows, zones, offers, hours, closures, settings] = await Promise.all([
    loadMenuRows(db),
    loadZones(db),
    loadOffers(db),
    db.select().from(openingHours),
    db.select().from(closure),
    loadSettings(db),
  ]);
  return {
    menu: rowsToMenu(rows),
    zones,
    offers,
    hours,
    closures,
    settings: {
      paused: settings?.paused ?? false,
      pausedMessage: settings?.pausedMessage ?? null,
      cashMaxPence: settings ? settings.cashMaxPence : 5000,
      cashDailyCapPerPhone: settings?.cashDailyCapPerPhone ?? 3,
      cashDailyCapPerIp: settings?.cashDailyCapPerIp ?? 5,
    },
  };
}

export type CheckoutDeps = {
  db: Db;
  now: Date;
  siteUrl: string;
  clientIp: string | null;
  /** Master key (HKDF-derived into a dedicated IP-HMAC subkey). Without it, per-IP caps are skipped. */
  ipHashKey?: string;
  stripeSecretKey?: string;
  turnstileSecret?: string;
  /** When true (production), missing Turnstile secret or missing client IP/key fails closed. */
  requireProductionControls?: boolean;
  fetchImpl?: typeof fetch;
  loadContext?: (db: Db) => Promise<CheckoutContext>;
  /** Called once a CASH order is stored as received (card orders notify after payment). */
  onOrderPlaced?: (orderId: number) => void;
};

export type CheckoutOutcome =
  | { status: 200 | 201; body: { ok: true; token: string; number: number; checkoutUrl?: string } }
  | { status: number; body: { ok: false; code: string; message: string; errors?: PricingError[] } };

const fail = (status: number, code: string, message: string, errors?: PricingError[]): CheckoutOutcome => ({
  status,
  body: { ok: false, code, message, errors },
});

/** Domain-separated HMAC-SHA256 of the client IP (never reuses raw SECRET_BOX_KEY bytes). */
export async function ipHash(ip: string, key: string): Promise<string> {
  const subkey = await deriveSubkey(key, "food-haus:ip-hash:v1");
  const k = await crypto.subtle.importKey("raw", subkey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`ip:${ip}`)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Deterministic SHA-256 fingerprint of the order payload to catch conflicting idempotencyKey reuse. */
export async function payloadFingerprint(input: CheckoutInput): Promise<string> {
  const canonical = JSON.stringify({
    items: input.items.map((i) => ({ itemId: i.itemId, quantity: i.quantity, optionIds: [...i.optionIds].sort() })),
    orderType: input.orderType,
    paymentMethod: input.paymentMethod,
    phone: input.phone,
    email: input.email,
    postcode: input.orderType === "delivery" ? (parsePostcode(input.postcode ?? "")?.formatted ?? input.postcode ?? "") : "",
    promoCode: input.promoCode?.trim().toUpperCase() ?? "",
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function releaseOffer(db: Db, offerId: number) {
  await db.update(offer).set({ usedCount: sql`greatest(${offer.usedCount} - 1, 0)` }).where(eq(offer.id, offerId));
}

async function cancelStaleOrder(db: Db, o: OrderRow, now: Date) {
  const pending = and(eq(order.id, o.id), eq(order.status, "pending_payment"));
  await db.batch([
    db
      .update(offer)
      .set({ usedCount: sql`greatest(${offer.usedCount} - 1, 0)` })
      .where(eq(offer.id, sql`(select ${order.offerId} from ${order} where ${pending})`)),
    db.update(order).set({ status: "cancelled", asyncPaymentPending: false, updatedAt: now }).where(pending),
  ]);
}

type OrderRow = typeof order.$inferSelect;

/** Existing order for this idempotency key: hand back the same result (R13.7), safely validated. */
async function resume(deps: CheckoutDeps, existing: OrderRow, currentHash: string): Promise<CheckoutOutcome> {
  if (existing.payloadHash && existing.payloadHash !== currentHash) {
    return fail(409, "IDEMPOTENCY_CONFLICT", "Your basket or details changed. Please tap Pay again to start a fresh checkout.");
  }
  const base = { ok: true as const, token: existing.token, number: existing.number! };
  if (existing.paymentMethod !== "card" || existing.paymentStatus === "paid" || existing.status !== "pending_payment") {
    return { status: 200, body: base };
  }
  if (!deps.stripeSecretKey) return fail(503, "PAYMENTS_UNAVAILABLE", "Card payment is not available right now.");

  if (existing.stripeSessionId) {
    try {
      const s = await retrieveCheckoutSession(deps.stripeSecretKey, existing.stripeSessionId, deps.fetchImpl);
      if (s.status !== "open" || !s.url) {
        if (s.status === "expired") await cancelStaleOrder(deps.db, existing, deps.now);
        return fail(409, "SESSION_EXPIRED", "Your payment session has expired. Please tap Pay again to start a new checkout.");
      }
      return { status: 200, body: { ...base, checkoutUrl: s.url } };
    } catch {
      return fail(502, "PAYMENT_START_FAILED", "We could not resume the payment. Please try again.");
    }
  }

  // No Stripe session was attached yet: never open a brand-new Stripe session for an expired order
  // or after the shop has closed/paused.
  const ageMs = deps.now.getTime() - existing.createdAt.getTime();
  if (ageMs > CHECKOUT_EXPIRY_MINUTES * 60_000) {
    await cancelStaleOrder(deps.db, existing, deps.now);
    return fail(409, "ORDER_EXPIRED", "Your checkout attempt timed out. Please tap Pay again to place a fresh order.");
  }
  const ctx = await (deps.loadContext ?? loadCheckoutContext)(deps.db);
  const state = shopState({ paused: ctx.settings.paused, pausedMessage: ctx.settings.pausedMessage, hours: ctx.hours, closures: ctx.closures }, deps.now);
  if (!state.open) {
    return fail(409, state.reason === "paused" ? "SHOP_PAUSED" : "SHOP_CLOSED", closedMessage(state, deps.now)!);
  }
  try {
    const s = await createAndAttachSession(deps, existing);
    return { status: 200, body: { ...base, checkoutUrl: s.url } };
  } catch {
    return fail(502, "PAYMENT_START_FAILED", "We could not start the payment. Please try again.");
  }
}

async function createAndAttachSession(deps: CheckoutDeps, o: OrderRow) {
  const s = await createCheckoutSession({
    secretKey: deps.stripeSecretKey!,
    orderId: o.id,
    orderNumber: o.number!,
    amountPence: o.total,
    email: o.email,
    successUrl: `${deps.siteUrl}/order/${o.token}`,
    cancelUrl: `${deps.siteUrl}/checkout?cancelled=1`,
    now: deps.now,
    // Fixed per order so idempotent retries never fail Stripe's parameter-equality check.
    createdAt: o.createdAt,
    fetchImpl: deps.fetchImpl,
  });
  await deps.db.update(order).set({ stripeSessionId: s.id, updatedAt: deps.now }).where(eq(order.id, o.id));
  return s;
}

export async function createOrder(deps: CheckoutDeps, input: CheckoutInput): Promise<CheckoutOutcome> {
  const { db, now } = deps;

  if (deps.requireProductionControls) {
    if (!deps.turnstileSecret) {
      console.error("checkout refused: TURNSTILE_SECRET_KEY is not configured in production");
      return fail(503, "SERVICE_UNAVAILABLE", "Online ordering is temporarily unavailable. Please try again shortly.");
    }
    if (!deps.clientIp || !deps.ipHashKey) {
      console.error("checkout refused: missing CF-Connecting-IP or IP hash key in production");
      return fail(503, "SERVICE_UNAVAILABLE", "Online ordering is temporarily unavailable. Please try again shortly.");
    }
  }

  const currentHash = await payloadFingerprint(input);
  const [existing] = await db.select().from(order).where(eq(order.idempotencyKey, input.idempotencyKey)).limit(1);
  if (existing) return resume(deps, existing, currentHash);

  if (deps.turnstileSecret && !(await verifyTurnstile(input.turnstileToken, deps.turnstileSecret, deps.clientIp, deps.fetchImpl))) {
    return fail(403, "BOT_CHECK_FAILED", "We could not verify you are human. Please try again.");
  }

  const ctx = await (deps.loadContext ?? loadCheckoutContext)(db);

  const state = shopState({ paused: ctx.settings.paused, pausedMessage: ctx.settings.pausedMessage, hours: ctx.hours, closures: ctx.closures }, now);
  if (!state.open) {
    // R6.8: the same sentences the website banner shows, including when ordering reopens.
    return fail(409, state.reason === "paused" ? "SHOP_PAUSED" : "SHOP_CLOSED", closedMessage(state, now)!);
  }

  const hash = deps.clientIp && deps.ipHashKey ? await ipHash(deps.clientIp, deps.ipHashKey) : null;
  const promo = input.promoCode || undefined;
  // R6.14: promo-code guessing is throttled per client, here as well as in /api/quote.
  if (promo && hash && (await promoBlocked(db, hash, now))) {
    return fail(429, "PROMO_THROTTLED", "Too many promo code attempts. Please try again in a few minutes.");
  }

  // Neon-friendly on-demand cleanup: if a limited promo is being checked or card checkout is starting,
  // expire stale (>45m) non-async unpaid card orders right here while Neon is already awake, avoiding
  // a 24/7 5-minute cron that would prevent Neon free tier from auto-suspending.
  const hasLimitedPromo = Boolean(promo || ctx.offers.some((o) => o.usageLimit != null));
  if (input.paymentMethod === "card" || hasLimitedPromo) {
    await expireUnpaidOrders(db, now).catch((e) => console.error("on-demand expiry failed", e instanceof Error ? e.message : e));
  }

  const priced = priceOrder({
    menu: ctx.menu,
    zones: ctx.zones,
    offers: ctx.offers,
    items: input.items,
    orderType: input.orderType,
    postcode: input.postcode,
    promoCode: input.promoCode,
    paymentMethod: input.paymentMethod,
    cashMaxPence: ctx.settings.cashMaxPence,
    now,
  });
  if (!priced.ok && promo && hash && priced.errors.some((e) => isPromoError(e.code))) await recordPromoFailure(db, hash, now);
  if (!priced.ok) return fail(422, "INVALID_ORDER", priced.errors[0]?.message ?? "Your order could not be priced.", priced.errors);

  // R6.15: daily caps on cash orders per phone and per IP (rolling 24h).
  const cashSince = new Date(now.getTime() - 24 * 3_600_000);
  const cashLive = and(eq(order.paymentMethod, "cash"), gte(order.createdAt, cashSince), ne(order.status, "cancelled"));
  if (input.paymentMethod === "cash") {
    const [[p], [i]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(order).where(and(cashLive, eq(order.phone, input.phone))),
      hash ? db.select({ n: sql<number>`count(*)::int` }).from(order).where(and(cashLive, eq(order.ipHash, hash))) : Promise.resolve([{ n: 0 }]),
    ]);
    if (p.n >= ctx.settings.cashDailyCapPerPhone || i.n >= ctx.settings.cashDailyCapPerIp) {
      return fail(429, "CASH_LIMIT", "You have reached today's limit for cash orders. Please pay by card.");
    }
  }

  // Card pending-order caps: stops unpaid card checkout flooding, Stripe rate-limit exhaustion,
  // and limited-promo starvation without blocking legitimate customers.
  if (input.paymentMethod === "card") {
    if (!deps.stripeSecretKey) {
      return fail(503, "PAYMENTS_UNAVAILABLE", "Card payment is not available right now. Please choose cash on delivery or collection.");
    }
    const pendingSince = new Date(now.getTime() - PENDING_CARD_WINDOW_MINUTES * 60_000);
    const pendingCard = and(
      eq(order.paymentMethod, "card"),
      eq(order.status, "pending_payment"),
      gte(order.createdAt, pendingSince),
    );
    const [[byContact], [byIp]] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(order)
        .where(and(pendingCard, or(eq(order.phone, input.phone), eq(order.email, input.email)))),
      hash
        ? db.select({ n: sql<number>`count(*)::int` }).from(order).where(and(pendingCard, eq(order.ipHash, hash)))
        : Promise.resolve([{ n: 0 }]),
    ]);
    if (byContact.n >= MAX_PENDING_CARD_PER_CONTACT || byIp.n >= MAX_PENDING_CARD_PER_IP) {
      return fail(
        429,
        "CARD_PENDING_LIMIT",
        "You already have unpaid card checkouts in progress. Please finish an open payment or try again in a few minutes.",
      );
    }
  }

  // Reserve a promo use atomically: the conditional UPDATE only succeeds while
  // the limit has room, so two simultaneous orders cannot both take the last use.
  let reservedOffer: number | null = null;
  if (priced.appliedOffer) {
    const offerId = Number(priced.appliedOffer.id);
    const got = await db
      .update(offer)
      .set({ usedCount: sql`${offer.usedCount} + 1` })
      .where(and(eq(offer.id, offerId), sql`(${offer.usageLimit} is null or ${offer.usedCount} < ${offer.usageLimit})`))
      .returning({ id: offer.id });
    if (got.length === 0) return fail(422, "PROMO_USED_UP", "That offer has been fully used.");
    reservedOffer = offerId;
  }

  const token = newOrderToken();
  let created: OrderRow;
  try {
    // Pre-allocate the id so the order and its lines go in ONE transaction.
    const seq = await db.execute<{ id: string }>(sql`select nextval(pg_get_serial_sequence('"order"', 'id'))::text as id`);
    const id = Number(seq.rows[0].id);
    const [row] = await db.batch([
      db
        .insert(order)
        .values({
          id,
          token,
          idempotencyKey: input.idempotencyKey,
          payloadHash: currentHash,
          type: input.orderType,
          status: input.paymentMethod === "cash" ? "received" : "pending_payment",
          paymentMethod: input.paymentMethod,
          paymentStatus: "unpaid",
          subtotal: priced.subtotal,
          deliveryFee: priced.deliveryFee,
          discount: priced.discount,
          total: priced.total,
          customerName: input.name,
          phone: input.phone,
          email: input.email,
          address: input.orderType === "delivery" ? input.address : null,
          postcode: input.orderType === "delivery" ? (parsePostcode(input.postcode ?? "")?.formatted ?? input.postcode) : null,
          note: input.note || null,
          ipHash: hash,
          offerId: reservedOffer,
        })
        .returning(),
      db.insert(orderItem).values(
        priced.lines.map((l) => ({
          orderId: id,
          name: l.name,
          unitPrice: l.unitPrice,
          quantity: l.quantity,
          options: l.options.map((o) => ({ name: o.name, priceChange: o.priceChange })),
          lineTotal: l.lineTotal,
        })),
      ),
    ]);
    created = row[0];
  } catch (e) {
    if (reservedOffer !== null) await releaseOffer(db, reservedOffer);
    // A concurrent request with the same key won the unique index: return its order.
    const [winner] = await db.select().from(order).where(eq(order.idempotencyKey, input.idempotencyKey)).limit(1);
    if (winner) return resume(deps, winner, currentHash);
    throw e;
  }

  // Close the TOCTOU burst race on cash daily caps deterministically by ordering on `order.id`:
  // if concurrent requests pushed this order past the cap, roll this specific order back.
  if (input.paymentMethod === "cash") {
    const [[pAfter], [iAfter]] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(order)
        .where(and(cashLive, eq(order.phone, input.phone), lte(order.id, created.id))),
      hash
        ? db
            .select({ n: sql<number>`count(*)::int` })
            .from(order)
            .where(and(cashLive, eq(order.ipHash, hash), lte(order.id, created.id)))
        : Promise.resolve([{ n: 0 }]),
    ]);
    if (pAfter.n > ctx.settings.cashDailyCapPerPhone || iAfter.n > ctx.settings.cashDailyCapPerIp) {
      await db.batch([
        db.delete(orderItem).where(eq(orderItem.orderId, created.id)),
        db.delete(order).where(eq(order.id, created.id)),
        ...(reservedOffer !== null
          ? [db.update(offer).set({ usedCount: sql`greatest(${offer.usedCount} - 1, 0)` }).where(eq(offer.id, reservedOffer))]
          : []),
      ]);
      return fail(429, "CASH_LIMIT", "You have reached today's limit for cash orders. Please pay by card.");
    }
    try {
      deps.onOrderPlaced?.(created.id);
    } catch (e) {
      console.error("onOrderPlaced hook failed", e instanceof Error ? e.message : e); // the order is already stored
    }
    return { status: 201, body: { ok: true, token, number: created.number! } };
  }

  if (!deps.stripeSecretKey) return fail(503, "PAYMENTS_UNAVAILABLE", "Card payment is not available right now.");
  try {
    const s = await createAndAttachSession(deps, created);
    return { status: 201, body: { ok: true, token, number: created.number!, checkoutUrl: s.url } };
  } catch {
    // Order stays pending_payment; a retry with the same key creates the session cleanly.
    return fail(502, "PAYMENT_START_FAILED", "We could not start the payment. Please try again.");
  }
}

/**
 * R8.7: card orders never paid are cancelled (and their promo use released atomically
 * in ONE CTE statement) so they cannot linger. Stripe sessions expire at ~31 minutes,
 * so non-async orders older than `olderThanMinutes` (default 45) can no longer be paid.
 * Asynchronous settlements (Pay by Bank, `async_payment_pending = true`) are given up
 * to 72 hours before expiry so in-flight transfers are not cancelled mid-settlement.
 */
export async function expireUnpaidOrders(db: Db, now: Date, olderThanMinutes = 45): Promise<number> {
  const cutoff = new Date(now.getTime() - olderThanMinutes * 60_000);
  const asyncCutoff = new Date(now.getTime() - ASYNC_PAYMENT_EXPIRY_HOURS * 3_600_000);
  const res = await db.execute<{ n: number }>(sql`
    with expired as (
      update "order"
      set status = 'cancelled', async_payment_pending = false, updated_at = ${now}
      where status = 'pending_payment'
        and payment_method = 'card'
        and (
          (async_payment_pending = false and created_at < ${cutoff})
          or (async_payment_pending = true and created_at < ${asyncCutoff})
        )
      returning id, offer_id
    ),
    counts as (
      select offer_id, count(*)::int as n
      from expired
      where offer_id is not null
      group by offer_id
    ),
    released as (
      update offer
      set used_count = greatest(offer.used_count - counts.n, 0)
      from counts
      where offer.id = counts.offer_id
    )
    select count(*)::int as n from expired
  `);
  return Number(res.rows[0]?.n ?? 0);
}
