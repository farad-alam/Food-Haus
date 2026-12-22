"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatPenceExact } from "@/lib/money";
import { formatRelativeAge } from "@/lib/order-status";
import { formatNextWake, isBoardSleeping, type BoardSchedule } from "@/lib/admin/board-sleep";
import type { BoardOrder } from "@/lib/admin/orders";
import type { Dashboard } from "@/lib/admin/dashboard";
import { LoadingSpinner } from "@/components/loading-ui";
import { emitAdminEvent, PageHeader } from "./ui";

// Live order board (R9.3-R9.6, R13.10).
// - Visible tab: polls every 10 s.
// - Background tab with Sound ON: keeps polling every 30 s so the alarm rings immediately.
// - Background tab with Sound OFF: pauses polling completely so Neon can sleep.
// - After-hours auto-sleep: stops ALL polling and turns off sound 5 min after closing
//   (11:05 PM UK time for 3pm–11pm), even if unfinished orders remain, so DB sleeps overnight.

type Feed = {
  active: BoardOrder[];
  recent: BoardOrder[];
  defaultPrepMinutes: number;
  paused: boolean;
  pausedMessage: string | null;
  canPause: boolean;
};

type StageFilter = "all" | "received" | "preparing" | "ready" | "out_for_delivery" | "rejected";

const POLL_MS = 10_000;
const BG_POLL_MS = 30_000;
const STATS_POLL_MS = 120_000;
const LOST_AFTER_MS = 45_000;
const EMPTY_SCHEDULE: BoardSchedule = { hours: [], closures: [] };
const PREP_PRESETS = [10, 15, 20, 25, 30, 40, 50, 60];
const REJECT_PRESETS = ["We are too busy right now", "We have run out of an item", "We are closing soon"];
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
const mapsUrl = (o: BoardOrder) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address ?? ""} ${o.postcode ?? ""}`)}`;

function beep(ctx: AudioContext) {
  for (let i = 0; i < 3; i++) {
    const t = ctx.currentTime + i * 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }
}

export function OrderBoard({
  canReports = false,
  canHistory = false,
  schedule = EMPTY_SCHEDULE,
}: {
  canReports?: boolean;
  canHistory?: boolean;
  schedule?: BoardSchedule;
}) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [todayStats, setTodayStats] = useState<{ orders: number; revenue: number } | null>(null);
  const [stage, setStage] = useState<StageFilter>("all");
  const [lastOk, setLastOk] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [tabHidden, setTabHidden] = useState(() => typeof document !== "undefined" && document.visibilityState !== "visible");
  const [signedOut, setSignedOut] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [mountedAt] = useState(() => Date.now());
  const audio = useRef<AudioContext | null>(null);
  const wake = useRef<WakeLockSentinel | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const soundOnRef = useRef(soundOn);
  const scheduleRef = useRef(schedule);
  const didInitialLoadRef = useRef(false);

  const asleep = isBoardSleeping(schedule, new Date(now));
  const asleepRef = useRef(asleep);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    scheduleRef.current = schedule;
  }, [schedule]);

  useEffect(() => {
    asleepRef.current = asleep;
  }, [asleep]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) return setSignedOut(true);
      if (!res.ok) return;
      const data = await res.json();
      setFeed({
        active: data.active,
        recent: data.recent,
        defaultPrepMinutes: data.defaultPrepMinutes,
        paused: data.paused,
        pausedMessage: data.pausedMessage,
        canPause: data.canPause,
      });
      setLastOk(Date.now());
      setSignedOut(false);
    } catch {
      /* offline: the connection bar appears after 15 s without a success */
    }
  }, []);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  // One-shot initial load so opening /admin after hours still displays existing orders once
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void refreshRef.current();
  }, []);

  // Wall-clock tick: 1 s when visible, 30 s check when hidden (pure browser clock, 0 DB calls).
  // Automatically disables sound when crossing into after-hours sleep (11:05 PM UK time).
  useEffect(() => {
    const tick = () => {
      const ts = Date.now();
      setNow(ts);
      if (soundOnRef.current && isBoardSleeping(scheduleRef.current, new Date(ts))) {
        soundOnRef.current = false;
        setSoundOn(false);
      }
    };
    const fast = setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, 1000);
    const slow = setInterval(() => {
      if (document.visibilityState !== "visible") tick();
    }, BG_POLL_MS);
    return () => {
      clearInterval(fast);
      clearInterval(slow);
    };
  }, []);

  // Adaptive order polling:
  // - Sleeping (after 11:05 PM UK / before opening): NEVER auto-poll (even with unfinished orders).
  // - Awake + visible tab: poll every 10 s.
  // - Awake + hidden tab + Sound ON: keep polling every 30 s so the alarm rings in background tabs.
  // - Awake + hidden tab + Sound OFF: pause polling completely.
  useEffect(() => {
    if (asleep) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const shouldPoll = () => {
      if (stop || asleepRef.current) return false;
      return document.visibilityState === "visible" || soundOnRef.current;
    };

    const delayMs = () => (document.visibilityState === "visible" ? POLL_MS : BG_POLL_MS);

    const scheduleNext = () => {
      clearTimeout(timer);
      if (!shouldPoll()) return;
      timer = setTimeout(loop, delayMs());
    };

    const loop = async () => {
      if (!shouldPoll()) return;
      await refreshRef.current();
      scheduleNext();
    };

    const onVisibility = () => {
      const hidden = document.visibilityState !== "visible";
      setTabHidden(hidden);
      clearTimeout(timer);
      if (stop || asleepRef.current) return;
      if (!hidden) {
        setLastOk(Date.now());
        setNow(Date.now());
        void loop();
      } else if (soundOnRef.current) {
        timer = setTimeout(loop, BG_POLL_MS);
      }
    };

    if (shouldPoll()) {
      timer = setTimeout(loop, delayMs());
    }
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [asleep, soundOn]);

  // Owner/manager quick-glance daily totals (refreshes every 2 min while visible & awake).
  useEffect(() => {
    if (!canReports || asleep) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const loadStats = async () => {
      if (stop || asleepRef.current || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/admin/dashboard", { cache: "no-store" });
        if (!stop && res.ok) {
          const d = (await res.json()) as Dashboard;
          if (d?.today?.totals) setTodayStats({ orders: d.today.totals.orders, revenue: d.today.totals.revenue });
        }
      } catch {
        /* ignore */
      }
      if (!stop && !asleepRef.current && document.visibilityState === "visible") timer = setTimeout(loadStats, STATS_POLL_MS);
    };

    const onVisibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible" && !stop && !asleepRef.current) void loadStats();
    };

    if (document.visibilityState === "visible") void loadStats();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [canReports, asleep]);

  const newOrders = feed?.active.filter((o) => o.status === "received") ?? [];
  const newCount = newOrders.length;

  useEffect(() => {
    if (!feed) return;
    emitAdminEvent("fh:orders-badge", { newCount, paused: feed.paused });
  }, [feed, newCount]);

  useEffect(() => {
    if (!soundOn || newCount === 0 || !audio.current) return;
    const ctx = audio.current;
    beep(ctx);
    const id = setInterval(() => beep(ctx), 4000);
    return () => clearInterval(id);
  }, [soundOn, newCount]);

  useEffect(() => {
    document.title = newCount > 0 ? `(${newCount}) NEW ORDER | Food Haus admin` : "Live orders | Food Haus admin";
  }, [newCount]);

  useEffect(() => {
    if (!soundOn) return;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible" && !wake.current) {
          wake.current = (await navigator.wakeLock?.request("screen")) ?? null;
          wake.current?.addEventListener("release", () => (wake.current = null));
        }
      } catch {
        /* not supported or refused: the board still works */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void wake.current?.release();
      wake.current = null;
    };
  }, [soundOn]);

  function startTaking() {
    if (asleep) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio.current ??= new Ctx();
    void audio.current.resume();
    beep(audio.current);
    setSoundOn(true);
  }

  function stopTaking() {
    setSoundOn(false);
    void wake.current?.release();
    wake.current = null;
  }

  async function act(o: BoardOrder, body: { action: string; prepMinutes?: number; reason?: string }) {
    if (busyId !== null) return;
    setBusyId(o.id);
    setMessage("");
    try {
      const res = await fetch(`/api/admin/orders/${o.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      if (res.status === 401) setSignedOut(true);
      else if (!out.ok) setMessage(out.message ?? "That did not work. Please try again.");
      else if (out.refundNeeded) setMessage(`Order #${o.number} was paid online. Refund it in the Stripe Dashboard.`);
    } catch {
      setMessage("No connection. That change was not saved.");
    }
    setBusyId(null);
    await refresh();
  }

  const lost = !asleep && (!tabHidden || soundOn) && (lastOk ?? mountedAt) < now - LOST_AFTER_MS;
  const nextWakeLabel = asleep ? formatNextWake(schedule, new Date(now)) : null;
  const rejectedOrders = feed?.recent.filter((o) => o.status === "rejected") ?? [];
  const finishedOrders = feed?.recent.filter((o) => o.status !== "rejected") ?? [];
  const groups: { key: Exclude<StageFilter, "all" | "rejected">; title: string; badgeCls: string; orders: BoardOrder[] }[] = [
    { key: "received", title: "New", badgeCls: "bg-brand text-black", orders: feed?.active.filter((o) => o.status === "received") ?? [] },
    { key: "preparing", title: "Preparing", badgeCls: "bg-amber-400/20 text-amber-300", orders: feed?.active.filter((o) => o.status === "preparing") ?? [] },
    { key: "ready", title: "Ready", badgeCls: "bg-emerald-500/20 text-emerald-300", orders: feed?.active.filter((o) => o.status === "ready") ?? [] },
    { key: "out_for_delivery", title: "Out for delivery", badgeCls: "bg-sky-500/20 text-sky-300", orders: feed?.active.filter((o) => o.status === "out_for_delivery") ?? [] },
  ];

  const visibleGroups = stage === "rejected" ? [] : stage === "all" ? groups : groups.filter((g) => g.key === stage);
  const totalActive = feed?.active.length ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      {(lost || signedOut) && (
        <div role="alert" className="sticky top-0 z-20 rounded-xl bg-red-600 px-4 py-3 text-center text-base font-bold text-white shadow-lg">
          {signedOut ? (
            <>You have been signed out, so orders may be missed. <Link href="/admin/login" className="underline">Sign in again</Link></>
          ) : (
            "No connection — orders may be missed. Checking again…"
          )}
        </div>
      )}

      <PageHeader
        title="Live Order Board"
        subtitle={
          asleep
            ? "Auto-sleep active outside opening hours. Tap Refresh now to check manually."
            : soundOn
              ? "Checking every 10s here and every 30s in background tabs · auto-sleeps 5 min after closing."
              : "Checking every 10s while this tab is open · auto-sleeps 5 min after closing."
        }
        action={
          asleep ? (
            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-bold text-sky-200" role="status">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" aria-hidden="true" />
              Auto-sleeping
            </span>
          ) : soundOn ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-sm font-bold text-emerald-300" role="status">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Sound on · screen awake
              </span>
              <button type="button" className="btn btn-ghost !min-h-[44px] !rounded-xl !px-3 text-xs font-bold" onClick={stopTaking}>
                Stop sound
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-primary !min-h-[48px] !rounded-xl text-base shadow-sm" onClick={startTaking}>
              Start taking orders (Sound)
            </button>
          )
        }
      />

      {asleep && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
          <div>
            <p className="font-bold text-sky-200">Auto-sleep active (outside opening hours)</p>
            <p className="text-xs text-sky-200/80">
              Live polling and sound alarm pause automatically 5 minutes after closing to save database usage{nextWakeLabel ? ` — auto-resumes ${nextWakeLabel}` : ""}.
            </p>
          </div>
          <button type="button" className="btn btn-ghost !min-h-[40px] shrink-0 !rounded-xl !px-3.5 text-xs font-bold" onClick={() => void refresh()}>
            Refresh now
          </button>
        </div>
      )}

      {/* Quick-glance summary strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-3.5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Active now</p>
          <p className="mt-1 font-display text-3xl leading-none text-text">{totalActive}</p>
        </div>
        <div className={`rounded-2xl border p-3.5 ${newCount > 0 ? "border-brand bg-brand/10" : "border-line bg-surface"}`}>
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Waiting to accept</p>
          <p className={`mt-1 font-display text-3xl leading-none ${newCount > 0 ? "text-brand" : "text-text"}`}>{newCount}</p>
        </div>
        {canReports && (
          <>
            <Link href="/admin/reports" className="rounded-2xl border border-line bg-surface p-3.5 no-underline transition hover:border-brand/60">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Today&apos;s orders</p>
              <p className="mt-1 font-display text-3xl leading-none text-text">{todayStats ? todayStats.orders : "—"}</p>
            </Link>
            <Link href="/admin/reports" className="rounded-2xl border border-line bg-surface p-3.5 no-underline transition hover:border-brand/60">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Today&apos;s sales</p>
              <p className="mt-1 font-display text-3xl leading-none text-brand">{todayStats ? formatPenceExact(todayStats.revenue) : "—"}</p>
            </Link>
          </>
        )}
      </div>

      {feed !== null && feed.canPause && <PauseControl paused={feed.paused} message={feed.pausedMessage} onChanged={refresh} />}
      {feed !== null && !feed.canPause && feed.paused && (
        <p role="status" className="rounded-2xl border-2 border-yellow-400 bg-yellow-400/10 p-3.5 font-bold text-yellow-300">
          Orders are paused. Customers cannot order. Ask the manager to resume.
        </p>
      )}
      {!soundOn && newCount > 0 && (
        <p role="alert" className="rounded-2xl border border-brand bg-brand/15 p-3.5 font-bold text-text">
          Sound is off. Tap “Start taking orders” above to hear an alarm for new orders.
        </p>
      )}
      {message && <p role="alert" className="rounded-2xl border border-brand bg-surface p-3.5 font-bold">{message}</p>}

      {/* Stage filter pills */}
      {feed !== null && (totalActive > 0 || rejectedOrders.length > 0) && (
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filter orders by stage">
          <button
            type="button"
            role="tab"
            aria-selected={stage === "all"}
            onClick={() => setStage("all")}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold transition ${
              stage === "all" ? "border-brand bg-brand text-black" : "border-line bg-surface text-text hover:border-brand/60"
            }`}
          >
            All Active <span className={`rounded-full px-2 py-0.5 text-xs ${stage === "all" ? "bg-black/20" : "bg-surface-2"}`}>{totalActive}</span>
          </button>
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              role="tab"
              aria-selected={stage === g.key}
              onClick={() => setStage(g.key)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold transition ${
                stage === g.key ? "border-brand bg-brand text-black" : "border-line bg-surface text-text hover:border-brand/60"
              }`}
            >
              {g.title}{" "}
              <span className={`rounded-full px-2 py-0.5 text-xs ${stage === g.key ? "bg-black/20" : g.orders.length > 0 ? g.badgeCls : "bg-surface-2 text-muted"}`}>
                {g.orders.length}
              </span>
            </button>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={stage === "rejected"}
            onClick={() => setStage("rejected")}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold transition ${
              stage === "rejected"
                ? "border-red-500 bg-red-500 text-white"
                : "border-line bg-surface text-text hover:border-red-500/60"
            }`}
          >
            Rejected{" "}
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                stage === "rejected"
                  ? "bg-black/20 text-white"
                  : rejectedOrders.length > 0
                    ? "bg-red-500/20 text-red-300"
                    : "bg-surface-2 text-muted"
              }`}
            >
              {rejectedOrders.length}
            </span>
          </button>
        </div>
      )}

      {feed === null && <LoadingSpinner label="Loading live orders…" />}
      {feed !== null && stage !== "rejected" && totalActive === 0 && (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
          <p className="font-display text-2xl text-text">All caught up</p>
          <p className="mt-1 text-sm text-muted">No active orders right now. New orders will pop in automatically.</p>
        </div>
      )}

      {feed !== null && stage === "rejected" && (
        <section aria-labelledby="h-rejected" className="space-y-2.5">
          <h2 id="h-rejected" className="flex items-center gap-2 font-display text-xl sm:text-2xl">
            <span>Rejected</span>
            <span className="rounded-full bg-red-500/20 px-2.5 py-0.5 font-sans text-xs font-extrabold text-red-300">
              {rejectedOrders.length}
            </span>
            <span className="font-sans text-xs font-normal text-muted">(last 3 hours)</span>
          </h2>
          {rejectedOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
              <p className="text-sm text-muted">No rejected orders in the last 3 hours.</p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {rejectedOrders.map((o) => (
                <li key={o.id}>
                  <OrderCard
                    o={o}
                    now={now}
                    busy={busyId === o.id}
                    disabled={busyId !== null}
                    defaultPrep={feed!.defaultPrepMinutes}
                    canHistory={canHistory}
                    onAct={act}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {visibleGroups.map((g) =>
        g.orders.length === 0 ? null : (
          <section key={g.key} aria-labelledby={`h-${g.key}`} className="space-y-2.5">
            <h2 id={`h-${g.key}`} className="flex items-center gap-2 font-display text-xl sm:text-2xl">
              <span>{g.title}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-sans text-xs font-extrabold ${g.badgeCls}`}>{g.orders.length}</span>
            </h2>
            <ul className="space-y-2.5">
              {g.orders.map((o) => (
                <li key={o.id}>
                  <OrderCard
                    o={o}
                    now={now}
                    busy={busyId === o.id}
                    disabled={busyId !== null}
                    defaultPrep={feed!.defaultPrepMinutes}
                    canHistory={canHistory}
                    onAct={act}
                  />
                </li>
              ))}
            </ul>
          </section>
        ),
      )}

      {feed !== null && finishedOrders.length > 0 && (
        <details className="rounded-2xl border border-line bg-surface p-4">
          <summary className="cursor-pointer font-bold">Finished in the last 3 hours ({finishedOrders.length})</summary>
          <ul className="mt-3 divide-y divide-line text-sm">
            {finishedOrders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  {canHistory ? (
                    <Link href={`/admin/history/${o.number}`} className="font-bold text-brand underline">#{o.number}</Link>
                  ) : (
                    <strong>#{o.number}</strong>
                  )}{" "}
                  · {o.customerName} · {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                </span>
                <span className="capitalize text-muted">
                  {o.status.replace(/_/g, " ")}
                  {o.rejectionReason ? `: ${o.rejectionReason}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function PauseControl({ paused, message, onChanged }: { paused: boolean; message: string | null; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function put(body: { paused: boolean; message?: string }) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/settings/pause", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!out.ok) setError(out.message ?? "That did not work. Please try again.");
      else {
        setAsking(false);
        setText("");
        onChanged();
      }
    } catch {
      setError("No connection. That change was not saved.");
    }
    setBusy(false);
  }

  return (
    <div>
      {paused ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-yellow-400 bg-yellow-400/10 p-4">
          <p className="font-bold text-yellow-300">
            ORDERS ARE PAUSED{message ? `: “${message}”` : ""}. Customers cannot place new orders.
          </p>
          <button type="button" className="btn btn-primary !min-h-[48px] !rounded-xl" disabled={busy} onClick={() => put({ paused: false })}>
            Resume orders
          </button>
        </div>
      ) : asking ? (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <label htmlFor="pause-msg" className="block font-bold">Pause message for customers (optional)</label>
          <input
            id="pause-msg"
            className="min-h-[48px] w-full rounded-xl border border-line bg-surface-2 px-3.5 text-base text-text"
            value={text}
            maxLength={200}
            placeholder="We are very busy, back at 8pm"
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary !min-h-[48px] !rounded-xl" disabled={busy} onClick={() => put({ paused: true, message: text })}>
              Confirm pause
            </button>
            <button type="button" className="btn btn-ghost !min-h-[48px] !rounded-xl" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-3">
          <p className="text-sm text-muted">Kitchen slammed? Temporarily pause incoming online orders anytime.</p>
          <button type="button" className="btn btn-ghost !min-h-[42px] !rounded-xl !px-3.5 text-sm" onClick={() => setAsking(true)}>
            Pause orders…
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}

function OrderCard({
  o,
  now,
  busy,
  disabled,
  defaultPrep,
  canHistory,
  onAct,
}: {
  o: BoardOrder;
  now: number;
  busy: boolean;
  disabled: boolean;
  defaultPrep: number;
  canHistory: boolean;
  onAct: (o: BoardOrder, body: { action: string; prepMinutes?: number; reason?: string }) => void;
}) {
  const [prep, setPrep] = useState(defaultPrep);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const age = Math.max(0, Math.floor((now - new Date(o.createdAt).getTime()) / 60_000));
  const isNew = o.status === "received";

  return (
    <article
      aria-label={`Order ${o.number}`}
      className={`rounded-2xl border border-line bg-surface p-3 shadow-sm sm:px-4 sm:py-3 ${isNew ? "flash-card" : ""}`}
    >
      <div className="grid items-start gap-3 lg:grid-cols-[165px_minmax(0,1.35fr)_minmax(0,1.05fr)_215px] lg:gap-4">
        {/* Col 1: Order #, timestamp, type & payment badges */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 lg:block lg:border-b-0 lg:pb-0">
          <div className="flex items-center gap-2">
            <p className="font-display text-2xl leading-none text-text">#{o.number}</p>
            {canHistory && (
              <Link
                href={`/admin/history/${o.number}`}
                className="inline-flex min-h-[28px] items-center rounded-md border border-line bg-surface-2 px-2 text-[11px] font-bold text-text no-underline hover:border-brand"
                title="View or print receipt"
              >
                Print
              </Link>
            )}
          </div>
          <p className="text-xs text-muted lg:mt-1">
            {clock.format(new Date(o.createdAt))} ·{" "}
            <strong className={age >= 15 && isNew ? "text-red-400" : "text-text"}>{formatRelativeAge(o.createdAt, now)}</strong>
          </p>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold lg:mt-2">
            <span className="rounded-md bg-surface-2 px-2 py-0.5 uppercase tracking-wider text-text">{o.type}</span>
            {o.paymentMethod === "cash" ? (
              <span className="rounded-md bg-yellow-400 px-2 py-0.5 text-black">CASH {formatPenceExact(o.total)}</span>
            ) : o.paymentStatus === "refunded" ? (
              <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-sky-300">REFUNDED {formatPenceExact(o.total)}</span>
            ) : (
              <span className="rounded-md bg-emerald-500 px-2 py-0.5 text-black">PAID {formatPenceExact(o.total)}</span>
            )}
          </div>
        </div>

        {/* Col 2: Items & Kitchen Note */}
        <div className="min-w-0">
          <ul className="space-y-1 text-sm">
            {o.items.map((i, n) => (
              <li key={n} className="leading-snug">
                <strong className="text-brand">{i.quantity}×</strong> {i.name}
                {i.options.length > 0 && <span className="text-xs text-muted"> ({i.options.map((x) => x.name).join(", ")})</span>}
              </li>
            ))}
          </ul>
          {o.note && (
            <p className="mt-1.5 rounded-lg bg-yellow-400 px-2.5 py-1 text-xs font-bold text-black">
              NOTE: {o.note}
            </p>
          )}
        </div>

        {/* Col 3: Customer contact & delivery address */}
        <div className="min-w-0 rounded-xl bg-surface-2/50 px-3 py-2 text-xs leading-relaxed lg:bg-transparent lg:p-0">
          <p className="font-bold text-text">{o.customerName}</p>
          <p>
            <a href={`tel:${o.phone}`} className="font-semibold text-brand underline">
              {o.phone}
            </a>
          </p>
          {o.type === "delivery" && (
            <p className="text-muted">
              {o.address}, {o.postcode}{" "}
              <a href={mapsUrl(o)} target="_blank" rel="noopener noreferrer" className="font-bold text-text underline">
                Map ↗
              </a>
            </p>
          )}
        </div>

        {/* Col 4: Compact action controls */}
        <div className="flex flex-col gap-1.5">
          {isNew && !rejecting && (
            <>
              <div className="flex items-center gap-1.5">
                <label className="sr-only" htmlFor={`prep-${o.id}`}>Ready in</label>
                <select
                  id={`prep-${o.id}`}
                  value={prep}
                  onChange={(e) => setPrep(Number(e.target.value))}
                  aria-label="Preparation time in minutes"
                  className="min-h-[42px] w-24 shrink-0 rounded-xl border border-line bg-surface-2 px-2 text-sm font-bold text-text"
                >
                  {[...new Set([defaultPrep, ...PREP_PRESETS])].sort((a, b) => a - b).map((m) => (
                    <option key={m} value={m}>{m} min</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-primary !min-h-[42px] flex-1 !rounded-xl !px-3 !py-1.5 text-sm"
                  disabled={disabled}
                  onClick={() => onAct(o, { action: "accept", prepMinutes: prep })}
                >
                  {busy ? "Saving…" : "Accept"}
                </button>
              </div>
              <button
                type="button"
                className="btn btn-ghost !min-h-[38px] w-full !rounded-xl !py-1 text-xs"
                disabled={disabled}
                onClick={() => setRejecting(true)}
              >
                Reject…
              </button>
            </>
          )}

          {o.status === "preparing" && !rejecting && (
            <>
              <button
                type="button"
                className="btn btn-primary !min-h-[42px] w-full !rounded-xl !px-3 !py-1.5 text-sm"
                disabled={disabled}
                onClick={() => onAct(o, { action: "ready" })}
              >
                {busy ? "Saving…" : "Mark ready"}
              </button>
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                <span>{o.prepMinutes ? `Promised ~${o.prepMinutes}m` : ""}</span>
                <button
                  type="button"
                  className="font-bold text-muted underline hover:text-red-400"
                  disabled={disabled}
                  onClick={() => setRejecting(true)}
                >
                  Cancel order…
                </button>
              </div>
            </>
          )}

          {o.status === "ready" && (
            <button
              type="button"
              className="btn btn-primary !min-h-[42px] w-full !rounded-xl !px-3 !py-1.5 text-sm"
              disabled={disabled}
              onClick={() => onAct(o, { action: o.type === "delivery" ? "out_for_delivery" : "completed" })}
            >
              {busy ? "Saving…" : o.type === "delivery" ? "Out for delivery" : "Mark collected"}
            </button>
          )}

          {o.status === "out_for_delivery" && (
            <button
              type="button"
              className="btn btn-primary !min-h-[42px] w-full !rounded-xl !px-3 !py-1.5 text-sm"
              disabled={disabled}
              onClick={() => onAct(o, { action: "completed" })}
            >
              {busy ? "Saving…" : "Mark delivered"}
            </button>
          )}

          {o.status === "rejected" && (
            <div className="space-y-1.5 text-xs">
              <span className="inline-flex rounded-md border border-red-500/40 bg-red-500/20 px-2.5 py-1 font-extrabold uppercase tracking-wider text-red-300">
                Rejected
              </span>
              {o.rejectionReason && <p className="text-muted">{o.rejectionReason}</p>}
              {o.paymentMethod === "card" && o.paymentStatus === "paid" && (
                <p className="rounded-lg border border-amber/40 bg-amber/10 px-2.5 py-1.5 font-bold text-amber">
                  Refund needed in Stripe
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reject/Cancel panel expands cleanly across full row width */}
      {rejecting && (
        <div className="mt-3 space-y-2 rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-xs font-bold">Tell the customer why (shown on their status page):</p>
          <div className="flex flex-wrap gap-1.5">
            {REJECT_PRESETS.map((r) => (
              <button
                key={r}
                type="button"
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${reason === r ? "border-brand bg-brand text-black" : "border-line bg-surface text-text"}`}
                onClick={() => setReason(r)}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Reason"
              className="min-h-[42px] min-w-[200px] flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-text"
              value={reason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Or type a custom reason"
            />
            <button type="button" className="btn btn-ghost !min-h-[42px] !rounded-xl !px-3.5 text-xs" onClick={() => setRejecting(false)}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary !min-h-[42px] !rounded-xl !px-4 text-xs"
              disabled={disabled || !reason.trim()}
              onClick={() => onAct(o, { action: "reject", reason })}
            >
              Confirm reject
            </button>
          </div>
          {o.paymentMethod === "card" && o.paymentStatus === "paid" && (
            <p className="text-xs text-yellow-300">Paid online — remember to refund in the Stripe Dashboard.</p>
          )}
        </div>
      )}
    </article>
  );
}
