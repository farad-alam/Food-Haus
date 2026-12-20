import { describe, expect, it } from "vitest";
import { isBoardSleeping, type BoardSchedule } from "@/lib/admin/board-sleep";

const DAILY_3_TO_11: BoardSchedule = {
  hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    opensAt: "15:00",
    closesAt: "23:00",
  })),
  closures: [],
};

describe("board-sleep", () => {
  it("sleeps before opening and sharp at 23:05 UK time in GMT (winter)", () => {
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T14:59:00Z"))).toBe(true);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T15:00:00Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T22:59:59Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T23:00:00Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T23:04:59Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-20T23:05:00Z"))).toBe(true);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-12-21T02:30:00Z"))).toBe(true);
  });

  it("handles UK BST (summer, UTC+1) wall-clock hours accurately", () => {
    // 15:00 BST = 14:00 UTC, 23:00 BST = 22:00 UTC, 23:05 BST = 22:05 UTC
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-07-15T13:59:00Z"))).toBe(true);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-07-15T14:00:00Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-07-15T22:04:59Z"))).toBe(false);
    expect(isBoardSleeping(DAILY_3_TO_11, new Date("2026-07-15T22:05:00Z"))).toBe(true);
  });

  it("sleeps all day on a closure date", () => {
    const withClosure: BoardSchedule = {
      ...DAILY_3_TO_11,
      closures: [{ day: "2026-12-25", reason: "Christmas Day" }],
    };
    expect(isBoardSleeping(withClosure, new Date("2026-12-25T18:00:00Z"))).toBe(true);
    expect(isBoardSleeping(withClosure, new Date("2026-12-26T18:00:00Z"))).toBe(false);
  });

  it("falls back to 15:00–23:00 daily when schedule hours are empty", () => {
    const empty: BoardSchedule = { hours: [], closures: [] };
    expect(isBoardSleeping(empty, new Date("2026-12-20T18:00:00Z"))).toBe(false);
    expect(isBoardSleeping(empty, new Date("2026-12-20T23:05:00Z"))).toBe(true);
  });
});
