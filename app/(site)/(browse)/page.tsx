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
import { photoSrcSet, photoUrl, squareSrcSet, squareUrl } from "@/lib/photos/keys";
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

  // Hero picture (R5.1, R10.5): the image uploaded in Settings (Home page images, hero), else the built-in
  // one. It is the page's largest element, so it is preloaded; AVIF-only preload is safe (a browser that cannot
  // use AVIF ignores a preload whose type it does not support and falls back to the <picture> sources).
  const heroBg = photoCloud && home.hero ? home.hero : null;
  const HERO_SIZES = "(min-width: 768px) 600px, 100vw";
  if (heroBg) preload(squareUrl(photoCloud, heroBg.key, 800), { as: "image", imageSrcSet: squareSrcSet(photoCloud, heroBg.key), imageSizes: HERO_SIZES, fetchPriority: "high" });
  else preload(`${HOME_DEFAULTS.hero.base}-1024.avif`, { as: "image", type: "image/avif", imageSrcSet: HOME_DEFAULTS.hero.widths.map((w) => `${HOME_DEFAULTS.hero.base}-${w}.avif ${w}w`).join(", "), imageSizes: HERO_SIZES, fetchPriority: "high" });

  /** The hero picture at one of its two placements (right-hand layer / phone strip). Decorative: the headline says everything. */
  const heroImg = (className: string) =>
    heroBg ? (
      // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
      <img src={squareUrl(photoCloud, heroBg.key, 800)} srcSet={squareSrcSet(photoCloud, heroBg.key)} sizes={HERO_SIZES} alt="" width={1024} height={1024} loading="eager" fetchPriority="high" decoding="async" className={className} />
    ) : (
      <FoodPicture image={HOME_DEFAULTS.hero} sizes={HERO_SIZES} loading="eager" fetchPriority="high" imgClassName={className} />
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

  const tile = "flex min-w-0 items-center gap-3 rounded-xl border border-ink/30 bg-ink px-3.5 py-3 text-text";
  const tileLabel = "block text-[11px] uppercase tracking-widest text-muted";
  const h2 = "font-display text-4xl leading-none sm:text-5xl";

  return (
    <main className="-mb-24 bg-ink">
      <RestaurantJsonLd menu={menu} hours={hours} contact={contact} />

      {/* ---- HERO (dark edge to edge: CSS glow, the burger anchored right at full hero height, text left) --- */}
      <section className="hero-bg relative overflow-hidden bg-ink">
        {/* Tablet and up: the square picture sits at the right at the hero's full height (so a ~600 px hero shows
            it at ~1.7x pixel density), its left edge masked away so there is no visible box. */}
        <div aria-hidden="true" className="hero-mask-top absolute bottom-0 right-4 hidden h-[440px] w-[440px] md:block lg:inset-y-0 lg:h-full lg:w-auto lg:aspect-square lg:right-[clamp(1rem,6vw,8rem)]">
          {heroImg("hero-mask h-full w-full object-cover")}
        </div>
        {/* Wash under the text: solid ink on the left so the words keep AA contrast over the glow or the burger. */}
        <div aria-hidden="true" className="absolute inset-0 hidden bg-gradient-to-r from-ink from-30% via-ink/70 via-50% to-transparent md:block" />
        <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-8 sm:pt-12 md:flex md:min-h-[520px] md:items-center md:pb-14 lg:min-h-[600px]">
          <div className="md:max-w-sm lg:max-w-xl">
            <p className="inline-block rounded-full bg-mustard px-3 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-ink">100% Halal · Luton</p>
            <h1 className="mt-4 font-display text-5xl leading-[1.02] sm:text-7xl">
              Smash burgers, wings &amp; <span className="text-mustard">loaded fries</span> in Luton
            </h1>
            <p className="mt-4 max-w-md text-lg text-text/85">Freshly cooked and delivered, or ready to collect from {contact.street}. Order direct from the shop.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/menu" className="btn btn-primary">Order now</Link>
              <a href="#categories" className="btn border-mustard text-mustard hover:bg-mustard/10">View menu</a>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm text-muted">
              <li className="flex items-center gap-2"><MiniIcon kind="scooter" className="h-5 w-5 text-brand" /> Delivery &amp; collection</li>
              <li className="flex items-center gap-2"><MiniIcon kind="pay" className="h-5 w-5 text-brand" /> Card or cash</li>
              <li className="flex items-center gap-2"><MiniIcon kind="menu" className="h-5 w-5 text-brand" /> No account needed</li>
            </ul>
          </div>
        </div>
        {/* On phones the text comes first, then the picture below it, fading in from the top; no box edge. */}
        <div aria-hidden="true" className="relative -mt-2 md:hidden">
          {heroImg("hero-mask-phone aspect-[5/4] w-full object-cover object-[right_55%]")}
        </div>
        <Suspense fallback={null}>
          <OfferBadge />
        </Suspense>
      </section>

      {/* ---- AT A GLANCE (real status, zones and contact) ------------------------------------------------ */}
      <section aria-label="At a glance" className="border-y-4 border-ketchup bg-mustard">
        <ul className="mx-auto flex max-w-6xl snap-x gap-3 overflow-x-auto px-4 py-4 md:grid md:grid-cols-5 md:overflow-visible">
          <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
            <MiniIcon kind="menu" className="h-6 w-6 shrink-0 text-mustard" />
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
            <MiniIcon kind="scooter" className="h-6 w-6 shrink-0 text-mustard" />
            <div><small className={tileLabel}>Ways to order</small><b className="block text-sm leading-tight">Delivery or collection</b></div>
          </li>
          <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
            <MiniIcon kind="pay" className="h-6 w-6 shrink-0 text-mustard" />
            <div><small className={tileLabel}>{minOrder ? "Minimum delivery order" : "Pay your way"}</small><b className="block text-sm leading-tight">{minOrder ?? "Card or cash"}</b></div>
          </li>
          {deliveryTime && (
            <li className={`${tile} w-[78%] shrink-0 snap-start md:w-auto`}>
              <MiniIcon kind="scooter" className="h-6 w-6 shrink-0 text-mustard" />
              <div><small className={tileLabel}>Delivery time</small><b className="block text-sm leading-tight">{deliveryTime}</b></div>
            </li>
          )}
          <li className="w-[78%] shrink-0 snap-start md:w-auto">
            <a href={telHref(contact.phone)} className={`${tile} h-full hover:border-brand`} data-event="click_call">
              <MiniIcon kind="menu" className="h-6 w-6 shrink-0 text-mustard" />
              <div><small className={tileLabel}>Tap to call</small><b className="block text-sm leading-tight">{phoneDisplay(contact.phone)}</b></div>
            </a>
          </li>
        </ul>
      </section>

      {/* ---- CATEGORIES ---------------------------------------------------------------------------------- */}
      <section id="categories" aria-labelledby="categories-h" className="bg-cream text-ink">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="categories-h" className={h2}>Choose your <span className="text-ketchup">favourite</span></h2>
          <ul className="mt-6 flex gap-5 overflow-x-auto pb-3 sm:grid sm:grid-cols-4 sm:overflow-visible lg:grid-cols-7">
            {menu.categories.map((cat) => {
              const img = photoCloud ? home.categories[cat.slug] : undefined;
              const fallback = HOME_DEFAULTS.categories[cat.slug];
              return (
                <li key={cat.slug} className="w-28 shrink-0 text-center sm:w-auto">
                  <Link href={`/menu#${cat.slug}`} className="group block no-underline">
                    <span className="mx-auto block h-24 w-24 overflow-hidden rounded-full border-4 border-white bg-ink shadow-md transition group-hover:border-ketchup motion-safe:group-hover:-translate-y-1 sm:h-28 sm:w-28">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already sized by Cloudinary transformations
                        <img src={photoUrl(photoCloud, img, 400)} alt="" width={200} height={150} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      ) : fallback ? (
                        <FoodPicture image={fallback} sizes="112px" imgClassName="h-full w-full object-cover" />
                      ) : (
                        <CategoryArt slug={cat.slug} className="h-full w-full bg-surface-2 p-2" />
                      )}
                    </span>
                    <span className="mt-2 block text-sm font-extrabold text-ink">{cat.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ---- OFFERS (live) --------------------------------------------------------------------------------- */}
      <section aria-labelledby="offers-h" className="bg-ketchup text-cream">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="offers-h" className={h2}>Hot <span className="text-mustard">offers</span></h2>
          <div className="mt-6 min-h-[11rem]">
            <Suspense fallback={null}>
              <HomeOfferCards />
            </Suspense>
          </div>
        </div>
      </section>

      {/* ---- POPULAR ---------------------------------------------------------------------------------------- */}
      <section aria-labelledby="popular" className="bg-butter text-ink">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="popular" className={h2}>Most <span className="text-ketchup">popular</span></h2>
            <Link href="/menu" className="font-extrabold text-ketchup hover:underline">View full menu →</Link>
          </div>
          <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {menu.popular.map((item) => {
              const slug = slugOf.get(item.category) ?? "";
              return (
                <li key={item.id} className="flex min-w-0 gap-3.5 rounded-2xl border border-[#ecd28a] bg-white p-3 text-ink shadow-sm transition hover:border-ketchup">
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
                      <span className="whitespace-nowrap font-extrabold text-ketchup">{formatPence(item.price)}</span>
                    </div>
                    <p className="line-clamp-2 text-[13px] leading-snug text-ink/70">{item.description}</p>
                    {item.dietaryTags.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {item.dietaryTags.map((t) => <li key={t} className="rounded-full border border-ink/25 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-ink/80">{tagLabel.get(t) ?? t}</li>)}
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
            <Link href="/menu" className="btn border-ink text-ink hover:bg-ink/5">View full menu</Link>
            <Link href="/allergens" className="font-extrabold text-ketchup hover:underline">Allergen info →</Link>
          </p>
        </div>
      </section>

      {/* ---- HOW ORDERING WORKS ----------------------------------------------------------------------------- */}
      <section aria-labelledby="how-h" className="bg-mustard text-ink">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="how-h" className={h2}>How it <span className="text-ketchup">works</span></h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {(
              [
                ["menu", "Pick your food", "Browse the menu and add to your basket. No account needed."],
                ["scooter", "Delivery or collection", "Enter your postcode to see your delivery fee before you go on."],
                ["pay", "Pay your way", "Card, bank or cash on delivery."],
              ] as const
            ).map(([icon, title, text], n) => (
              <li key={icon} className="relative rounded-2xl border border-ink/10 bg-cream p-5 pt-6 shadow-sm">
                <span aria-hidden="true" className="absolute -top-4 left-5 flex h-9 w-9 items-center justify-center rounded-full bg-ketchup font-display text-xl text-white shadow">{n + 1}</span>
                <MiniIcon kind={icon} className="h-8 w-8 text-ketchup" />
                <h3 className="mt-2 font-display text-2xl">{title}</h3>
                <p className="mt-1 text-ink/75">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---- GOOGLE REVIEWS: renders nothing until configured; loads Google only after first paint --------- */}
      <section id="reviews" className="bg-ink">
        <div className="mx-auto max-w-6xl px-4 py-12 empty:hidden">
          <ReviewsBlock />
        </div>
      </section>

      {/* ---- ABOUT ------------------------------------------------------------------------------------------ */}
      <section aria-labelledby="about-h" className="bg-cherry text-cream">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div>
            <h2 id="about-h" className={h2}>About <span className="text-mustard">Food Haus</span></h2>
            <p className="mt-4 max-w-3xl text-lg text-cream/90">Food Haus is a halal burger takeaway on {contact.street} in {contact.locality}. Our burgers use smashed beef patties and crispy fried chicken, and our wings and tenders come in homemade sauces, from sticky Korean to hot honey and peri peri.</p>
            <p className="mt-3 max-w-3xl text-lg text-cream/90">Order for delivery, pop in to collect, or call us on {phoneDisplay(contact.phone)}.</p>
            <p className="mt-5"><Link href="/about" className="btn btn-primary">More about us</Link></p>
          </div>
        </div>
      </section>

      {/* ---- FIND US + HOURS + DELIVERY AREA ---------------------------------------------------------------- */}
      <section aria-labelledby="find" className="bg-cream text-ink">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="find" className={h2}>Find us &amp; <span className="text-ketchup">delivery area</span></h2>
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
              <div className="rounded-2xl border border-line bg-surface p-5 text-text">
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber">Address</h3>
                <p className="mt-1 text-lg">{shop.name}, {fullAddress(contact)}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a href={telHref(contact.phone)} className="btn btn-primary" data-event="click_call">Call {phoneDisplay(contact.phone)}</a>
                  <a href={mapsLinkFor(contact)} rel="noopener noreferrer" className="btn btn-ghost" data-event="click_directions">Get directions</a>
                </div>
              </div>
              {/* Opening hours (R5.1), from the same settings as the status above and the footer. Nothing until the owner enters them. */}
              {timetable.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-5 text-text" data-testid="home-hours">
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
              <div className="min-w-0 rounded-2xl border border-line bg-surface p-5 text-text md:col-span-2">
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber">Areas we deliver to</h3>
                <p className="mt-1">{zoneFacts.map((z) => z.district).join(", ")}</p>
                <PostcodeCheck zones={zoneFacts} />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---- FAQ (plain answers; nothing here needs JavaScript) ---------------------------------------------- */}
      <section id="faq" aria-labelledby="faq-h" className="bg-butter text-ink">
        <div className="mx-auto max-w-6xl px-4 pb-36 pt-12">
          <h2 id="faq-h" className={h2}>Quick <span className="text-ketchup">answers</span></h2>
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
            {faqs.map(([q, a]) => (
              <details key={q} className="group min-w-0 rounded-xl border border-[#ecd28a] bg-white">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden="true" className="text-2xl leading-none text-ketchup group-open:hidden">+</span>
                  <span aria-hidden="true" className="hidden text-2xl leading-none text-ketchup group-open:inline">−</span>
                </summary>
                <p className="px-5 pb-4 text-ink/80">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4"><Link href="/allergens" className="font-extrabold text-ketchup hover:underline">Allergies? Read our allergen information →</Link></p>
        </div>
      </section>
    </main>
  );
}
