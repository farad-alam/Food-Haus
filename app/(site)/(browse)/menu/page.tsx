import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { BreadcrumbJsonLd, MenuPageJsonLd } from "@/components/json-ld";
import { CategoryOffers } from "@/components/live-offers";
import { MenuBrowser, type BrowserCategory } from "@/components/menu-browser";
import { ReviewsBadge } from "@/components/reviews";
import { TrackMenuView } from "@/components/track";
import { getMenu, optionGroupForItem } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { getPhotoCloudName } from "@/lib/photos";
import { formatDeliveryRangeSplit } from "@/lib/delivery-time";
import { formatPenceExact } from "@/lib/money";
import { getContact } from "@/lib/contact-public";
import { phoneDisplay, telHref } from "@/lib/contact-format";
import { getLiveZones } from "@/lib/zones-public";

export const metadata: Metadata = pageMetadata({
  title: "Order Halal Burgers Online in Luton",
  description: "The full Food Haus menu: halal smash burgers, wings, wraps, loaded fries and tenders. Order online for delivery or collection in Luton LU4.",
  path: "/menu",
});

export const dynamic = "force-dynamic";

// R10.9: menu data ships in the HTML — no spinner on first view.
export default async function MenuPage() {
  const [menu, contact, zones] = await Promise.all([getMenu(), getContact(), getLiveZones().catch(() => [])]);
  const phone = phoneDisplay(contact.phone);
  const deliveryInfo = formatDeliveryRangeSplit(zones.map((z) => z.estimatedMinutes));
  const photoCloud = getPhotoCloudName();
  let cardIndex = 0;

  const browserCategories: BrowserCategory[] = menu.categories.map((cat) => {
    const group = menu.optionGroups[cat.name] ?? null;
    const optionSummary =
      group && group.options.length > 0
        ? `${group.name}: add ${formatPenceExact(group.options[0].priceChange)}`
        : null;

    return {
      name: cat.name,
      slug: cat.slug,
      optionGroup: group,
      optionSummary,
      items: cat.items.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        categorySlug: cat.slug,
        soldOut: item.soldOut,
        dietaryTags: item.dietaryTags,
        image: resolveMenuItemImage(item, photoCloud),
        eager: cardIndex++ < 4,
        optionGroup: optionGroupForItem(menu, item),
      })),
    };
  });

  const categoryOffers: Record<string, React.ReactNode> = {};
  for (const cat of menu.categories) {
    categoryOffers[cat.slug] = (
      <Suspense fallback={null}>
        <CategoryOffers category={cat.name} />
      </Suspense>
    );
  }

  return (
    <main>
      <MenuPageJsonLd menu={menu} photoCloud={photoCloud} />
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Menu", path: "/menu" }]} />
      <TrackMenuView />
      <div className="mx-auto max-w-5xl px-4 pt-5 sm:pt-6">
        <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl">Order Halal Burgers Online in Luton</h1>
        <p className="mt-1 text-sm text-muted sm:text-base">Everything is halal. Prices include VAT.</p>
        <p className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-brand/30 bg-brand/10 px-3 py-1.5 text-xs font-semibold text-text sm:text-sm">
          <span className="font-extrabold text-brand">Delivery time:</span>
          <span>{deliveryInfo ? `${deliveryInfo.split} (${deliveryInfo.total} total)` : "~20 min prep + ~20 min delivery (~40 min total)"}</span>
        </p>
        <p className="mt-1 text-xs text-muted sm:text-sm">
          Allergies or intolerances?{" "}
          <Link href="/allergens" className="font-bold text-brand underline underline-offset-2">
            View our allergen information
          </Link>
          , add a note at checkout, or call{" "}
          <a href={telHref(contact.phone)} className="font-bold text-text underline underline-offset-2">
            {phone}
          </a>
          .
        </p>
        <div className="mt-2 max-w-xs sm:mt-3">
          <Suspense fallback={null}>
            <ReviewsBadge />
          </Suspense>
        </div>
      </div>

      <MenuBrowser categories={browserCategories} categoryOffers={categoryOffers} />
    </main>
  );
}
