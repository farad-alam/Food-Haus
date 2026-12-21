"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CLICK_EVENTS, clickEvent, track } from "@/lib/analytics-events";
import { gaScriptSrc } from "@/lib/consent";
import { openCookieSettings, removeAnalyticsCookies, setConsent, useConsent, usePanelOpen } from "@/lib/consent-store";

// R11.9: banner with EQUAL Accept and Reject, and Google Analytics that loads only after Accept.
// With no analytics ID configured there is nothing to ask about, so nothing is shown.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

export function CookieBanner({ analyticsId }: { analyticsId: string | null }) {
  const consent = useConsent();
  const reopened = usePanelOpen();
  const region = useRef<HTMLElement>(null);
  const show = !!analyticsId && consent !== "unknown" && (consent === "unset" || reopened);

  // Reopened from the footer: move focus into the banner so keyboard users find it. (Never on first load.)
  useEffect(() => {
    if (reopened) region.current?.querySelector<HTMLElement>("button")?.focus();
  }, [reopened]);

  if (!show) return null;
  const btn = "btn btn-primary !min-h-[44px] flex-1 !px-4 !py-2 text-sm sm:flex-none"; // one shared style: Accept and Reject look identical
  return (
    <section ref={region} aria-label="Cookie choices" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface p-4 shadow-lg print:hidden" data-testid="cookie-banner">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          We would like to use analytics cookies to see how the site is used. Cookies needed to run the site (your basket, payment, staff sign-in) are always on. Your choice is saved for 6 months and you can change it at any time. <Link href="/cookies" className="underline">Cookie policy</Link>
        </p>
        <div className="flex gap-3">
          <button type="button" className={btn} onClick={() => setConsent(true)}>Accept analytics</button>
          <button type="button" className={btn} onClick={() => setConsent(false)}>Reject analytics</button>
        </div>
      </div>
    </section>
  );
}

/** Sets up the gtag queue. Called only once the visitor has accepted, so events that happen before Google's script arrives are not lost. */
function ensureGtag(id: string, pathname: string) {
  if (typeof window.gtag === "function") return;
  window[`ga-disable-${id}`] = false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js needs the real `arguments` object, not an array
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  // Never transmit secret 128-bit order tracking tokens (/order/<token>) to Google Analytics.
  if (pathname.startsWith("/order/")) {
    window.gtag("config", id, {
      page_path: "/order/redacted",
      page_location: `${window.location.origin}/order/redacted`,
    });
  } else {
    window.gtag("config", id);
  }
}

function loadGa(id: string, pathname: string) {
  if (document.querySelector("script[data-fh-ga]")) return;
  ensureGtag(id, pathname);
  const s = document.createElement("script");
  s.async = true;
  s.src = gaScriptSrc(id);
  s.dataset.fhGa = "1";
  document.head.appendChild(s);
}

/** Loads GA4 only while consent is granted, never on /checkout (PCI SAQ A hygiene), and only once idle (R10.7). */
export function Analytics({ id }: { id: string | null }) {
  const consent = useConsent();
  const pathname = usePathname() ?? "/";
  const isCheckout = pathname === "/checkout" || pathname.startsWith("/checkout/");

  useEffect(() => {
    if (!id || isCheckout) return;
    if (consent === "denied" || consent === "unset") {
      window[`ga-disable-${id}`] = true; // if it was already loaded this session, stop it sending
      if (consent === "denied") removeAnalyticsCookies();
      return;
    }
    if (consent !== "granted") return;
    ensureGtag(id, pathname); // from this moment events can be queued; the script itself loads when the page is idle
    let cancelled = false;
    const start = () => {
      const run = () => !cancelled && loadGa(id, pathname);
      if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 4000 });
      else setTimeout(run, 1500);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", start);
    };
  }, [consent, id, isCheckout, pathname]);
  // click_call / click_directions: any link marked data-event="click_call" | "click_directions" (R11.8).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-event]");
      const name = el?.getAttribute("data-event");
      if (name && (CLICK_EVENTS as readonly string[]).includes(name)) track(clickEvent(name as (typeof CLICK_EVENTS)[number]));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}

/** Footer link that reopens the choices. Only exists when there is something to choose. */
export function CookieSettingsButton({ analyticsId }: { analyticsId: string | null }) {
  if (!analyticsId) return null;
  return (
    <button type="button" onClick={openCookieSettings} className="min-h-[24px] text-left underline">
      Cookie settings
    </button>
  );
}

/** Shown on the cookie policy page: the current choice and the two buttons. */
export function CookiePreferences({ analyticsId }: { analyticsId: string | null }) {
  const consent = useConsent();
  if (!analyticsId) return <p data-testid="analytics-off">Analytics is not switched on for this site, so there is nothing to accept or reject. We only use the cookies and storage needed to run the site.</p>;
  const label = consent === "granted" ? "accepted" : consent === "denied" ? "rejected" : consent === "unknown" ? "…" : "not chosen yet";
  const btn = "btn btn-primary !min-h-[44px] !px-4 !py-2 text-sm";
  return (
    <div className="rounded-lg border border-line bg-surface p-4" data-testid="cookie-preferences">
      <p>Analytics cookies: <strong data-testid="consent-state">{label}</strong></p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className={btn} onClick={() => setConsent(true)}>Accept analytics</button>
        <button type="button" className={btn} onClick={() => setConsent(false)}>Reject analytics</button>
      </div>
    </div>
  );
}
