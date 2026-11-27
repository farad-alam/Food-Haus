import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { RestaurantJsonLd } from "@/components/json-ld";
import { preload } from "react-dom";
import { Suspense } from "react";
import { AddToBasket } from "@/components/basket";
import { CategoryArt, MiniIcon } from "@/components/food-art";
import { FoodPicture, HOME_DEFAULTS } from "@/components/home-photos";
import { HomeOfferCards, OfferBadge } from "@/components/live-offers";
import { PostcodeCheck } from "@/components/postcode-check";
import { HeroStatus } from "@/components/shop-status";
import { ReviewsBlock } from "@/components/reviews";
import { getHomeImages } from "@/lib/home-images";
import { getMenu } from "@/lib/menu";
import { getSchedule } from "@/lib/schedule-public";
import { weekTimetable } from "@/lib/shop-status";
import { formatPence } from "@/lib/money";
import { getContact } from "@/lib/contact-public";
import { getLiveZones } from "@/lib/zones-public";
import { DIETARY_TAGS } from "@/lib/menu-constants";
import { fullAddress, mapsLinkFor, phoneDisplay, telHref } from "@/lib/contact-format";
import { getPhotoCloudName } from "@/lib/photos";
import { bannerSrcSet, bannerUrl, photoSrcSet, photoUrl } from "@/lib/photos/keys";
import { shop } from "@/lib/shop";

export const metadata: Metadata = pageMetadata({
  title: "Food Haus — Halal Burger Takeaway & Delivery in Luton",
  absoluteTitle: true,
  description: "Order halal smash burgers, wings, loaded fries and wraps direct from Food Haus in Luton (LU4). Delivery and collection, pay by card or cash.",
  path: "/",
});

// The home page is one dark design (black ground, flame orange and amber) in sections: hero, at-a-glance strip,
// categories, offers, popular, how it works, reviews, about, find us (R5.1). Every image slot shows, in this order: the photo uploaded in Settings (Home page images), else the
// built-in photo the owner supplied (components/home-photos.tsx), else our own drawn art. The built-in photos
// are decoration for this page only and are never attached to a menu item (item photos are the shop's real
// food). All decoration is static: no JavaScript, no autoplay, no carousels, nothing moves on its own (R10).
export default async function Home() {
  const menu = await getMenu();
  const contact = await getContact();
  const { hours } = await getSchedule(); // owner-entered opening hours: structured data and the hours block
  const timetable = weekTimetable(hours);
  const photoCloud = getPhotoCloudName();
  const home = await getHomeImages();
  const zones = await getLiveZones();

  // Hero picture (R5.1, R10.5): the image uploaded in Settings (Home page images, hero), else our
  // built-in dark studio burger hero background (`/images/hero-bg.webp`, 1600x900).
  const heroBg = photoCloud && home.hero ? home.hero : null;
  const HERO_SIZES = "100vw";
  if (heroBg) preload(bannerUrl(photoCloud, heroBg.key, 800), { as: "image", imageSrcSet: bannerSrcSet(photoCloud, heroBg.key), imageSizes: HERO_SIZES, fetchPriority: "high" });
  else preload("/images/hero-bg.webp", { as: "image", type: "image/webp", fetchPriority: "high" });

  /** The hero background picture. Decorative: the headline says everything. */
  const heroImg = (className: string) =>
    heroBg ? (
      // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
      <img src={bannerUrl(photoCloud, heroBg.key, 800)} srcSet={bannerSrcSet(photoCloud, heroBg.key)} sizes={HERO_SIZES} alt="" width={1600} height={900} loading="eager" fetchPriority="high" decoding="async" className={className} />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- pre-optimized 1600x900 WebP hero artwork (90.7 KB)
      <img src="/images/hero-bg.webp" alt="" width={1600} height={900} loading="eager" fetchPriority="high" decoding="async" className={className} />
    );

  const slugOf = new Map(menu.categories.map((c) => [c.name, c.slug]));
  const tagLabel = new Map<string, string>(DIETARY_TAGS.map((t) => [t.key, t.label]));
  const zoneFacts = zones.map((z) => ({ district: z.district, fee: formatPence(z.fee), minOrder: formatPence(z.minOrder), minutes: z.estimatedMinutes }));
  // Real figures from the active delivery zones; nothing is shown that the owner has not entered.
  const minutes = zones.map((z) => z.estimatedMinutes);
  const minOrders = zones.map((z) => z.minOrder);
  const range = (a: number[], f: (n: number) => string) => (a.length === 0 ? null : Math.min(...a) === Math.max(...a) ? f(a[0]) : `${f(Math.min(...a))} – ${f(Math.max(...a))}`);
  const deliveryTime = range(minutes, (n) => `${n} min`);
  const minOrder = range(minOrders, formatPence);

  const faqs: [string, string][] = [
    ["Do you deliver to my area?", zoneFacts.length > 0 ? `We deliver to ${zoneFacts.map((z) => z.district).join(", ")}. Use the postcode checker above, or enter your postcode at checkout and it tells you straight away.` : "Enter your postcode at checkout and it tells you straight away whether we deliver to you."],
    ["Is your food halal?", "Yes, our food is 100% halal."],
    ["How do I order?", `Tap Order now, add your food to the basket and check out. No account needed. You can also call us on ${phoneDisplay(contact.phone)}.`],
    ["How long does delivery take?", deliveryTime ? `Usually ${deliveryTime}, depending on your area. Busy evenings can take a little longer.` : "Your estimated time is shown at checkout. Busy evenings can take a little longer."],
    ["How can I pay?", "Card, bank or cash on delivery. You choose when you check out."],
    ["I have an allergy. What should I do?", `Please tell us about any allergy or intolerance before you order. Call ${phoneDisplay(contact.phone)} and we will talk you through the menu, and see our allergen information page.`],
  ];

  const tile = "flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3";
  const tileLabel = "block text-[11px] uppercase tracking-widest text-muted";
  const h2 = "font-display text-4xl uppercase leading-none sm:text-5xl";

  return (
    <main className="bg-ink">
      <RestaurantJsonLd menu={menu} hours={hours} contact={contact} />

      {/* ---- HERO (dark studio backdrop with floating burgers, atmospheric blur & inline burger headline) --- */}
      <section className="relative isolate flex min-h-[540px] items-center overflow-hidden bg-[#070707] sm:min-h-[600px] lg:min-h-[650px]">
        {/* Full-bleed background artwork */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
          {heroImg("h-full w-full object-cover object-[76%_55%] opacity-75 sm:object-right sm:opacity-100")}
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

        <div className="relative mx-auto w-full max-w-6xl px-4 pb-10 pt-10 sm:py-16 lg:py-20">
          <div className="max-w-xl">
            <p className="inline-flex items-center rounded-full border border-amber/40 bg-ink/70 px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-amber backdrop-blur-sm">
              100% Halal · Luton
            </p>

            <h1 className="mt-4 font-sans text-[2.25rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.65rem]">
              <span className="inline-flex flex-wrap items-center gap-x-2.5 sm:gap-x-3">
                <span>Smash</span>
                <span className="relative inline-flex items-center justify-center align-middle">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 scale-110 rounded-full bg-brand/35 blur-md"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 256x186 transparent WebP icon */}
                  <img
                    src="/images/inline-burger.webp"
                    alt=""
                    width={256}
                    height={186}
                    loading="eager"
                    decoding="async"
                    className="relative h-9 w-auto -rotate-3 drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)] sm:h-12 lg:h-14"
                  />
                </span>
                <span>burgers,</span>
              </span>
              <span className="mt-1 block">
                wings &amp; <span className="text-brand">loaded fries</span>
              </span>
              <span className="mt-1 block">in Luton</span>
            </h1>

            <p className="mt-4 max-w-md text-base leading-relaxed text-neutral-300 sm:text-lg">
              Freshly cooked and delivered, or ready to collect from {contact.street}. Order direct from the shop.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <Link
                href="/menu"
                className="btn btn-primary !min-h-[48px] !rounded-full !px-6 !py-3 text-base shadow-[0_10px_28px_rgba(244,123,32,0.35)]"
              >
                <span>Order now</span>
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 256x186 transparent WebP icon */}
                <img
                  src="/images/inline-burger.webp"
                  alt=""
                  width={256}
                  height={186}
                  loading="eager"
                  decoding="async"
                  className="h-5 w-auto"
                />
              </Link>
              <a
                href="#categories"
                className="btn btn-ghost !min-h-[48px] !rounded-full !border-white/25 bg-black/45 !px-6 !py-3 text-base text-white backdrop-blur-md hover:!border-brand hover:bg-white/10"
              >
                View menu
              </a>
            </div>

            <ul className="mt-8 inline-flex flex-wrap gap-x-5 gap-y-2 rounded-2xl border border-white/15 bg-black/55 px-4 py-3 text-sm text-white/90 backdrop-blur-md sm:mt-10">
              <li className="flex items-center gap-2"><MiniIcon kind="scooter" className="h-5 w-5 text-amber" /> Delivery &amp; collection</li>
              <li className="flex items-center gap-2"><MiniIcon kind="pay" className="h-5 w-5 text-amber" /> Card or cash</li>
              <li className="flex items-center gap-2"><MiniIcon kind="menu" className="h-5 w-5 text-amber" /> No account needed</li>
            </ul>
          </div>
        </div>
        <Suspense fallback={null}>
          <OfferBadge />
        </Suspense>
      </section>

      {/* ---- AT A GLANCE (real status, zones and contact) ------------------------------------------------ */}
      <section aria-label="At a glance" className="border-y border-line bg-surface">
        <ul className="mx-auto flex max-w-6xl snap-x gap-3 overflow-x-auto px-4 py-4 md:grid md:grid-cols-5 md:overflow-visible">
          <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
            <MiniIcon kind="menu" className="h-6 w-6 shrink-0 text-amber" />
            <div className="min-w-0">
              <small className={tileLabel}>Today</small>
              {/* R5.1: open or closed with the next opening time; the row has a fixed height so streaming in shifts nothing (R10.8) */}
              <div className="min-h-[2.5rem] text-sm font-bold leading-tight">
                <Suspense fallback={null}>
                  <HeroStatus />
                </Suspense>
              </div>
            </div>
          </li>
          <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
            <MiniIcon kind="scooter" className="h-6 w-6 shrink-0 text-amber" />
            <div><small className={tileLabel}>Ways to order</small><b className="block text-sm leading-tight">Delivery or collection</b></div>
          </li>
          <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
            <MiniIcon kind="pay" className="h-6 w-6 shrink-0 text-amber" />
            <div><small className={tileLabel}>{minOrder ? "Minimum delivery order" : "Pay your way"}</small><b className="block text-sm leading-tight">{minOrder ?? "Card or cash"}</b></div>
          </li>
          {deliveryTime && (
            <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
              <MiniIcon kind="scooter" className="h-6 w-6 shrink-0 text-amber" />
              <div><small className={tileLabel}>Delivery time</small><b className="block text-sm leading-tight">{deliveryTime}</b></div>
            </li>
          )}
          <li className="w-[78%] shrink-0 snap-start md:w-auto">
            <a href={telHref(contact.phone)} className={`${tile} h-full hover:border-brand`} data-event="click_call">
              <MiniIcon kind="menu" className="h-6 w-6 shrink-0 text-amber" />
              <div><small className={tileLabel}>Tap to call</small><b className="block text-sm leading-tight">{phoneDisplay(contact.phone)}</b></div>
            </a>
          </li>
        </ul>
      </section>

      {/* ---- CATEGORIES ---------------------------------------------------------------------------------- */}
      <section id="categories" aria-labelledby="categories-h">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="categories-h" className={h2}>Choose your <span className="text-brand">favourite</span></h2>
          <ul className="mt-6 flex gap-5 overflow-x-auto pb-3 sm:grid sm:grid-cols-4 sm:overflow-visible lg:grid-cols-7">
            {menu.categories.map((cat) => {
              const img = photoCloud ? home.categories[cat.slug] : undefined;
              const fallback = HOME_DEFAULTS.categories[cat.slug];
              return (
                <li key={cat.slug} className="w-28 shrink-0 text-center sm:w-auto">
                  <Link href={`/menu#${cat.slug}`} className="group block no-underline">
                    <span className="mx-auto block h-24 w-24 overflow-hidden rounded-full border-[3px] border-line bg-ink transition group-hover:border-brand motion-safe:group-hover:-translate-y-1 sm:h-28 sm:w-28">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
                        <img src={photoUrl(photoCloud, img, 400)} alt="" width={200} height={150} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      ) : fallback ? (
                        <FoodPicture image={fallback} sizes="112px" imgClassName="h-full w-full object-cover" />
                      ) : (
                        <CategoryArt slug={cat.slug} className="h-full w-full bg-surface-2 p-2" />
                      )}
                    </span>
                    <span className="mt-2 block text-[13px] font-bold uppercase tracking-wider text-text">{cat.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ---- OFFERS (live) --------------------------------------------------------------------------------- */}
      <section aria-labelledby="offers-h">
        <div className="mx-auto max-w-6xl px-4 pb-12">
          <h2 id="offers-h" className={h2}>Hot <span className="text-brand">offers</span></h2>
          <div className="mt-6 min-h-[11rem]">
            <Suspense fallback={null}>
              <HomeOfferCards />
            </Suspense>
          </div>
        </div>
      </section>

      {/* ---- POPULAR ---------------------------------------------------------------------------------------- */}
      <section aria-labelledby="popular">
        <div className="mx-auto max-w-6xl px-4 pb-12">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="popular" className={h2}>Most <span className="text-brand">popular</span></h2>
            <Link href="/menu" className="font-bold text-amber hover:underline">View full menu →</Link>
          </div>
          <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {menu.popular.map((item) => {
              const slug = slugOf.get(item.category) ?? "";
              return (
                <li key={item.id} className="flex min-w-0 gap-3.5 rounded-2xl border border-line bg-surface p-3 transition hover:border-brand/50">
                  {photoCloud && item.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
                    <img src={photoUrl(photoCloud, item.photo.key, 400)} srcSet={photoSrcSet(photoCloud, item.photo.key)} sizes="112px" alt={item.photo.alt} width={112} height={112} loading="lazy" decoding="async" className="h-28 w-28 shrink-0 rounded-xl bg-surface-2 object-cover" />
                  ) : (
                    <div aria-hidden="true" className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-crimson to-ink">
                      <CategoryArt slug={slug} className="h-16 w-16 -rotate-6 opacity-90" />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-bold leading-tight">{item.name}</h3>
                      <span className="whitespace-nowrap font-extrabold text-amber">{formatPence(item.price)}</span>
                    </div>
                    <p className="line-clamp-2 text-[13px] leading-snug text-muted">{item.description}</p>
                    {item.dietaryTags.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {item.dietaryTags.map((t) => <li key={t} className="rounded-full border border-line px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-text/85">{tagLabel.get(t) ?? t}</li>)}
                      </ul>
                    )}
                    <div className="mt-auto flex justify-end">
                      <AddToBasket id={item.id} name={item.name} price={item.price} soldOut={item.soldOut} optionGroup={menu.optionGroups[item.category] ?? null} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-6 flex flex-wrap items-center justify-center gap-6">
            <Link href="/menu" className="btn btn-ghost">View full menu</Link>
            <Link href="/allergens" className="font-bold text-amber hover:underline">Allergen info →</Link>
          </p>
        </div>
      </section>

      {/* ---- HOW ORDERING WORKS ----------------------------------------------------------------------------- */}
      <section aria-labelledby="how-h">
        <div className="mx-auto max-w-6xl px-4 pb-12">
          <h2 id="how-h" className={h2}>How it <span className="text-brand">works</span></h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {(
              [
                ["menu", "Pick your food", "Browse the menu and add to your basket. No account needed."],
                ["scooter", "Delivery or collection", "Enter your postcode to see your delivery fee before you go on."],
                ["pay", "Pay your way", "Card, bank or cash on delivery."],
              ] as const
            ).map(([icon, title, text], n) => (
              <li key={icon} className="relative rounded-2xl border border-line bg-surface p-5 pt-6">
                <span aria-hidden="true" className="absolute -top-4 left-5 flex h-9 w-9 items-center justify-center rounded-full bg-brand font-display text-xl text-ink shadow">{n + 1}</span>
                <MiniIcon kind={icon} className="h-8 w-8 text-amber" />
                <h3 className="mt-2 font-display text-2xl uppercase">{title}</h3>
                <p className="mt-1 text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---- GOOGLE REVIEWS: renders nothing until configured; loads Google only after first paint --------- */}
      <section id="reviews">
        <div className="mx-auto max-w-6xl px-4 pb-12 empty:hidden">
          <ReviewsBlock />
        </div>
      </section>

      {/* ---- ABOUT ------------------------------------------------------------------------------------------ */}
      <section aria-labelledby="about-h">
        <div className="mx-auto max-w-6xl px-4 pb-12">
          <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            <h2 id="about-h" className={h2}>About <span className="text-brand">Food Haus</span></h2>
            <p className="mt-4 max-w-3xl text-lg text-text/85">Food Haus is a halal burger takeaway on {contact.street} in {contact.locality}. Our burgers use smashed beef patties and crispy fried chicken, and our wings and tenders come in homemade sauces, from sticky Korean to hot honey and peri peri.</p>
            <p className="mt-3 max-w-3xl text-lg text-text/85">Order for delivery, pop in to collect, or call us on {phoneDisplay(contact.phone)}.</p>
            <p className="mt-5"><Link href="/about" className="font-bold text-amber hover:underline">More about us →</Link></p>
          </div>
        </div>
      </section>

      {/* ---- FIND US + HOURS + DELIVERY AREA ---------------------------------------------------------------- */}
      <section aria-labelledby="find">
        <div className="mx-auto max-w-6xl px-4 pb-14">
          <h2 id="find" className={h2}>Find us &amp; <span className="text-brand">delivery area</span></h2>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* The map: Google's embed, loaded only when it scrolls near (loading="lazy"); no key needed. */}
            <div className="min-h-[320px] min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
              <iframe
                title={`Map of ${shop.name}, ${fullAddress(contact)}`}
                src={`https://www.google.com/maps?q=${encodeURIComponent(fullAddress(contact))}&output=embed`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="block h-full min-h-[320px] w-full border-0 [filter:grayscale(0.3)_invert(0.92)_hue-rotate(180deg)]"
              />
            </div>
            <div className="min-w-0 space-y-4">
              <div className="rounded-2xl border border-line bg-surface p-5">
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber">Address</h3>
                <p className="mt-1 text-lg">{shop.name}, {fullAddress(contact)}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a href={telHref(contact.phone)} className="btn btn-primary" data-event="click_call">Call {phoneDisplay(contact.phone)}</a>
                  <a href={mapsLinkFor(contact)} rel="noopener noreferrer" className="btn btn-ghost" data-event="click_directions">Get directions</a>
                </div>
              </div>
              {/* Opening hours (R5.1), from the same settings as the status above and the footer. Nothing until the owner enters them. */}
              {timetable.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-5" data-testid="home-hours">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-amber">Opening hours</h3>
                  <dl className="mt-2 divide-y divide-line">
                    {timetable.map((r) => (
                      <div key={r.day} className="flex justify-between gap-4 py-1.5">
                        <dt className="font-bold">{r.day}</dt>
                        <dd className={r.times === "Closed" ? "text-muted" : ""}>{r.times}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-sm text-muted">Times are UK time. We may close on bank holidays.</p>
                </div>
              )}
            </div>
            {zoneFacts.length > 0 && (
              <div className="min-w-0 rounded-2xl border border-line bg-surface p-5 md:col-span-2">
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber">Areas we deliver to</h3>
                <p className="mt-1">{zoneFacts.map((z) => z.district).join(", ")}</p>
                <PostcodeCheck zones={zoneFacts} />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---- FAQ (plain answers; nothing here needs JavaScript) ---------------------------------------------- */}
      <section id="faq" aria-labelledby="faq-h">
        <div className="mx-auto max-w-6xl px-4 pb-14">
          <h2 id="faq-h" className={h2}>Quick <span className="text-brand">answers</span></h2>
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
            {faqs.map(([q, a]) => (
              <details key={q} className="group min-w-0 rounded-xl border border-line bg-surface">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden="true" className="text-2xl leading-none text-amber group-open:hidden">+</span>
                  <span aria-hidden="true" className="hidden text-2xl leading-none text-amber group-open:inline">−</span>
                </summary>
                <p className="px-5 pb-4 text-text/85">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4"><Link href="/allergens" className="font-bold text-amber hover:underline">Allergies? Read our allergen information →</Link></p>
        </div>
      </section>
    </main>
  );
}
