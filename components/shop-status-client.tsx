"use client";

import { useEffect, useState } from "react";
import { closedMessage, formatClock, shopState, type Schedule } from "@/lib/shop-status";
import { londonParts } from "@/lib/hours";

const STRIP = "flex h-12 items-center justify-center border-b-2 px-4 text-center text-sm leading-tight";

function useLiveClock(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const initial = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(id);
    };
  }, []);
  return now;
}

/** Client-clock open/closed banner. Keeps a fixed h-12 slot before mount so CLS stays 0.000. */
export function ShopStatusBannerClient({ schedule }: { schedule: Schedule }) {
  const now = useLiveClock();
  if (!now) {
    return <div aria-hidden="true" className={`${STRIP} border-transparent bg-surface`} />;
  }
  const state = shopState(schedule, now);
  if (state.open) {
    return (
      <div role="status" className={`${STRIP} border-transparent bg-surface font-bold text-green-400`}>
        <span className="line-clamp-2">
          <span aria-hidden="true">● </span>Open now
          {state.closesAt ? ` · taking orders until ${formatClock(londonParts(state.closesAt).minutes)}` : ""}
        </span>
      </div>
    );
  }
  return (
    <div role="status" className={`${STRIP} border-brand bg-surface`}>
      <p className="line-clamp-2">
        <span className="font-bold">{closedMessage(state, now)}</span>
        <span className="hidden text-muted sm:inline"> You can still look at the menu and fill your basket.</span>
      </p>
    </div>
  );
}

/** Client-clock hero status line. Caller reserves min-h-[2.25rem] so mounting shifts nothing. */
export function HeroStatusClient({ schedule }: { schedule: Schedule }) {
  const now = useLiveClock();
  if (!now) return null;
  const state = shopState(schedule, now);
  return state.open ? (
    <p className="flex items-center gap-2 text-sm font-bold text-emerald-700" data-testid="hero-status" data-open="true">
      <span aria-hidden="true">●</span>
      <span>Open now{state.closesAt ? `, taking orders until ${formatClock(londonParts(state.closesAt).minutes)}` : ""}</span>
    </p>
  ) : (
    <p className="text-sm font-bold text-[#9e1b16]" data-testid="hero-status" data-open="false">
      {closedMessage(state, now)}
    </p>
  );
}
