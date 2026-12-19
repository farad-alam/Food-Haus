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

/**
 * Starts with the active offers computed during static/ISR render (so HTML is complete
 * for SEO crawlers and zero-JS first paint), then re-evaluates offer start/end windows
 * against the browser clock without hitting the database on every page view.
 * Admin offer edits trigger on-demand revalidation of /, /menu and /offers.
 */
function useLiveOffers(allOffers: PublicOffer[], initialActive: PublicOffer[]): PublicOffer[] {
  const [active, setActive] = useState<PublicOffer[]>(initialActive);

  useEffect(() => {
    const refresh = () => setActive(filterLive(allOffers, new Date()));
    refresh();
    const id = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(id);
  }, [allOffers]);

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
        const targetHref = o.categoryName ? `/menu#${slugify(o.categoryName)}` : "/menu";
        return (
          <article key={o.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-ink">
              {/* eslint-disable-next-line @next/next/no-img-element -- 16:9 offer banner */}
              <img src={o.imageUrl} alt={o.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />
              <span className="absolute left-3 top-3 rounded-full bg-[#9e1b16] px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-white shadow">
                {o.categoryName ? `Hot Offer · ${o.categoryName}` : "Hot Offer"}
              </span>
            </div>
            <div className="p-5">
              <h2 className="font-display text-3xl text-brand">{o.name}</h2>
              <p className="mt-1 font-bold">{describeDeal(facts)}</p>
              {conditions.length > 0 && <p className="text-muted">{conditions.join(" · ")}</p>}
              {o.code && (
                <p className="mt-2">
                  Use code <span className="rounded bg-ink px-2 py-1 font-mono font-bold text-brand">{o.code}</span> at checkout
                </p>
              )}
              <Link href={targetHref} className="btn btn-primary mt-4 !rounded-full">
                Order now →
              </Link>
            </div>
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

  // Single active offer: render a bold full-width split featured banner
  if (offers.length === 1) {
    const o = offers[0];
    const facts = toFacts(o);
    const conditions = describeConditions(facts);
    const targetHref = o.categoryName ? `/menu#${slugify(o.categoryName)}` : "/menu";
    return (
      <article className="group grid overflow-hidden rounded-3xl border border-ink/10 bg-ink text-white shadow-xl md:grid-cols-12">
        <Link href={targetHref} className="relative block aspect-[16/9] overflow-hidden bg-black md:col-span-7 md:aspect-auto md:min-h-[300px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- 16:9 featured offer banner */}
          <img
            src={o.imageUrl}
            alt={o.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-500 motion-safe:group-hover:scale-105"
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-ink/80" />
          <span className="absolute left-4 top-4 rounded-full bg-[#9e1b16] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-white shadow-md">
            {o.categoryName ? `Hot Offer · ${o.categoryName}` : "Hot Offer"}
          </span>
        </Link>
        <div className="flex flex-col justify-center gap-3 p-5 sm:p-7 md:col-span-5 lg:p-9">
          <h3 className="font-display text-3xl uppercase leading-none text-white sm:text-4xl lg:text-5xl">{o.name}</h3>
          <p className="text-base font-bold text-brand sm:text-lg">{describeDeal(facts)}</p>
          <p className="text-sm text-neutral-300">
            {conditions.join(" · ") || "Applied automatically at checkout."}
          </p>
          <div className="pt-2">
            <Link
              href={targetHref}
              className="btn btn-primary !min-h-[46px] !rounded-full !px-6 text-sm shadow-[0_8px_24px_rgba(244,123,32,0.32)]"
            >
              Order now →
            </Link>
          </div>
        </div>
      </article>
    );
  }

  // 2 or more active offers: image-first 16:9 promo cards
  const gridCols = offers.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";
  return (
    <>
      <div className={`-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid ${gridCols} sm:overflow-visible sm:px-0`}>
        {offers.slice(0, 3).map((o) => {
          const facts = toFacts(o);
          const conditions = describeConditions(facts);
          const targetHref = o.categoryName ? `/menu#${slugify(o.categoryName)}` : "/menu";
          return (
            <article
              key={o.id}
              className="group flex w-[86%] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-ink/10 bg-white text-ink shadow-md transition hover:border-[#9e1b16]/40 hover:shadow-xl sm:w-auto"
            >
              <Link href={targetHref} className="relative block aspect-[16/9] w-full overflow-hidden bg-ink">
                {/* eslint-disable-next-line @next/next/no-img-element -- 16:9 offer card image */}
                <img
                  src={o.imageUrl}
                  alt={o.name}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 motion-safe:group-hover:scale-105"
                />
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent" />
                <span className="absolute left-3 top-3 rounded-full bg-[#9e1b16] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-white shadow">
                  {o.categoryName ?? "Hot Offer"}
                </span>
              </Link>
              <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
                <h3 className="font-display text-2xl uppercase leading-none text-ink sm:text-3xl">{o.name}</h3>
                <p className="text-sm font-bold text-[#9e1b16] sm:text-base">{describeDeal(facts)}</p>
                <p className="mt-auto border-t border-dashed border-ink/15 pt-2.5 text-xs text-neutral-600 sm:text-sm">
                  {conditions.join(" · ") || "Applied automatically at checkout."}
                </p>
                <Link
                  href={targetHref}
                  className="mt-1 inline-flex items-center gap-1 text-sm font-extrabold text-ink no-underline transition hover:text-[#9e1b16]"
                >
                  <span>Order now</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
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
