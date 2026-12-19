import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { AddToBasket } from "@/components/basket";
import { BreadcrumbJsonLd, MenuPageJsonLd } from "@/components/json-ld";
import { CategoryOffers } from "@/components/live-offers";
import { ReviewsBadge } from "@/components/reviews";
import { TrackMenuView } from "@/components/track";
import { getMenu } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { claimText, itemClaim } from "@/lib/allergens";
import { getPhotoCloudName } from "@/lib/photos";
import { formatPence, formatPenceExact } from "@/lib/money";
import { getContact } from "@/lib/contact-public";
import { phoneDisplay } from "@/lib/contact-format";

export const metadata: Metadata = pageMetadata({
  title: "Order Halal Burgers Online in Luton",
  description: "The full Food Haus menu: halal smash burgers, wings, wraps, loaded fries and tenders. Order online for delivery or collection in Luton LU4.",
  path: "/menu",
});

export const revalidate = 86400;

// R10.9: menu data ships in the HTML — no spinner on first view.
export default async function MenuPage() {
  const [menu, contact] = await Promise.all([getMenu(), getContact()]);
  const phone = phoneDisplay(contact.phone);
  const photoCloud = getPhotoCloudName();
  let cardIndex = 0;

  return (
    <main>
      <MenuPageJsonLd menu={menu} photoCloud={photoCloud} />
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Menu", path: "/menu" }]} />
      <TrackMenuView />
      <div className="mx-auto max-w-5xl px-4 pt-5 sm:pt-6">
        <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl">Order Halal Burgers Online in Luton</h1>
        <p className="mt-1 text-sm text-muted sm:text-base">Everything is halal. Prices include VAT.</p>
        <div className="mt-2 max-w-xs sm:mt-3"><ReviewsBadge /></div>
      </div>

      {/* Sticky category tabs — pill style with momentum scroll, no JS needed */}
      <nav aria-label="Menu categories" className="sticky top-[57px] z-20 mt-3 border-y border-line bg-ink/95 backdrop-blur sm:mt-4">
        <ul className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-2 sm:px-4">
          {menu.categories.map((c) => (
            <li key={c.slug} className="shrink-0">
              <a href={`#${c.slug}`} className="btn btn-ghost !min-h-[40px] whitespace-nowrap !rounded-full !px-3.5 !py-1.5 text-xs font-bold sm:!min-h-[44px] sm:!px-4 sm:!py-2 sm:text-sm">
                {c.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mx-auto max-w-5xl space-y-8 px-3 py-5 sm:space-y-10 sm:px-4 sm:py-6">
        {menu.categories.map((cat) => (
          <section key={cat.slug} id={cat.slug} aria-labelledby={`${cat.slug}-h`}>
            <h2 id={`${cat.slug}-h`} className="font-display text-2xl text-brand sm:text-3xl">{cat.name}</h2>
            <Suspense fallback={null}>
              <CategoryOffers category={cat.name} />
            </Suspense>
            {menu.optionGroups[cat.name] && (
              <p className="mt-1 text-xs text-muted sm:text-sm">
                {menu.optionGroups[cat.name].name}: add {formatPenceExact(menu.optionGroups[cat.name].options[0].priceChange)}
              </p>
            )}
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 sm:gap-3">
              {cat.items.map((item) => {
                const img = resolveMenuItemImage(item, photoCloud);
                const eager = cardIndex++ < 4;
                return (
                <li key={item.id} className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 transition hover:border-brand/60 sm:gap-3 sm:p-3">
                  {img && (
                    // Compact 4:3 thumbnail — fitted, never stretches card height (R10.5, R10.8)
                    <div className="aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-xl bg-surface-2 sm:w-32">
                      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 WebP or Cloudinary responsive image */}
                      <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 640px) 128px, 96px" alt={img.alt} width={480} height={360} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className="h-full w-full object-cover" />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 self-stretch sm:gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold leading-snug">{item.name}</h3>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-ink sm:px-2.5 sm:text-xs">{formatPence(item.price)}</span>
                    </div>
                    {item.description && (
                      <p className="line-clamp-2 text-[11px] leading-snug text-muted sm:text-xs sm:text-[13px]" title={item.description}>
                        {item.description}
                      </p>
                    )}
                    <div className="mt-auto flex items-end justify-between gap-2 pt-1">
                      <ItemAllergens phone={phone} item={item} options={menu.optionGroups[item.category]?.options ?? []} />
                      <div className="shrink-0">
                        <AddToBasket id={item.id} name={item.name} price={item.price} soldOut={item.soldOut} optionGroup={menu.optionGroups[item.category] ?? null} />
                      </div>
                    </div>
                  </div>
                </li>
                );
              })}
            </ul>
          </section>
        ))}

        <p className="rounded-xl border border-line bg-surface p-4 text-xs text-muted sm:text-sm">
          Food allergies or intolerances? Tell us in the note at checkout or call us before you order.
        </p>
      </div>
    </main>
  );
}

/** The ONLY allergen line on a menu card: whatever lib/allergens.ts says may be claimed, never anything inferred. */
function ItemAllergens({ phone, item, options }: { phone: string; item: { allergens: string[] | null }; options: { allergens: string[] | null }[] }) {
  const { text, ask } = claimText(itemClaim(item.allergens, options.map((o) => o.allergens)), options.length > 0);
  return (
    <p className="min-w-0 text-[11px] leading-tight text-muted" data-allergen-claim={item.allergens === null ? "unknown" : "entered"}>
      {text}
      {ask && <> Call {phone}.</>}
    </p>
  );
}
