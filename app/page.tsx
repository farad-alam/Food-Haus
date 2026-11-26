import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { RestaurantJsonLd } from "@/components/json-ld";
import { AddToBasket } from "@/components/basket";
import { getMenu } from "@/lib/menu";
import { formatPence } from "@/lib/money";
import { fullAddress, mapsLink, shop } from "@/lib/shop";

export const metadata: Metadata = {
  title: { absolute: "Food Haus — Halal Burger Takeaway & Delivery in Luton" },
  alternates: { canonical: "/" },
};

export default async function Home() {
  const menu = await getMenu();

  return (
    <main>
      <RestaurantJsonLd menu={menu} />

      {/* Hero: dark studio backdrop with floating burgers, atmospheric blur & inline burger headline */}
      <section className="relative isolate flex min-h-[540px] items-center overflow-hidden border-b border-white/10 bg-[#070707] sm:min-h-[600px] lg:min-h-[660px]">
        {/* Background artwork */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
          <Image
            src="/images/hero-bg.webp"
            alt=""
            width={1600}
            height={900}
            preload
            unoptimized
            className="h-full w-full object-cover object-[76%_55%] opacity-75 sm:object-right sm:opacity-100"
          />
        </div>

        {/* Dark crimson glow & left-side readability scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_68%_at_76%_44%,rgba(165,24,18,0.28),transparent_72%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#070707] via-[#070707]/90 via-45% to-[#070707]/35 sm:via-[#070707]/85 sm:via-42% sm:to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-ink via-transparent to-[#070707]/60"
        />

        {/* Blurred depth-of-field table transition along the bottom edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-28 bg-gradient-to-t from-ink via-ink/60 to-transparent backdrop-blur-[6px] [mask-image:linear-gradient(to_top,black_45%,transparent)] sm:h-36"
        />

        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:py-16 lg:py-20">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-ok backdrop-blur-sm">
              100% Halal
            </p>

            <h1 className="mt-4 font-sans text-[2.35rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-6xl lg:text-[4.15rem]">
              <span className="inline-flex flex-wrap items-center gap-x-2.5 sm:gap-x-3.5">
                <span>Halal</span>
                <span className="relative inline-flex items-center justify-center align-middle">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 scale-110 rounded-full bg-brand/35 blur-md"
                  />
                  <Image
                    src="/images/inline-burger.webp"
                    alt=""
                    width={256}
                    height={186}
                    loading="eager"
                    unoptimized
                    className="relative h-9 w-auto -rotate-3 drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)] sm:h-14 lg:h-16"
                  />
                </span>
                <span>burgers</span>
              </span>
              <span className="mt-1 block text-brand">in Luton</span>
            </h1>

            <p className="mt-4 max-w-md text-base leading-relaxed text-neutral-300 sm:text-lg">
              Smash burgers, wings, tenders and loaded fries — order direct from the shop for delivery or collection.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <Link
                href="/menu"
                className="btn btn-primary !min-h-[48px] !rounded-full !px-6 !py-3 text-base shadow-[0_10px_28px_rgba(244,123,32,0.35)]"
              >
                <span>Order now</span>
                <Image
                  src="/images/inline-burger.webp"
                  alt=""
                  width={256}
                  height={186}
                  loading="eager"
                  unoptimized
                  className="h-5 w-auto"
                />
              </Link>
              <a
                href={`tel:${shop.phone.replace(/\s/g, "")}`}
                className="btn btn-ghost !min-h-[48px] !rounded-full !border-white/25 bg-black/45 !px-6 !py-3 text-base text-white backdrop-blur-md hover:!border-brand hover:bg-white/10"
                data-event="click_call"
              >
                Call {shop.phoneDisplay}
              </a>
            </div>

            {/* Offer strip — replaced by the live offers module (R9.8) */}
            <p className="mt-8 inline-flex items-center gap-2.5 rounded-2xl border border-brand/35 bg-black/60 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-md sm:mt-10">
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand" />
              <span>Buy 1 Get 1 Free on wings — collection only</span>
            </p>
          </div>
        </div>
      </section>

      {/* Popular items */}
      <section className="mx-auto max-w-6xl px-4 py-10" aria-labelledby="popular">
        <h2 id="popular" className="font-display text-3xl">Popular right now</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {menu.popular.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-brand/40">
              <div>
                <h3 className="font-bold">{item.name}</h3>
                <p className="line-clamp-2 text-sm text-muted">{item.description}</p>
                <p className="mt-1 font-bold text-brand">{formatPence(item.price)}</p>
              </div>
              <AddToBasket id={item.id} name={item.name} price={item.price} soldOut={item.soldOut} />
            </li>
          ))}
        </ul>
        <p className="mt-4">
          <Link href="/menu" className="btn btn-ghost">See the full menu</Link>
        </p>
      </section>

      {/* How ordering works */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:grid-cols-3">
          <div><h3 className="font-display text-2xl">1. Pick your food</h3><p className="text-muted">Browse the menu and add to your basket. No account needed.</p></div>
          <div><h3 className="font-display text-2xl">2. Delivery or collection</h3><p className="text-muted">Enter your postcode to see your delivery fee before you go on.</p></div>
          <div><h3 className="font-display text-2xl">3. Pay your way</h3><p className="text-muted">Card, bank or cash on delivery.</p></div>
        </div>
      </section>

      {/* Google reviews: Places UI Kit element goes here (R7) — reserved space */}
      <section className="mx-auto max-w-6xl px-4 py-8" aria-labelledby="reviews">
        <h2 id="reviews" className="font-display text-3xl">What customers say</h2>
        <div className="mt-4 min-h-[160px] rounded-2xl border border-dashed border-line p-4 text-sm text-muted">
          Live Google rating and reviews load here (requirement R7, Places UI Kit). Space is reserved so the page never jumps.
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-10" aria-labelledby="find">
        <h2 id="find" className="font-display text-3xl">Find us</h2>
        <p className="mt-2">{shop.name}, {fullAddress}</p>
        <p className="mt-3">
          <a href={mapsLink} rel="noopener noreferrer" className="btn btn-ghost" data-event="click_directions">Get directions</a>
        </p>
      </section>
    </main>
  );
}
