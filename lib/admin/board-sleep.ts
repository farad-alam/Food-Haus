import { isOpenAt, londonParts, type ClosureRow, type HoursRow } from "@/lib/hours";
import { nextOpening } from "@/lib/shop-status";

// Pure after-hours auto-sleep rules for the Admin Live Order Board.
// Keeps polling + sound alarm alive until closing time + 5 minutes grace
// (11:05 PM UK time for the 3pm–11pm schedule), then sleeps regardless of
// unfinished orders so Neon DB can auto-suspend overnight.

export const BOARD_SLEEP_GRACE_MINUTES = 5;

export type BoardSchedule = {
  hours: HoursRow[];
  closures: ClosureRow[];
};

const DEFAULT_HOURS: HoursRow[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensAt: "15:00",
  closesAt: "23:00",
}));

const effectiveHours = (schedule: BoardSchedule): HoursRow[] =>
  schedule.hours.length > 0 ? schedule.hours : DEFAULT_HOURS;

/**
 * True when the Live Order Board should stop automatic polling and silence the alarm.
 * Allows a 5-minute grace period after closing (e.g. 23:00–23:04 stays awake; 23:05 sleeps).
 */
export function isBoardSleeping(schedule: BoardSchedule, now: Date): boolean {
  const hours = effectiveHours(schedule);
  if (isOpenAt(hours, schedule.closures, now)) return false;
  const graceAgo = new Date(now.getTime() - BOARD_SLEEP_GRACE_MINUTES * 60_000);
  if (isOpenAt(hours, schedule.closures, graceAgo)) return false;
  return true;
}

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "long",
});

function addDaysIso(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Human-friendly label for when automatic polling wakes back up (UK time). */
export function formatNextWake(schedule: BoardSchedule, now: Date): string | null {
  const next = nextOpening(effectiveHours(schedule), schedule.closures, now);
  if (!next) return null;
  const today = londonParts(now).date;
  const targetDate = londonParts(next).date;
  const clock = timeFmt.format(next).toLowerCase();
  if (targetDate === today) return `today at ${clock}`;
  if (targetDate === addDaysIso(today, 1)) return `tomorrow at ${clock}`;
  return `${dayFmt.format(next)} at ${clock}`;
}
