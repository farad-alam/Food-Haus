import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CheckoutForm } from "@/components/checkout-form";
import { PageSkeleton } from "@/components/loading-ui";
import type { UpsellCatalogItem } from "@/lib/checkout-upsell";
import { getMenu, optionGroupForItem } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { getPhotoCloudName } from "@/lib/photos";
import { getLiveZones } from "@/lib/zones-public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const [zones, menu] = await Promise.all([
    getLiveZones().catch(() => []),
    getMenu().catch(() => null),
  ]);
  const zoneList = zones.map((z) => ({
    district: z.district,
    fee: z.fee,
    minOrder: z.minOrder,
    estimatedMinutes: z.estimatedMinutes,
  }));

  const photoCloud = getPhotoCloudName();
  const upsellCatalog: UpsellCatalogItem[] = [];
  if (menu) {
    for (const cat of menu.categories) {
      if (menu.optionGroups[cat.name]?.required) continue;
      for (const item of cat.items) {
        if (item.soldOut || !item.visible) continue;
        if (optionGroupForItem(menu, item)?.required) continue;
        const resolved = resolveMenuItemImage(item, photoCloud);
        upsellCatalog.push({
          id: item.id,
          name: item.name,
          price: item.price,
          category: item.category,
          categorySlug: cat.slug,
          image: resolved ? { src: resolved.src, srcSet: resolved.srcSet, alt: resolved.alt } : null,
        });
      }
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <Link href="/menu" className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-brand no-underline hover:underline">
            ← Back to menu
          </Link>
          <h1 className="mt-1 font-display text-3xl leading-none sm:text-4xl">Checkout</h1>
        </div>

        {/* Familiar e-commerce 3-step progress pill */}
        <ol aria-label="Order steps" className="flex items-center gap-2 text-xs font-bold">
          <li className="flex items-center gap-1.5 text-muted">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">✓</span>
            <span className="hidden sm:inline">Cart</span>
          </li>
          <li aria-hidden="true" className="text-line">/</li>
          <li className="flex items-center gap-1.5 text-brand" aria-current="step">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-black">2</span>
            <span>Checkout</span>
          </li>
          <li aria-hidden="true" className="text-line">/</li>
          <li className="flex items-center gap-1.5 text-muted">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface">3</span>
            <span className="hidden sm:inline">Track</span>
          </li>
        </ol>
      </div>

      {/* useSearchParams (payment-cancelled notice) needs a Suspense boundary */}
      <Suspense fallback={<PageSkeleton label="Loading your cart…" />}>
        <CheckoutForm zones={zoneList} upsellCatalog={upsellCatalog} />
      </Suspense>
    </main>
  );
}
