import { describe, expect, it } from "vitest";
import { ACTIVE_STATUSES, formatRelativeAge, orderWasPlaced, paymentLine, statusLine } from "@/lib/order-status";

const base = { type: "collection" as const, paymentMethod: "card" as const, prepMinutes: null, rejectionReason: null };

describe("order status wording", () => {
  it("covers every status with a headline", () => {
    for (const status of ["pending_payment", "received", "preparing", "ready", "out_for_delivery", "completed", "rejected", "cancelled", "refunded"]) {
      expect(statusLine({ ...base, status }).headline.length).toBeGreaterThan(0);
    }
  });
  it("distinguishes ready for collection vs delivery, and shows prep time", () => {
    expect(statusLine({ ...base, status: "ready" }).headline).toBe("Ready to collect");
    expect(statusLine({ ...base, type: "delivery", status: "ready" }).headline).toMatch(/rider/);
    expect(statusLine({ ...base, status: "preparing", prepMinutes: 25 }).detail).toBe("About 25 minutes.");
  });
  it("shows the rejection reason, unpaid card cancellation, and late-paid refund-needed wording", () => {
    expect(statusLine({ ...base, status: "rejected", rejectionReason: "Out of chicken" })).toMatchObject({ tone: "bad", detail: "Out of chicken" });
    expect(statusLine({ ...base, status: "cancelled" }).headline).toMatch(/wasn’t paid/);
    expect(statusLine({ ...base, paymentMethod: "cash", status: "cancelled" }).headline).toBe("This order was cancelled");
    const latePaid = statusLine({ ...base, status: "cancelled", paymentStatus: "paid" });
    expect(latePaid.headline).toMatch(/refund/i);
    expect(latePaid.detail).not.toMatch(/haven’t been charged/i);
  });
  it("payment wording", () => {
    expect(paymentLine({ paymentMethod: "cash", paymentStatus: "unpaid", type: "delivery", total: 1598 })).toBe("Pay £15.98 in cash on delivery");
    expect(paymentLine({ paymentMethod: "card", paymentStatus: "paid", type: "delivery", total: 1 })).toBe("Paid by card");
    expect(paymentLine({ paymentMethod: "card", paymentStatus: "unpaid", type: "delivery", total: 1 })).toBe("Awaiting payment");
  });
  it("only real orders clear the basket; only moving orders refresh", () => {
    expect(orderWasPlaced("received")).toBe(true);
    for (const s of ["pending_payment", "cancelled", "rejected"]) expect(orderWasPlaced(s)).toBe(false);
    expect(ACTIVE_STATUSES).not.toContain("completed");
    expect(ACTIVE_STATUSES).toContain("pending_payment");
  });
});

describe("formatRelativeAge", () => {
  const NOW = Date.parse("2026-12-23T12:00:00Z");
  const ago = (mins: number) => new Date(NOW - mins * 60_000).toISOString();

  it.each([
    [0, "just now"],
    [0.5, "just now"],
    [-5, "just now"], // clock skew in the future clamps safely
    [1, "1 min ago"],
    [59, "59 min ago"],
    [60, "1 hr ago"],
    [5 * 60, "5 hr ago"],
    [23 * 60, "23 hr ago"],
    [24 * 60, "1 day ago"],
    [2992, "2 days ago"],
    [6 * 24 * 60, "6 days ago"],
    [7 * 24 * 60, "1 week ago"],
    [21 * 24 * 60, "3 weeks ago"],
    [30 * 24 * 60, "1 month ago"],
    [90 * 24 * 60, "3 months ago"],
    [365 * 24 * 60, "1 yr ago"],
    [730 * 24 * 60, "2 yrs ago"],
  ])("%s minutes ago → %s", (mins, expected) => {
    expect(formatRelativeAge(ago(mins), NOW)).toBe(expected);
  });
});
