import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { AddToBasket } from "@/components/basket";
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

// R10.9: menu data ships in the HTML — no spinner on first view.
export default async function MenuPage() {
  const menu = await getMenu();
  const phone = phoneDisplay((await getContact()).phone);
  const photoCloud = getPhotoCloudName();

  return (
    <main>
      <TrackMenuView />
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <h1 className="font-display text-4xl sm:text-5xl">Order Halal Burgers Online in Luton</h1>
        <p className="mt-1 text-muted">Everything is halal. Prices include VAT.</p>
        <div className="mt-3 max-w-xs"><ReviewsBadge /></div>
      </div>

      {/* Sticky category tabs — plain anchor links, no JavaScript needed */}
      <nav aria-label="Menu categories" className="sticky top-[57px] z-20 mt-4 border-y border-line bg-ink/95 backdrop-blur">
        <ul className="mx-auto flex max-w-5xl gap-2 overflow-x-auto px-4 py-2">
          {menu.categories.map((c) => (
            <li key={c.slug}>
              <a href={`#${c.slug}`} className="btn btn-ghost !min-h-[44px] whitespace-nowrap !px-4 !py-2 text-sm">
                {c.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-6">
        {menu.categories.map((cat) => (
          <section key={cat.slug} id={cat.slug} aria-labelledby={`${cat.slug}-h`}>
            <h2 id={`${cat.slug}-h`} className="font-display text-3xl text-brand">{cat.name}</h2>
            <Suspense fallback={null}>
              <CategoryOffers category={cat.name} />
            </Suspense>
            {menu.optionGroups[cat.name] && (
              <p className="mt-1 text-sm text-muted">
                {menu.optionGroups[cat.name].name}: add {formatPenceExact(menu.optionGroups[cat.name].options[0].priceChange)}
              </p>
            )}
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {cat.items.map((item) => {
                const img = resolveMenuItemImage(item, photoCloud);
                return (
                <li key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:border-brand/60">
                  {img && (
                    // Photo on top of the card. Fixed 4:3 box with explicit size: nothing moves when it arrives (R10.5, R10.8).
                    // eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 WebP or Cloudinary responsive image
                    <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 640px) 320px, 90vw" alt={img.alt} width={400} height={300} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-surface-2 object-cover" />
                  )}
                  <div className="flex grow flex-col gap-1 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-bold">{item.name}</h3>
                      <span className="whitespace-nowrap rounded-full bg-brand px-2.5 py-0.5 font-bold text-ink">{formatPence(item.price)}</span>
                    </div>
                    {item.description && <p className="mt-1 text-sm text-muted">{item.description}</p>}
                    <ItemAllergens phone={phone} item={item} options={menu.optionGroups[item.category]?.options ?? []} />
                    <div className="mt-auto flex justify-end pt-2">
                      <AddToBasket id={item.id} name={item.name} price={item.price} soldOut={item.soldOut} optionGroup={menu.optionGroups[item.category] ?? null} />
                    </div>
                  </div>
                </li>
                );
              })}
            </ul>
          </section>
        ))}

        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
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
    <p className="mt-2 text-xs text-muted" data-allergen-claim={item.allergens === null ? "unknown" : "entered"}>
      {text}
      {ask && <> Call {phone}.</>}
    </p>
  );
}
