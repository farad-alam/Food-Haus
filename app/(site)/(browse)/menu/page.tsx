import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { BreadcrumbJsonLd, MenuPageJsonLd } from "@/components/json-ld";
import { CategoryOffers } from "@/components/live-offers";
import { MenuBrowser, type BrowserCategory } from "@/components/menu-browser";
import { ReviewsBadge } from "@/components/reviews";
import { TrackMenuView } from "@/components/track";
import { getMenu } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { claimText, itemClaim } from "@/lib/allergens";
import { getPhotoCloudName } from "@/lib/photos";
import { formatPenceExact } from "@/lib/money";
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

  const browserCategories: BrowserCategory[] = menu.categories.map((cat) => {
    const group = menu.optionGroups[cat.name] ?? null;
    const optionSummary =
      group && group.options.length > 0
        ? `${group.name}: add ${formatPenceExact(group.options[0].priceChange)}`
        : null;
    const groupOptions = group?.options ?? [];

    return {
      name: cat.name,
      slug: cat.slug,
      optionGroup: group,
      optionSummary,
      items: cat.items.map((item) => {
        const claim = claimText(
          itemClaim(item.allergens, groupOptions.map((o) => o.allergens)),
          groupOptions.length > 0,
        );
        return {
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
          allergenLine: {
            text: claim.text,
            ask: claim.ask,
            known: item.allergens !== null,
          },
        };
      }),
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
        <div className="mt-2 max-w-xs sm:mt-3">
          <Suspense fallback={null}>
            <ReviewsBadge />
          </Suspense>
        </div>
      </div>

      <MenuBrowser categories={browserCategories} phone={phone} categoryOffers={categoryOffers} />
    </main>
  );
}
