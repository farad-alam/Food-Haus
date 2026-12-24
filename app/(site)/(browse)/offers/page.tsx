import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { LoadingSpinner } from "@/components/loading-ui";
import { OfferCards } from "@/components/live-offers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Burger Deals & Offers in Luton",
  description: "Discover today's Food Haus deals, Buy 1 Get 1 Free offers and promo codes on halal burgers, wings and loaded fries for delivery or collection in Luton.",
  path: "/offers",
});

// Live from the offers table (R9.8): only offers the owner chose to show, and only while they are running.
export default function OffersPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Offers", path: "/offers" }]} />
      <h1 className="font-display text-5xl">Burger Deals & Offers in Luton</h1>
      <Suspense fallback={<LoadingSpinner label="Loading current offers…" />}>
        <OfferCards />
      </Suspense>
    </main>
  );
}
