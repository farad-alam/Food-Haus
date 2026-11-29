"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { describeConditions, describeDeal, describeShort, offerStatus, type OfferFacts } from "@/lib/offers";
import type { PublicOffer } from "@/lib/offers-public";
import { slugify } from "@/lib/menu-model";

const toFacts = (o: PublicOffer): OfferFacts => ({
  type: o.type,
  value: o.value,
  categoryName: o.categoryName,
  channel: o.channel,
  code: o.code,
  minSpend: o.minSpend,
  startsAt: o.startsAt ? new Date(o.startsAt) : null,
  endsAt: o.endsAt ? new Date(o.endsAt) : null,
  usageLimit: o.usageLimit,
  usedCount: o.usedCount,
});

function filterLive(all: PublicOffer[], now: Date): PublicOffer[] {
  return all.filter((o) => offerStatus(toFacts(o), now) === "active");
}

// Share one lightweight live fetch across multiple offer components on the same page
// (e.g. OfferBadge + HomeOfferCards on /) so admin offer edits appear immediately even on ISR pages.
let liveFetchCache: { at: number; promise: Promise<PublicOffer[] | null> } | null = null;
function fetchFreshOffers(): Promise<PublicOffer[] | null> {
  const now = Date.now();
  if (liveFetchCache && now - liveFetchCache.at < 15_000) return liveFetchCache.promise;
  const promise = fetch("/api/public/offers", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { ok?: boolean; offers?: PublicOffer[] } | null) => (d?.ok && Array.isArray(d.offers) ? d.offers : null))
    .catch(() => null);
  liveFetchCache = { at: now, promise };
  return promise;
}

/**
 * Starts with the active offers computed during static/ISR render (so HTML is complete
 * for SEO crawlers and zero-JS first paint), then fetches fresh offers from /api/public/offers
 * and re-checks the browser clock so new/edited/expired admin offers show up immediately.
 */
function useLiveOffers(allOffers: PublicOffer[], initialActive: PublicOffer[]): PublicOffer[] {
  const [source, setSource] = useState<PublicOffer[]>(allOffers);
  const [active, setActive] = useState<PublicOffer[]>(initialActive);

  useEffect(() => {
    let cancelled = false;
    void fetchFreshOffers().then((fresh) => {
      if (cancelled || !fresh) return;
      setSource(fresh);
      setActive(filterLive(fresh, new Date()));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const refresh = () => setActive(filterLive(source, new Date()));
    const id = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(id);
  }, [source]);

  return active;
}

export function OfferStripClient({ allOffers, initialActive }: { allOffers: PublicOffer[]; initialActive: PublicOffer[] }) {
  const offers = useLiveOffers(allOffers, initialActive);
  if (offers.length === 0) return null;
  return (
    <div className="flex h-9 items-center gap-3 overflow-hidden">
      <p className="min-w-0 truncate rounded-xl bg-brand px-4 py-2 text-sm font-bold text-black">{describeShort(toFacts(offers[0]))}</p>
      {offers.length > 1 && <Link href="/offers" className="shrink-0 text-sm underline">+{offers.length - 1} more</Link>}
    </div>
  );
}

export function CategoryOffersClient({
  category,
  allOffers,
  initialActive,
}: {
  category: string;
  allOffers: PublicOffer[];
  initialActive: PublicOffer[];
}) {
  const offers = useLiveOffers(allOffers, initialActive).filter((o) => o.type === "bogof" && o.categoryName === category);
  if (offers.length === 0) return null;
  return (
    <>
      {offers.map((o) => (
        <p key={o.id} className="mt-1 inline-block rounded-lg bg-brand px-3 py-1 text-sm font-bold text-black">
          {describeShort(toFacts(o))}
        </p>
      ))}
    </>
  );
}

export function OfferCardsClient({ allOffers, initialActive }: { allOffers: PublicOffer[]; initialActive: PublicOffer[] }) {
  const offers = useLiveOffers(allOffers, initialActive);
  if (offers.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-muted">There are no offers on right now. Check back soon.</p>
        <Link href="/menu" className="btn btn-primary mt-3">See the menu</Link>
      </div>
    );
  }
  return (
    <>
      {offers.map((o) => {
        const facts = toFacts(o);
        const conditions = describeConditions(facts);
        return (
          <article key={o.id} className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-3xl text-brand">{o.name}</h2>
            <p className="mt-1 font-bold">{describeDeal(facts)}</p>
            {conditions.length > 0 && <p className="text-muted">{conditions.join(" · ")}</p>}
            {o.code && (
              <p className="mt-2">
                Use code <span className="rounded bg-ink px-2 py-1 font-mono font-bold text-brand">{o.code}</span> at checkout
              </p>
            )}
            <Link href={o.categoryName ? `/menu#${slugify(o.categoryName)}` : "/menu"} className="btn btn-primary mt-3">
              Order now
            </Link>
          </article>
        );
      })}
    </>
  );
}

export function OfferBandClient({ allOffers, initialActive }: { allOffers: PublicOffer[]; initialActive: PublicOffer[] }) {
  const offers = useLiveOffers(allOffers, initialActive);
  if (offers.length === 0) {
    return <p className="flex min-h-10 items-center text-lg font-bold">Order direct from the shop — delivery or collection, card or cash.</p>;
  }
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1">
      <p className="font-display text-2xl leading-none sm:text-3xl">{describeShort(toFacts(offers[0]))}</p>
      <Link href="/offers" className="shrink-0 font-bold underline underline-offset-4">
        {offers.length > 1 ? `+${offers.length - 1} more offer${offers.length > 2 ? "s" : ""}` : "See the details"}
      </Link>
    </div>
  );
}

export function HomeOfferCardsClient({ allOffers, initialActive }: { allOffers: PublicOffer[]; initialActive: PublicOffer[] }) {
  const offers = useLiveOffers(allOffers, initialActive);
  if (offers.length === 0) {
    return (
      <p className="rounded-2xl border border-ink/10 bg-white p-6 text-neutral-700 shadow-xs">
        No offers on right now. Order direct from the shop: delivery or collection, card or cash.
      </p>
    );
  }
  return (
    <>
      <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
        {offers.slice(0, 3).map((o) => {
          const facts = toFacts(o);
          const conditions = describeConditions(facts);
          return (
            <article key={o.id} className="flex w-[86%] shrink-0 snap-start flex-col gap-2.5 rounded-2xl border border-ink/10 bg-white p-5 text-ink shadow-sm transition hover:border-[#9e1b16]/35 sm:w-auto">
              <span className="self-start rounded-full bg-[#9e1b16] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-white">
                {o.categoryName ?? (o.code ? "Code" : "Offer")}
              </span>
              <h3 className="font-display text-3xl uppercase leading-none text-ink">{o.name}</h3>
              <p className="font-medium text-neutral-700">{describeDeal(facts)}</p>
              <p className="mt-auto border-t border-dashed border-ink/15 pt-2.5 text-sm text-neutral-600">
                {[...conditions, ...(o.code ? [`Use code ${o.code} at checkout`] : [])].join(" · ") || "Applied automatically at checkout."}
              </p>
            </article>
          );
        })}
      </div>
      {offers.length > 3 && (
        <p className="mt-4">
          <Link href="/offers" className="font-bold text-[#9e1b16] underline underline-offset-4">
            +{offers.length - 3} more offers
          </Link>
        </p>
      )}
    </>
  );
}

export function OfferBadgeClient({ allOffers, initialActive }: { allOffers: PublicOffer[]; initialActive: PublicOffer[] }) {
  const bogof = useLiveOffers(allOffers, initialActive).find((o) => o.type === "bogof");
  if (!bogof) return null;
  const ring = `${(bogof.categoryName ?? "").toUpperCase()} OFFER • ${bogof.channel === "collection" ? "COLLECTION ONLY" : bogof.channel === "delivery" ? "DELIVERY ONLY" : "ORDER NOW"} • `;
  return (
    <Link
      href="/offers"
      aria-label={`Offer: ${describeShort(toFacts(bogof))}`}
      className="absolute bottom-4 right-4 z-10 block h-28 w-28 drop-shadow-[0_8px_18px_rgba(0,0,0,0.5)] md:bottom-8 md:h-36 md:w-36 lg:right-[clamp(1rem,4vw,6rem)]"
    >
      <svg viewBox="0 0 200 200" aria-hidden="true" className="h-full w-full">
        <defs>
          <path id="badge-ring" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
        </defs>
        <circle cx="100" cy="100" r="98" className="fill-ink" />
        <text className="fill-amber" fontSize="15.5" fontWeight="800" letterSpacing="1.4">
          <textPath href="#badge-ring" textLength="446" lengthAdjust="spacing">
            {ring}
          </textPath>
        </text>
        <text x="100" y="96" textAnchor="middle" fontSize="28" className="fill-white font-display">
          BUY 1
        </text>
        <text x="100" y="126" textAnchor="middle" fontSize="28" className="fill-amber font-display">
          GET 1 FREE
        </text>
      </svg>
    </Link>
  );
}
