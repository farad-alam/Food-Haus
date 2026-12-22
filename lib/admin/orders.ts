import { asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { order, orderItem, settings } from "@/db/schema";
import type { Db } from "@/lib/db/client";

// Kitchen order board data and status changes (R9.3-R9.5, R8.7, R9.13).

export const ACTIVE = ["received", "preparing", "ready", "out_for_delivery"] as const;
const CLOSED = ["completed", "rejected", "cancelled", "refunded"] as const;
export const RECENT_CLOSED_HOURS = 3;

export type BoardOrder = {
  id: number;
  number: number;
  status: string;
  type: "delivery" | "collection";
  paymentMethod: "card" | "cash";
  paymentStatus: string;
  total: number;
  customerName: string;
  phone: string;
  address: string | null;
  postcode: string | null;
  note: string | null;
  prepMinutes: number | null;
  rejectionReason: string | null;
  createdAt: string;
  items: { name: string; quantity: number; options: { name: string; priceChange: number }[] }[];
};

/**
 * Orders for the board: active ones, plus recently finished ones for reference.
 * `pending_payment` is never included: unpaid card orders must not reach the
 * kitchen (R8.7). Contains customer contact details, so only call behind guard().
 */
export async function loadBoard(db: Db, now: Date): Promise<{ active: BoardOrder[]; recent: BoardOrder[]; defaultPrepMinutes: number; paused: boolean; pausedMessage: string | null }> {
  const since = new Date(now.getTime() - RECENT_CLOSED_HOURS * 3_600_000);
  const rows = await db
    .select()
    .from(order)
    .where(
      sql`(${inArray(order.status, [...ACTIVE])}) or (${inArray(order.status, [...CLOSED])} and ${gte(order.updatedAt, since)})`,
    )
    .orderBy(desc(order.createdAt), desc(order.id));
  const ids = rows.map((r) => r.id);
  const lines = ids.length ? await db.select().from(orderItem).where(inArray(orderItem.orderId, ids)).orderBy(asc(orderItem.id)) : [];
  const [s] = await db.select({ d: settings.defaultPrepMinutes, p: settings.paused, m: settings.pausedMessage }).from(settings).where(eq(settings.id, 1)).limit(1);

  const toBoard = (r: (typeof rows)[number]): BoardOrder => ({
    id: r.id,
    number: r.number!,
    status: r.status,
    type: r.type,
    paymentMethod: r.paymentMethod,
    paymentStatus: r.paymentStatus,
    total: r.total,
    customerName: r.customerName,
    phone: r.phone,
    address: r.address,
    postcode: r.postcode,
    note: r.note,
    prepMinutes: r.prepMinutes,
    rejectionReason: r.rejectionReason,
    createdAt: r.createdAt.toISOString(),
    items: lines.filter((l) => l.orderId === r.id).map((l) => ({ name: l.name, quantity: l.quantity, options: l.options })),
  });
  const all = rows.map(toBoard);
  return {
    active: all.filter((o) => (ACTIVE as readonly string[]).includes(o.status)),
    recent: all.filter((o) => !(ACTIVE as readonly string[]).includes(o.status)),
    defaultPrepMinutes: s?.d ?? 20,
    paused: s?.p ?? false,
    pausedMessage: s?.m ?? null,
  };
}

// ---- status changes ---------------------------------------------------------

export type OrderAction = "accept" | "reject" | "ready" | "out_for_delivery" | "completed";
export const ORDER_ACTIONS: readonly OrderAction[] = ["accept", "reject", "ready", "out_for_delivery", "completed"];

type Type = "delivery" | "collection";
type Status = typeof order.$inferSelect.status;
/** From-statuses allowed for each action, and the status it moves to. */
export function transition(action: OrderAction, type: Type): { from: Status[]; to: Status } {
  switch (action) {
    case "accept":
      return { from: ["received"], to: "preparing" };
    case "reject":
      return { from: ["received", "preparing"], to: "rejected" };
    case "ready":
      return { from: ["preparing"], to: "ready" };
    case "out_for_delivery":
      return { from: type === "delivery" ? ["ready"] : [], to: "out_for_delivery" };
    case "completed":
      return { from: type === "delivery" ? ["out_for_delivery"] : ["ready"], to: "completed" };
  }
}

export type ActionInput = { orderId: number; action: OrderAction; prepMinutes?: number; reason?: string; userId: number; now: Date };
export type ActionResult =
  | { ok: true; status: string; refundNeeded: boolean }
  | { ok: false; code: "NOT_FOUND" | "INVALID" | "BAD_TRANSITION"; message: string; currentStatus?: string };

export async function applyOrderAction(db: Db, a: ActionInput): Promise<ActionResult> {
  const [o] = await db.select().from(order).where(eq(order.id, a.orderId)).limit(1);
  if (!o) return { ok: false, code: "NOT_FOUND", message: "Order not found." };

  if (a.action === "accept" && !(Number.isInteger(a.prepMinutes) && a.prepMinutes! >= 1 && a.prepMinutes! <= 180)) {
    return { ok: false, code: "INVALID", message: "Choose a preparation time between 1 and 180 minutes." };
  }
  const reason = a.reason?.trim();
  if (a.action === "reject" && (!reason || reason.length > 200)) {
    return { ok: false, code: "INVALID", message: "Give the customer a reason (up to 200 characters)." };
  }

  const t = transition(a.action, o.type);
  if (!t.from.includes(o.status)) {
    return {
      ok: false,
      code: "BAD_TRANSITION",
      currentStatus: o.status,
      message: "This order has already moved on. The board will refresh.",
    };
  }

  const beforeJson = JSON.stringify({ status: o.status });
  const afterJson = JSON.stringify({
    status: t.to,
    ...(a.prepMinutes ? { prepMinutes: a.prepMinutes } : {}),
    ...(reason ? { reason } : {}),
  });
  const fromList = sql.join(t.from.map((s) => sql`${s}::order_status`), sql`, `);

  // ONE atomic statement performs the conditional status update, promo release (on reject),
  // and audit_log insert together — saving a DB round-trip and preventing unaudited mutations
  // or spurious audit entries if another tablet won the race.
  const res =
    a.action === "reject"
      ? await db.execute<{ id: number }>(sql`
          with updated as (
            update "order"
            set status = ${t.to}::order_status,
                rejection_reason = ${reason!},
                updated_at = ${a.now}
            where id = ${o.id} and status in (${fromList})
            returning id, offer_id
          ),
          released as (
            update offer
            set used_count = greatest(used_count - 1, 0)
            where id in (select offer_id from updated where offer_id is not null)
          ),
          audited as (
            insert into audit_log (user_id, action, entity, before, after, at)
            select ${a.userId}, ${`order.${a.action}`}, ${`order:${o.id}`}, ${beforeJson}::jsonb, ${afterJson}::jsonb, ${a.now}
            from updated
          )
          select id from updated
        `)
      : await db.execute<{ id: number }>(sql`
          with updated as (
            update "order"
            set status = ${t.to}::order_status,
                prep_minutes = coalesce(${a.action === "accept" ? a.prepMinutes! : null}::integer, prep_minutes),
                updated_at = ${a.now}
            where id = ${o.id} and status in (${fromList})
            returning id
          ),
          audited as (
            insert into audit_log (user_id, action, entity, before, after, at)
            select ${a.userId}, ${`order.${a.action}`}, ${`order:${o.id}`}, ${beforeJson}::jsonb, ${afterJson}::jsonb, ${a.now}
            from updated
          )
          select id from updated
        `);

  // Lost a race with another tablet: the conditional update matched nothing.
  if (res.rows.length === 0) {
    const [cur] = await db.select({ s: order.status }).from(order).where(eq(order.id, o.id));
    return { ok: false, code: "BAD_TRANSITION", currentStatus: cur?.s, message: "This order has already moved on. The board will refresh." };
  }

  return { ok: true, status: t.to, refundNeeded: a.action === "reject" && o.paymentMethod === "card" && o.paymentStatus === "paid" };
}
