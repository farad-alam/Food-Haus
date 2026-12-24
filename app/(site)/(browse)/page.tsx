import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { FaqJsonLd, RestaurantJsonLd } from "@/components/json-ld";
import { preload } from "react-dom";
import { Suspense } from "react";
import { AddToBasket } from "@/components/basket";
import { CategoryArt, MiniIcon } from "@/components/food-art";
import { MobileHomeSearchBar } from "@/components/header-search";
import { FoodPicture, HOME_DEFAULTS } from "@/components/home-photos";
import { HomeOfferCards, OfferBadge } from "@/components/live-offers";
import { PostcodeCheck } from "@/components/postcode-check";
import { HeroStatus } from "@/components/shop-status";
import { ReviewsBadge, ReviewsBlock } from "@/components/reviews";
import { GOOGLE_MAPS_PROFILE_URL } from "@/lib/featurable-reviews";
import { getHomeImages } from "@/lib/home-images";
import { getFeaturableReviews } from "@/lib/featurable-reviews";
import { getMenu, optionGroupForItem } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { getSchedule } from "@/lib/schedule-public";
import { weekTimetable } from "@/lib/shop-status";
import { formatDeliveryRangeSplit } from "@/lib/delivery-time";
import { formatPence } from "@/lib/money";
import { getContact } from "@/lib/contact-public";
import { getLiveZones } from "@/lib/zones-public";
import { DIETARY_TAGS } from "@/lib/menu-constants";
import { fullAddress, mapsLinkFor, phoneDisplay, telHref } from "@/lib/contact-format";
import { getPhotoCloudName } from "@/lib/photos";
import { bannerSrcSet, bannerUrl, isLocalPhotoId, localPhotoUrl, photoUrl } from "@/lib/photos/keys";
import { shop } from "@/lib/shop";

export const metadata: Metadata = pageMetadata({
  title: "Food Haus — Halal Burger Takeaway & Delivery in Luton",
  absoluteTitle: true,
  description: "Order halal smash burgers, wings, loaded fries and wraps direct from Food Haus in Luton (LU4). Delivery and collection, pay by card or cash.",
  path: "/",
});

// The home page is one dark design (black ground, flame orange and amber) in sections: hero, categories, popular,
// offers, reviews, at-a-glance strip, how it works, find us, about, faq (R5.1). Every image slot shows, in this order: the photo uploaded in Settings (Home page images), else the
// built-in photo the owner supplied (components/home-photos.tsx), else our own drawn art. The built-in photos
// are decoration for this page only and are never attached to a menu item (item photos are the shop's real
// food). All decoration is static: no JavaScript, no autoplay, no carousels, nothing moves on its own (R10).
export const dynamic = "force-dynamic";

export default async function Home() {
  const [menu, contact, { hours }, home, zones, reviews] = await Promise.all([
    getMenu(),
    getContact(),
    getSchedule(), // owner-entered opening hours: structured data and the hours block
    getHomeImages(),
    getLiveZones(),
    getFeaturableReviews().catch(() => null),
  ]);
  const timetable = weekTimetable(hours);
  const photoCloud = getPhotoCloudName();

  // Hero picture (R5.1, R10.5): the image uploaded in Settings (Home page images, hero — Cloudinary or built-in DB),
  // else our built-in dark studio burger hero background (`/images/hero-bg.webp`, 1600x900).
  const heroLocal = home.hero && isLocalPhotoId(home.hero.key) ? localPhotoUrl(home.hero.key) : null;
  const heroBg = !heroLocal && photoCloud && home.hero ? home.hero : null;
  const HERO_SIZES = "100vw";
  if (heroBg) preload(bannerUrl(photoCloud, heroBg.key, 800), { as: "image", imageSrcSet: bannerSrcSet(photoCloud, heroBg.key), imageSizes: HERO_SIZES, fetchPriority: "high" });
  else if (heroLocal) preload(heroLocal, { as: "image", fetchPriority: "high" });
  else preload("/images/hero-bg.webp", { as: "image", type: "image/webp", fetchPriority: "high" });

  /** The hero background picture. Decorative: the headline says everything. */
  const heroImg = (className: string) =>
    heroBg ? (
      // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
      <img src={bannerUrl(photoCloud, heroBg.key, 800)} srcSet={bannerSrcSet(photoCloud, heroBg.key)} sizes={HERO_SIZES} alt="" width={1600} height={900} loading="eager" fetchPriority="high" decoding="async" className={className} />
    ) : heroLocal ? (
      // eslint-disable-next-line @next/next/no-img-element -- uploaded home hero stored in built-in DB photo table
      <img src={heroLocal} alt="" width={1600} height={900} loading="eager" fetchPriority="high" decoding="async" className={className} />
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
  const deliveryInfo = formatDeliveryRangeSplit(minutes);
  const minOrder = range(minOrders, formatPence);

  const faqs: [string, string][] = [
    ["Do you deliver to my area?", zoneFacts.length > 0 ? `We deliver to ${zoneFacts.map((z) => z.district).join(", ")}. Use the postcode checker above, or enter your postcode at checkout and it tells you straight away.` : "Enter your postcode at checkout and it tells you straight away whether we deliver to you."],
    ["Is your food halal?", "Yes, our food is 100% halal."],
    ["How do I order?", `Tap View menu, add your food to the basket and check out. No account needed. You can also call us on ${phoneDisplay(contact.phone)}.`],
    ["How long does delivery take?", deliveryTime && deliveryInfo ? `Usually ${deliveryTime} (${deliveryInfo.split}) — every order is freshly prepared to order. Busy evenings can take a little longer.` : "Your estimated time is shown at checkout (~20 min fresh prep + delivery time). Busy evenings can take a little longer."],
    ["How can I pay?", "Card, bank or cash on delivery. You choose when you check out."],
    ["I have an allergy. What should I do?", `Please tell us about any allergy or intolerance before you order. Call ${phoneDisplay(contact.phone)} and we will talk you through the menu, and see our allergen information page.`],
  ];

  const tile = "flex min-w-0 items-center gap-3 px-3 py-3.5 sm:gap-3.5 sm:px-4 sm:py-4 md:flex-col md:items-center md:text-center md:gap-2.5 md:px-4 md:py-5";
  const tileLabel = "block text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-neutral-600";
  const h2 = "font-display text-3xl uppercase leading-none text-ink sm:text-4xl lg:text-5xl";

  return (
    <main className="bg-ink">
      <RestaurantJsonLd
        menu={menu}
        hours={hours}
        contact={contact}
        areas={zones.map((z) => z.district)}
        photoCloud={photoCloud}
        rating={reviews ? { averageRating: reviews.averageRating, totalReviewCount: reviews.totalReviewCount } : null}
      />
      <FaqJsonLd faqs={faqs} />

      <MobileHomeSearchBar />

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

        <div className="relative mx-auto w-full max-w-6xl px-4 pb-14 pt-10 sm:py-16 lg:py-20">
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

            <div className="mt-7 grid max-w-md grid-cols-2 gap-2.5 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:gap-3.5">
              <Link
                href="/menu"
                prefetch={true}
                className="btn btn-primary !min-h-[48px] !rounded-full !px-4 !py-3 text-sm shadow-[0_10px_28px_rgba(244,123,32,0.35)] sm:!px-6 sm:text-base"
              >
                <span className="whitespace-nowrap">View menu</span>
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 256x186 transparent WebP icon */}
                <img
                  src="/images/inline-burger.webp"
                  alt=""
                  width={256}
                  height={186}
                  loading="eager"
                  decoding="async"
                  className="h-4 w-auto shrink-0 sm:h-5"
                />
              </Link>
              <a
                href={GOOGLE_MAPS_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-event="click_directions"
                className="btn btn-ghost !min-h-[48px] !rounded-full !border-white/25 bg-black/45 !px-3.5 !py-3 text-sm text-white backdrop-blur-md hover:!border-brand hover:bg-white/10 sm:!px-6 sm:text-base"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-amber sm:h-[18px] sm:w-[18px]"
                >
                  <path
                    fillRule="evenodd"
                    d="M9.69 18.933l.003.001C9.89 19.02 10 19 10 19s.11.02.308-.066l.002-.001.006-.003.018-.008a5.741 5.741 0 00.281-.14c.186-.096.446-.24.757-.433.62-.384 1.445-.966 2.274-1.765C15.302 14.988 17 12.493 17 9A7 7 0 103 9c0 3.492 1.698 5.988 3.355 7.584a13.731 13.731 0 002.273 1.765 11.842 11.842 0 00.976.544l.062.029.018.008.006.003zM10 11.25a2.25 2.25 0 100-4.5 2.25 2.25 0 000 4.5z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="whitespace-nowrap">Get directions</span>
              </a>
            </div>

            <div className="mt-5 empty:hidden sm:mt-6">
              <Suspense fallback={null}>
                <ReviewsBadge variant="hero" />
              </Suspense>
            </div>
          </div>
        </div>
        <Suspense fallback={null}>
          <OfferBadge />
        </Suspense>
      </section>

      {/* ---- CATEGORIES (white segmented divider strip with signature crimson featured tile) ------------- */}
      <section id="categories" aria-labelledby="categories-h" className="border-b border-ink/10 bg-white text-ink">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-5 text-center sm:pt-12 sm:pb-6">
          <h2 id="categories-h" className={h2}>Choose your <span className="text-[#9e1b16]">favourite</span></h2>
        </div>
        <div className="border-t border-ink/10">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-0 divide-x divide-ink/10 sm:grid-cols-4 sm:divide-y-0 lg:grid-cols-8">
            {menu.categories.map((cat, idx) => {
              const rawCatImg = home.categories[cat.slug];
              const catImgUrl = rawCatImg
                ? isLocalPhotoId(rawCatImg)
                  ? localPhotoUrl(rawCatImg)
                  : photoCloud
                    ? photoUrl(photoCloud, rawCatImg, 400)
                    : ""
                : "";
              const fallback = HOME_DEFAULTS.categories[cat.slug];
              const featured = idx === 0;
              return (
                <li
                  key={cat.slug}
                  className={`${
                    featured
                      ? "border-[#9e1b16] bg-[#9e1b16] text-white"
                      : "border-ink/10 bg-white text-ink transition-colors hover:bg-[#fbf4ea]"
                  }`}
                >
                  <Link href={`/menu#${cat.slug}`} className="group flex h-full flex-col items-center justify-between gap-2 px-2 py-4 text-center no-underline sm:gap-3 sm:px-3 sm:py-5 lg:py-7">
                    <span
                      className={`block h-14 w-14 overflow-hidden rounded-full transition motion-safe:group-hover:-translate-y-1 sm:h-20 sm:w-20 lg:h-24 lg:w-24 ${
                        featured ? "ring-2 ring-white/40" : "border border-ink/10 bg-[#fbf4ea]"
                      }`}
                    >
                      {catImgUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary or built-in DB upload
                        <img src={catImgUrl} alt="" width={200} height={150} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      ) : fallback ? (
                        <FoodPicture image={fallback} sizes="96px" imgClassName="h-full w-full object-cover" />
                      ) : (
                        <CategoryArt slug={cat.slug} className="h-full w-full bg-[#fbf4ea] p-2" />
                      )}
                    </span>
                    <span className={`block text-[10px] font-extrabold uppercase tracking-wider sm:text-[12.5px] ${featured ? "text-white" : "text-ink"}`}>
                      {cat.name}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ---- POPULAR (flame-orange showcase band with elevated pure-white 2-column menu board card) --------- */}
      <section aria-labelledby="popular" className="bg-[#fbf4ea] pt-10 pb-10 text-ink sm:pt-12 sm:pb-12">
        <div className="mx-auto max-w-6xl px-4">
          <div className="rounded-3xl bg-gradient-to-br from-[#ff9e2c] to-[#f47b20] p-4 shadow-xl sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="popular" className="font-display text-3xl uppercase leading-none text-ink sm:text-4xl lg:text-5xl">
                Most popular
              </h2>
              <Link
                href="/menu"
                className="inline-flex min-h-[44px] items-center rounded-full bg-ink px-4 py-2 text-sm font-bold text-white transition hover:bg-black sm:px-5"
              >
                View full menu →
              </Link>
            </div>

            <div className="mt-4 rounded-2xl bg-white p-3 shadow-lg sm:mt-6 sm:rounded-3xl sm:p-7">
              <ul className="grid gap-x-8 gap-y-4 sm:gap-y-5 md:grid-cols-2">
                {menu.popular.map((item) => {
                  const slug = slugOf.get(item.category) ?? "";
                  const img = resolveMenuItemImage(item, photoCloud);
                  return (
                    <li key={item.id} className="flex min-w-0 gap-3 border-b border-dashed border-ink/10 pb-4 last:border-b-0 last:pb-0 sm:gap-3.5 sm:pb-5 md:[&:nth-last-child(-n+2)]:border-b-0 md:[&:nth-last-child(-n+2)]:pb-0">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 WebP or Cloudinary responsive image
                        <img src={img.src} srcSet={img.srcSet} sizes="96px" alt={img.alt} width={112} height={112} loading="lazy" decoding="async" className="h-20 w-20 shrink-0 rounded-xl bg-[#fbf4ea] object-cover sm:h-24 sm:w-24 sm:rounded-2xl" />
                      ) : (
                        <div aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#9e1b16] to-crimson-2 sm:h-24 sm:w-24 sm:rounded-2xl">
                          <CategoryArt slug={slug} className="h-12 w-12 -rotate-6 sm:h-16 sm:w-16" />
                        </div>
                      )}
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-sm font-extrabold leading-tight text-ink sm:text-base">{item.name}</h3>
                          <span className="whitespace-nowrap text-sm font-extrabold text-[#9e1b16] sm:text-base">{formatPence(item.price)}</span>
                        </div>
                        <p className="line-clamp-2 text-xs leading-snug text-neutral-600 sm:text-[13.5px]">{item.description}</p>
                        {item.dietaryTags.length > 0 && (
                          <ul className="mt-0.5 flex flex-wrap gap-1.5">
                            {item.dietaryTags.map((t) => (
                              <li key={t} className="rounded-full border border-ink/10 bg-[#fbf4ea] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink sm:px-2.5 sm:text-[10.5px]">
                                {tagLabel.get(t) ?? t}
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-auto flex justify-end pt-1">
                          <AddToBasket id={item.id} name={item.name} price={item.price} soldOut={item.soldOut} optionGroup={optionGroupForItem(menu, item)} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <p className="mt-5 flex flex-wrap items-center justify-center gap-4 sm:mt-6 sm:gap-5">
              <Link href="/menu" className="btn !rounded-full border-ink bg-ink !px-6 text-white hover:bg-black">View full menu</Link>
              <Link href="/allergens" className="font-bold text-ink underline underline-offset-4 hover:opacity-80">Allergen info →</Link>
            </p>
          </div>
        </div>
      </section>

      {/* ---- OFFERS (warm cream canvas with subtle watermark header + crisp white cards) -------------------- */}
      <section aria-labelledby="offers-h" className="relative overflow-hidden bg-[#fbf4ea] text-ink">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none overflow-hidden whitespace-nowrap pt-2 text-center font-display text-5xl uppercase tracking-widest text-ink/[0.045] sm:text-7xl"
        >
          HOT OFFERS • HOT OFFERS • HOT OFFERS
        </div>
        <div className="relative mx-auto -mt-4 max-w-6xl px-4 pb-12 sm:-mt-6">
          <h2 id="offers-h" className={h2}>Hot <span className="text-[#9e1b16]">offers</span></h2>
          <div className="mt-6 min-h-[11rem]">
            <Suspense fallback={null}>
              <HomeOfferCards />
            </Suspense>
          </div>
        </div>
      </section>

      {/* ---- GOOGLE REVIEWS: synced automatically from Google Maps via Featurable (24h cached) -------------- */}
      <section id="reviews" className="bg-[#fbf4ea] text-ink">
        <div className="mx-auto max-w-6xl px-4 pb-12 empty:hidden [&>section]:rounded-3xl [&>section]:border [&>section]:border-ink/10 [&>section]:bg-ink [&>section]:p-6 [&>section]:text-text [&>section]:shadow-lg sm:[&>section]:p-8">
          <Suspense fallback={null}>
            <ReviewsBlock />
          </Suspense>
        </div>
      </section>

      {/* ---- AT A GLANCE (mobile: 2-column grid; md+: 5-column divider strip) ------------------- */}
      <section aria-label="At a glance" className="border-y border-ink/10 bg-[#fbf4ea] text-ink">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-2.5 px-4 py-4 md:grid-cols-5 md:gap-0 md:divide-x md:divide-ink/10 md:py-5">
          <li className={`${tile} rounded-2xl border border-ink/10 bg-white md:rounded-none md:border-0 md:bg-transparent`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-[#9e1b16] shadow-xs sm:h-11 sm:w-11 sm:rounded-xl">
              <MiniIcon kind="menu" className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0">
              <small className={tileLabel}>Today</small>
              {/* R5.1: open or closed with the next opening time; the row has a fixed height so streaming in shifts nothing (R10.8) */}
              <div className="mt-0.5 min-h-[2.25rem] text-sm font-bold leading-tight">
                <Suspense fallback={null}>
                  <HeroStatus />
                </Suspense>
              </div>
            </div>
          </li>
          <li className={`${tile} rounded-2xl border border-ink/10 bg-white md:rounded-none md:border-0 md:bg-transparent`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-[#9e1b16] shadow-xs sm:h-11 sm:w-11 sm:rounded-xl">
              <MiniIcon kind="scooter" className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div><small className={tileLabel}>Ways to order</small><b className="mt-0.5 block text-sm font-bold leading-tight text-ink">Delivery or collection</b></div>
          </li>
          <li className={`${tile} rounded-2xl border border-ink/10 bg-white md:rounded-none md:border-0 md:bg-transparent`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-[#9e1b16] shadow-xs sm:h-11 sm:w-11 sm:rounded-xl">
              <MiniIcon kind="pay" className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div><small className={tileLabel}>{minOrder ? "Min. order" : "Pay your way"}</small><b className="mt-0.5 block text-sm font-bold leading-tight text-ink">{minOrder ?? "Card or cash"}</b></div>
          </li>
          {deliveryTime && (
            <li className={`${tile} rounded-2xl border border-ink/10 bg-white md:rounded-none md:border-0 md:bg-transparent`}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-[#9e1b16] shadow-xs sm:h-11 sm:w-11 sm:rounded-xl">
                <MiniIcon kind="scooter" className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <div>
                <small className={tileLabel}>Delivery time</small>
                <b className="mt-0.5 block text-sm font-bold leading-tight text-ink">{deliveryTime}</b>
                <span className="mt-0.5 block text-[11px] font-medium leading-tight text-neutral-600">{deliveryInfo?.split ?? "~20 min prep + ~20 min delivery"}</span>
              </div>
            </li>
          )}
          <li className="col-span-2 md:col-span-1">
            <a href={telHref(contact.phone)} className={`${tile} h-full rounded-2xl border border-ink/10 bg-white transition hover:bg-white/80 md:rounded-none md:border-0 md:bg-transparent md:hover:bg-white/60`} data-event="click_call">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-[#9e1b16] shadow-xs sm:h-11 sm:w-11 sm:rounded-xl">
                <MiniIcon kind="menu" className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <div><small className={tileLabel}>Tap to call</small><b className="mt-0.5 block text-sm font-bold leading-tight text-ink">{phoneDisplay(contact.phone)}</b></div>
            </a>
          </li>
        </ul>
      </section>

      {/* ---- HOW ORDERING WORKS (cream canvas with numbered crimson badges & crisp white step cards) -------- */}
      <section aria-labelledby="how-h" className="bg-[#fbf4ea] pt-10 pb-10 text-ink sm:pt-12 sm:pb-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="how-h" className={`${h2} text-center`}>How it <span className="text-[#9e1b16]">works</span></h2>
          <ol className="mt-6 grid gap-4 sm:mt-8 sm:grid-cols-3 sm:gap-5">
            {(
              [
                ["menu", "Pick your food", "Browse the menu and add to your basket. No account needed."],
                ["scooter", "Delivery or collection", "Enter your postcode to see your delivery fee before you go on."],
                ["pay", "Pay your way", "Card, bank or cash on delivery."],
              ] as const
            ).map(([icon, title, text], n) => (
              <li key={icon} className="relative rounded-2xl border border-ink/10 bg-white p-5 pt-7 shadow-sm sm:p-6 sm:pt-8">
                <span aria-hidden="true" className="absolute -top-4 left-6 flex h-9 w-9 items-center justify-center rounded-full bg-[#9e1b16] font-display text-xl text-white shadow">
                  {n + 1}
                </span>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#fbf4ea] text-[#9e1b16]">
                  <MiniIcon kind={icon} className="h-6 w-6" />
                </span>
                <h3 className="mt-3 font-display text-xl uppercase text-ink sm:text-2xl">{title}</h3>
                <p className="mt-1 text-neutral-600">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---- FIND US + HOURS + DELIVERY AREA (light map & crisp cards + warm orange postcode banner) ------- */}
      <section aria-labelledby="find" className="bg-[#fbf4ea] pb-10 text-ink sm:pb-14">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="find" className={h2}>Find us &amp; <span className="text-[#9e1b16]">delivery area</span></h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 sm:gap-5 md:grid-cols-2">
            {/* The map: Google's embed, loaded only when it scrolls near (loading="lazy"); no key needed. */}
            <div className="min-h-[220px] min-w-0 overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-sm sm:min-h-[320px]">
              <iframe
                title={`Map of ${shop.name}, ${fullAddress(contact)}`}
                src={`https://www.google.com/maps?q=${encodeURIComponent(fullAddress(contact))}&output=embed`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="block h-full min-h-[220px] w-full border-0 sm:min-h-[320px]"
              />
            </div>
            <div className="min-w-0 space-y-4 sm:space-y-5">
              <div className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm sm:p-6">
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-[#9e1b16]">Address</h3>
                <p className="mt-1.5 text-base font-semibold text-ink sm:text-lg">{shop.name}, {fullAddress(contact)}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a href={telHref(contact.phone)} className="btn btn-primary !rounded-full" data-event="click_call">Call {phoneDisplay(contact.phone)}</a>
                  <a href={mapsLinkFor(contact)} rel="noopener noreferrer" className="btn !rounded-full border-ink/20 bg-white text-ink hover:border-[#9e1b16]" data-event="click_directions">Get directions</a>
                </div>
              </div>
              {/* Opening hours (R5.1), from the same settings as the status above and the footer. Nothing until the owner enters them. */}
              {timetable.length > 0 && (
                <div className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm sm:p-6" data-testid="home-hours">
                  <h3 className="text-xs font-extrabold uppercase tracking-widest text-[#9e1b16]">Opening hours</h3>
                  <dl className="mt-2.5 divide-y divide-ink/10">
                    {timetable.map((r) => (
                      <div key={r.day} className="flex justify-between gap-4 py-2">
                        <dt className="font-bold text-ink">{r.day}</dt>
                        <dd className={r.times === "Closed" ? "text-neutral-500" : "font-medium text-neutral-800"}>{r.times}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2.5 text-sm text-neutral-600">Times are UK time. We may close on bank holidays.</p>
                </div>
              )}
            </div>
            {zoneFacts.length > 0 && (
              <div className="min-w-0 rounded-3xl bg-gradient-to-r from-[#ff9e2c] to-[#f47b20] p-5 text-ink shadow-md sm:p-7 md:col-span-2">
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-ink/80">Areas we deliver to</h3>
                <p className="mt-1 text-lg font-extrabold text-ink">{zoneFacts.map((z) => z.district).join(", ")}</p>
                <PostcodeCheck zones={zoneFacts} />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---- ABOUT (reference two-photo overlapping editorial collage + crimson pill CTA) ------------------ */}
      <section aria-labelledby="about-h" className="bg-[#fbf4ea] pb-10 text-ink sm:pb-14">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid items-center gap-6 rounded-3xl border border-ink/10 bg-white p-5 shadow-sm sm:gap-10 sm:p-10 lg:grid-cols-12">
            {/* On mobile: single photo stacked above text. On lg: two overlapping photos. */}
            <div className="relative lg:col-span-5 lg:pb-10 lg:pr-10">
              <div className="overflow-hidden rounded-2xl border border-ink/10 bg-ink shadow-xl">
                <FoodPicture
                  image={HOME_DEFAULTS.banner}
                  sizes="(min-width: 1024px) 420px, 90vw"
                  imgClassName="aspect-[16/11] w-full object-cover"
                />
              </div>
              {/* Second overlapping photo: only shown on lg+ where there's space */}
              <div className="absolute bottom-0 right-0 hidden w-3/5 overflow-hidden rounded-2xl border-4 border-white bg-ink shadow-2xl lg:block">
                <FoodPicture
                  image={HOME_DEFAULTS.hero}
                  sizes="(min-width: 1024px) 260px, 55vw"
                  imgClassName="aspect-[3/2] w-full object-cover object-right"
                />
              </div>
            </div>
            <div className="lg:col-span-7">
              <h2 id="about-h" className={h2}>About <span className="text-[#9e1b16]">Food Haus</span></h2>
              <p className="mt-4 text-base leading-relaxed text-neutral-700 sm:text-lg">
                Food Haus is a halal burger takeaway on {contact.street} in {contact.locality}. Our burgers use smashed beef patties and crispy fried chicken, and our wings and tenders come in homemade sauces, from sticky Korean to hot honey and peri peri.
              </p>
              <p className="mt-3 text-base leading-relaxed text-neutral-700 sm:text-lg">
                Order for delivery, pop in to collect, or call us on {phoneDisplay(contact.phone)}.
              </p>
              <p className="mt-6">
                <Link
                  href="/about"
                  className="btn !rounded-full border-[#9e1b16] bg-[#9e1b16] !px-6 text-white hover:border-[#7e1511] hover:bg-[#7e1511]"
                >
                  More about us →
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ---- FAQ (clean white editorial accordion cards on warm cream) -------------------------------------- */}
      <section id="faq" aria-labelledby="faq-h" className="bg-[#fbf4ea] pb-14 text-ink sm:pb-16">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="faq-h" className={h2}>Quick <span className="text-[#9e1b16]">answers</span></h2>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:mt-6 sm:gap-3.5 md:grid-cols-2">
            {faqs.map(([q, a]) => (
              <details key={q} className="group min-w-0 rounded-2xl border border-ink/10 bg-white shadow-xs">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold text-ink sm:min-h-[54px] sm:px-5 sm:py-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="text-sm sm:text-base">{q}</span>
                  <span aria-hidden="true" className="shrink-0 text-2xl leading-none text-[#9e1b16] group-open:hidden">+</span>
                  <span aria-hidden="true" className="hidden shrink-0 text-2xl leading-none text-[#9e1b16] group-open:inline">−</span>
                </summary>
                <p className="px-4 pb-4 text-sm text-neutral-700 sm:px-5 sm:text-base">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-5"><Link href="/allergens" className="font-bold text-[#9e1b16] hover:underline">Allergies? Read our allergen information →</Link></p>
        </div>
      </section>
    </main>
  );
}
