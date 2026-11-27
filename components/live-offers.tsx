import Link from "next/link";
import { connection } from "next/server";
import { describeConditions, describeDeal, describeShort } from "@/lib/offers";
import { getPublicOffers, liveOffers, toFacts } from "@/lib/offers-public";
import { slugify } from "@/lib/menu-model";

// Live offers for the public pages (R9.8). `connection()` makes these render at
// request time (they depend on the clock); put each inside <Suspense>.

async function current() {
  await connection();
  return liveOffers(await getPublicOffers(), new Date());
}

/**
 * Home page strip: the first live offer (and a link if there are more), in ONE row
 * of fixed height. The caller reserves that row, so this streaming in after the
 * first paint pushes nothing down (R10.8). A long offer is truncated, never wrapped.
 */
export async function OfferStrip() {
  const offers = await current();
  if (offers.length === 0) return null;
  return (
    <div className="flex h-9 items-center gap-3 overflow-hidden">
      <p className="min-w-0 truncate rounded-xl bg-brand px-4 py-2 text-sm font-bold text-black">{describeShort(toFacts(offers[0]))}</p>
      {offers.length > 1 && <Link href="/offers" className="shrink-0 text-sm underline">+{offers.length - 1} more</Link>}
    </div>
  );
}

/** Menu page: a badge under a category heading for each live buy-one-get-one on it. */
export async function CategoryOffers({ category }: { category: string }) {
  const offers = (await current()).filter((o) => o.type === "bogof" && o.categoryName === category);
  if (offers.length === 0) return null;
  return (
    <>
      {offers.map((o) => (
        <p key={o.id} className="mt-1 inline-block rounded-lg bg-brand px-3 py-1 text-sm font-bold text-black">{describeShort(toFacts(o))}</p>
      ))}
    </>
  );
}

/** The /offers page. */
export async function OfferCards() {
  const offers = await current();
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
            <Link href={o.categoryName ? `/menu#${slugify(o.categoryName)}` : "/menu"} className="btn btn-primary mt-3">Order now</Link>
          </article>
        );
      })}
    </>
  );
}

/**
 * The home page's orange offers band (R9.8): the first live offer in bold ink on the band, a link when there
 * are more, and a factual line when nothing is running. Constant height either way, so nothing shifts.
 */
export async function OfferBand() {
  const offers = await current();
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

/**
 * The home page's offer cards (R9.8), in the dark home design: up to three live offers as cards, a link when there
 * are more, and a plain line when nothing is running. On phones they scroll sideways so the height is constant;
 * the caller reserves it, so streaming in shifts nothing.
 */
export async function HomeOfferCards() {
  const offers = await current();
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
      {offers.length > 3 && <p className="mt-4"><Link href="/offers" className="font-bold text-[#9e1b16] underline underline-offset-4">+{offers.length - 3} more offers</Link></p>}
    </>
  );
}

/**
 * The round "buy 1 get 1 free" badge on the hero: only while a live buy-one-get-one offer is running, and it
 * names that offer's category. Static (a badge that spins forever is motion nobody asked for). It is positioned
 * absolutely, so it streaming in moves nothing.
 */
export async function OfferBadge() {
  const bogof = (await current()).find((o) => o.type === "bogof");
  if (!bogof) return null;
  const ring = `${(bogof.categoryName ?? "").toUpperCase()} OFFER • ${bogof.channel === "collection" ? "COLLECTION ONLY" : bogof.channel === "delivery" ? "DELIVERY ONLY" : "ORDER NOW"} • `;
  return (
    <Link href="/offers" aria-label={`Offer: ${describeShort(toFacts(bogof))}`} className="absolute bottom-4 right-4 z-10 block h-28 w-28 drop-shadow-[0_8px_18px_rgba(0,0,0,0.5)] md:bottom-8 md:h-36 md:w-36 lg:right-[clamp(1rem,4vw,6rem)]">
      <svg viewBox="0 0 200 200" aria-hidden="true" className="h-full w-full">
        <defs><path id="badge-ring" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" /></defs>
        <circle cx="100" cy="100" r="98" className="fill-ink" />
        <text className="fill-amber" fontSize="15.5" fontWeight="800" letterSpacing="1.4"><textPath href="#badge-ring" textLength="446" lengthAdjust="spacing">{ring}</textPath></text>
        <text x="100" y="96" textAnchor="middle" fontSize="28" className="fill-white font-display">BUY 1</text>
        <text x="100" y="126" textAnchor="middle" fontSize="28" className="fill-amber font-display">GET 1 FREE</text>
      </svg>
    </Link>
  );
}
