import { and, eq, ne, sql } from "drizzle-orm";
import { auditLog, offer, order, stripeEvent } from "@/db/schema";
import type { Db } from "@/lib/db/client";

// Stripe event handling (R8.3, R8.5). An order becomes paid ONLY here, from a
// signature-verified event, never because the customer returned to the site.
//
// Safety properties:
//  - Replays are harmless: seen event ids are skipped, and every state change
//    is a conditional UPDATE inside ONE atomic db.batch() transaction with the
//    `stripe_event` insert, so a crash can never mark an event "seen" without
//    its effect being applied (or leave a late payment unrecorded).
//  - `event.livemode` is checked against the configured Stripe key mode so a
//    misconfigured test webhook can never fulfil live orders.
//  - An event only affects an order whose stored Stripe session id matches the
//    session in the event (with safe atomic recovery if `stripeSessionId` was
//    still NULL due to a transient persistence hiccup), and only if the amount
//    and currency match what we stored: a mismatch is logged, audited, alerted
//    and NOT fulfilled.
//  - Pay by Bank / asynchronous settlements mark `asyncPaymentPending = true`
//    so the 45-minute unpaid sweeper does not cancel in-flight bank transfers.
//  - Refunds (`charge.refunded`) and disputes (`charge.dispute.created`) are
//    tracked via `stripePaymentIntentId` and trigger owner alerts.

export type StripeEvent = {
  id: string;
  type: string;
  livemode?: boolean;
  data: { object: StripeEventObject };
};

export type StripeEventObject = {
  id?: string;
  payment_status?: string;
  amount_total?: number;
  amount?: number;
  amount_refunded?: number;
  refunded?: boolean;
  currency?: string;
  client_reference_id?: string | null;
  payment_intent?: string | null;
  reason?: string;
  status?: string;
  metadata?: Record<string, string> | null;
};

export type PaymentAlert = {
  kind: "amount_mismatch" | "paid_but_order_not_pending" | "dispute_created" | "livemode_mismatch";
  eventId: string;
  orderId?: number;
  orderNumber?: number | null;
  detail: string;
};

export type ProcessEventOptions = {
  /** Expected `event.livemode` (true for live keys / production, false for test keys). */
  expectedLivemode?: boolean;
  /** Called once, only when this event is the one that marked the order paid. */
  onPaid?: (orderId: number) => void;
  /** Called on payment anomalies (amount mismatch, late payment on cancelled order, chargeback dispute, livemode mismatch). */
  onAlert?: (alert: PaymentAlert) => void;
};

export type EventResult =
  | "duplicate"
  | "paid"
  | "awaiting_payment"
  | "cancelled"
  | "refunded"
  | "dispute_recorded"
  | "already_handled"
  | "paid_but_order_not_pending" // customer paid for an order we had cancelled: needs a refund
  | "unknown_order"
  | "amount_mismatch"
  | "livemode_mismatch"
  | "ignored";

const POSITIVE_INT_RE = /^\d{1,9}$/;
function parseOrderId(raw: unknown): number | null {
  if (typeof raw !== "string" || !POSITIVE_INT_RE.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function paymentIntentOf(obj: StripeEventObject): string | null {
  return typeof obj.payment_intent === "string" && obj.payment_intent.startsWith("pi_") ? obj.payment_intent : null;
}

export async function processStripeEvent(
  db: Db,
  event: StripeEvent,
  now: Date,
  onPaidOrOpts?: ((orderId: number) => void) | ProcessEventOptions,
): Promise<EventResult> {
  const opts: ProcessEventOptions = typeof onPaidOrOpts === "function" ? { onPaid: onPaidOrOpts } : (onPaidOrOpts ?? {});
  const fireAlert = (alert: PaymentAlert) => {
    try {
      opts.onAlert?.(alert);
    } catch (e) {
      console.error("onAlert hook failed", e instanceof Error ? e.message : e);
    }
  };

  if (opts.expectedLivemode !== undefined && typeof event.livemode === "boolean" && event.livemode !== opts.expectedLivemode) {
    console.error("stripe livemode mismatch; rejecting event", event.id, event.type, event.livemode);
    fireAlert({
      kind: "livemode_mismatch",
      eventId: event.id,
      detail: `Received Stripe event ${event.id} (${event.type}) with livemode=${String(event.livemode)} when expected=${String(opts.expectedLivemode)}.`,
    });
    return "livemode_mismatch";
  }

  const [seen] = await db.select({ id: stripeEvent.id }).from(stripeEvent).where(eq(stripeEvent.id, event.id)).limit(1);
  if (seen) return "duplicate";

  const record = db.insert(stripeEvent).values({ id: event.id, type: event.type, processedAt: now }).onConflictDoNothing();
  const obj = event.data?.object ?? {};

  // ---- Refunds & Disputes (Charge / Dispute objects) -------------------------
  if (event.type === "charge.refunded") {
    const pi = paymentIntentOf(obj);
    const metaOrderId = parseOrderId(obj.metadata?.order_id);
    const [o] = pi
      ? await db.select().from(order).where(eq(order.stripePaymentIntentId, pi)).limit(1)
      : metaOrderId
        ? await db.select().from(order).where(eq(order.id, metaOrderId)).limit(1)
        : [];
    if (!o) {
      await record;
      return "unknown_order";
    }
    const isFullRefund =
      obj.refunded === true || (typeof obj.amount === "number" && typeof obj.amount_refunded === "number" && obj.amount_refunded >= obj.amount);
    if (!isFullRefund) {
      await db.batch([
        db.insert(auditLog).values({
          userId: null,
          action: "stripe.partial_refund",
          entity: `order:${o.id}`,
          before: { status: o.status, paymentStatus: o.paymentStatus },
          after: { amountRefunded: obj.amount_refunded ?? null, eventId: event.id },
          at: now,
        }),
        record,
      ]);
      return "refunded";
    }
    const [updated] = await db.batch([
      db
        .update(order)
        .set({ status: "refunded", paymentStatus: "refunded", updatedAt: now })
        .where(and(eq(order.id, o.id), ne(order.paymentStatus, "refunded")))
        .returning({ id: order.id }),
      db.insert(auditLog).values({
        userId: null,
        action: "stripe.refunded",
        entity: `order:${o.id}`,
        before: { status: o.status, paymentStatus: o.paymentStatus },
        after: { status: "refunded", paymentStatus: "refunded", eventId: event.id },
        at: now,
      }),
      record,
    ]);
    return updated.length === 1 ? "refunded" : "already_handled";
  }

  if (event.type === "charge.dispute.created") {
    const pi = paymentIntentOf(obj);
    const metaOrderId = parseOrderId(obj.metadata?.order_id);
    const [o] = pi
      ? await db.select().from(order).where(eq(order.stripePaymentIntentId, pi)).limit(1)
      : metaOrderId
        ? await db.select().from(order).where(eq(order.id, metaOrderId)).limit(1)
        : [];
    await db.batch([
      db.insert(auditLog).values({
        userId: null,
        action: "stripe.dispute.created",
        entity: o ? `order:${o.id}` : `stripe_dispute:${obj.id ?? event.id}`,
        before: o ? { status: o.status, paymentStatus: o.paymentStatus } : null,
        after: { disputeId: obj.id ?? null, reason: obj.reason ?? null, amount: obj.amount ?? null, eventId: event.id },
        at: now,
      }),
      record,
    ]);
    console.error("STRIPE DISPUTE CREATED", event.id, o?.id ?? "unknown_order", obj.reason ?? "");
    fireAlert({
      kind: "dispute_created",
      eventId: event.id,
      orderId: o?.id,
      orderNumber: o?.number ?? null,
      detail: `A customer opened a Stripe payment dispute${o ? ` for order #${o.number}` : ""}${obj.reason ? ` (${obj.reason})` : ""}. Review it in the Stripe Dashboard immediately.`,
    });
    return "dispute_recorded";
  }

  // ---- Checkout Session events -----------------------------------------------
  const paidTypes = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];
  const cancelTypes = ["checkout.session.async_payment_failed", "checkout.session.expired"];
  if (!paidTypes.includes(event.type) && !cancelTypes.includes(event.type)) {
    await record;
    return "ignored";
  }

  const orderId = parseOrderId(obj.metadata?.order_id);
  let [o] =
    orderId && obj.id
      ? await db.select().from(order).where(and(eq(order.id, orderId), eq(order.stripeSessionId, obj.id))).limit(1)
      : [];

  // Safe recovery for a transient persistence gap where Stripe created the session but
  // checkout crashed/lagged before writing `order.stripeSessionId`.
  if (!o && orderId && obj.id) {
    const [unattached] = await db
      .select()
      .from(order)
      .where(and(eq(order.id, orderId), eq(order.paymentMethod, "card"), sql`${order.stripeSessionId} is null`))
      .limit(1);
    if (unattached) {
      const canRecover =
        paidTypes.includes(event.type) &&
        obj.payment_status === "paid" &&
        obj.client_reference_id === String(unattached.id) &&
        obj.amount_total === unattached.total &&
        obj.currency?.toLowerCase() === "gbp";
      if (canRecover) {
        o = unattached;
      } else {
        // Do NOT mark `event.id` seen yet — let Stripe retry once checkout finishes saving `stripeSessionId`.
        throw new Error(`stripe session not yet attached to order ${unattached.id}`);
      }
    }
  }

  if (!o) {
    console.error("stripe event for unknown order/session", event.id, event.type);
    await record;
    return "unknown_order";
  }

  const pi = paymentIntentOf(obj);

  if (paidTypes.includes(event.type)) {
    if (obj.payment_status !== "paid") {
      // Async settlement (e.g. Pay by Bank): mark in-flight so the 45-min unpaid sweeper won't cancel it.
      await db.batch([
        db
          .update(order)
          .set({
            asyncPaymentPending: true,
            ...(pi ? { stripePaymentIntentId: pi } : {}),
            updatedAt: now,
          })
          .where(and(eq(order.id, o.id), eq(order.status, "pending_payment"))),
        record,
      ]);
      return "awaiting_payment";
    }
    if (obj.amount_total !== o.total || obj.currency?.toLowerCase() !== "gbp") {
      console.error("stripe amount mismatch; not fulfilling", event.id, o.id);
      await db.batch([
        db.insert(auditLog).values({
          userId: null,
          action: "stripe.amount_mismatch",
          entity: `order:${o.id}`,
          before: { expectedTotal: o.total, currency: "gbp" },
          after: { amountTotal: obj.amount_total ?? null, currency: obj.currency ?? null, eventId: event.id },
          at: now,
        }),
        record,
      ]);
      fireAlert({
        kind: "amount_mismatch",
        eventId: event.id,
        orderId: o.id,
        orderNumber: o.number,
        detail: `Stripe reported ${obj.amount_total ?? "unknown"} (${obj.currency ?? "unknown"}) for order #${o.number}, expected ${o.total} gbp. Order was NOT sent to the kitchen.`,
      });
      return "amount_mismatch";
    }

    // Single atomic transaction covers BOTH the normal pending->received path AND the late-payment
    // cancelled/rejected path, plus event deduplication. No stale-read races, no lost payment records.
    const commonPaid = {
      paymentStatus: "paid" as const,
      asyncPaymentPending: false,
      ...(o.stripeSessionId === null && obj.id ? { stripeSessionId: obj.id } : {}),
      ...(pi ? { stripePaymentIntentId: pi } : {}),
      updatedAt: now,
    };
    const [fulfilled, latePaid] = await db.batch([
      db
        .update(order)
        .set({ status: "received", ...commonPaid })
        .where(and(eq(order.id, o.id), eq(order.status, "pending_payment")))
        .returning({ id: order.id }),
      db
        .update(order)
        .set(commonPaid)
        .where(and(eq(order.id, o.id), ne(order.status, "pending_payment"), ne(order.paymentStatus, "paid")))
        .returning({ id: order.id, status: order.status }),
      record,
    ]);

    if (fulfilled.length === 1) {
      try {
        opts.onPaid?.(o.id);
      } catch (e) {
        console.error("onPaid hook failed", e instanceof Error ? e.message : e); // payment is already recorded
      }
      return "paid";
    }
    if (latePaid.length === 1) {
      console.error("PAID ORDER NOT PENDING: refund or reinstate manually", o.id, latePaid[0].status);
      try {
        await db.insert(auditLog).values({
          userId: null,
          action: "stripe.paid_not_pending",
          entity: `order:${o.id}`,
          before: { status: latePaid[0].status, paymentStatus: o.paymentStatus },
          after: { status: latePaid[0].status, paymentStatus: "paid", eventId: event.id },
          at: now,
        });
      } catch (e) {
        console.error("late payment audit failed", e instanceof Error ? e.message : e);
      }
      fireAlert({
        kind: "paid_but_order_not_pending",
        eventId: event.id,
        orderId: o.id,
        orderNumber: o.number,
        detail: `Payment succeeded for order #${o.number} after it was already marked "${latePaid[0].status}". Refund the customer in the Stripe Dashboard or reinstate manually.`,
      });
      return "paid_but_order_not_pending";
    }
    return "already_handled";
  }

  // async_payment_failed / expired: cancel, clear async flag, and give the promo use back,
  // all in one transaction. The offer release runs FIRST so its subquery still sees the order
  // as pending; both are no-ops if it already left that state.
  const failed = event.type === "checkout.session.async_payment_failed";
  const pending = and(eq(order.id, o.id), eq(order.status, "pending_payment"));
  const [, cancelled] = await db.batch([
    db
      .update(offer)
      .set({ usedCount: sql`greatest(${offer.usedCount} - 1, 0)` })
      .where(eq(offer.id, sql`(select ${order.offerId} from ${order} where ${pending})`)),
    db
      .update(order)
      .set({ status: "cancelled", asyncPaymentPending: false, ...(failed ? { paymentStatus: "failed" as const } : {}), updatedAt: now })
      .where(pending)
      .returning({ id: order.id }),
    record,
  ]);
  return cancelled.length === 1 ? "cancelled" : "already_handled";
}
