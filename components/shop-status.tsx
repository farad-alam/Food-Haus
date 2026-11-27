import { getSchedule } from "@/lib/schedule-public";
import { HeroStatusClient, ShopStatusBannerClient } from "./shop-status-client";

// Open / closed status for the public pages (R6.8, R5.1). The schedule is loaded
// from the static/ISR server render (no `connection()`), and the current clock is
// evaluated in the browser so every public page stays statically/ISR cacheable at
// the Cloudflare edge while always showing the exact live open/closed state.

const STRIP = "flex h-12 items-center justify-center border-b-2 px-4 text-center text-sm leading-tight";

/** The empty strip: same height as the live strip so mounting moves nothing (CLS 0.000). */
export function ShopStatusSlot() {
  return <div aria-hidden="true" className={`${STRIP} border-transparent bg-surface`} />;
}

/** Under the header on every public page: "Open now…" while taking orders, otherwise why not and when it reopens. */
export async function ShopStatusBanner() {
  const schedule = await getSchedule();
  return <ShopStatusBannerClient schedule={schedule} />;
}

/**
 * The home page hero's status line (R5.1): "Open now" with when orders stop, or why we are closed and when we
 * reopen. Same schedule and same wording rules as the strip under the header, so the two can never disagree.
 */
export async function HeroStatus() {
  const schedule = await getSchedule();
  return <HeroStatusClient schedule={schedule} />;
}
