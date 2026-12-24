import { cachedKv } from "@/lib/local-cache";
import { asc, eq } from "drizzle-orm";
import { category, offer } from "@/db/schema";
import { getDb } from "@/lib/db/client";
import type { Db } from "@/lib/db/client";
import { getPhotoCloudName } from "@/lib/photos";
import { bannerUrl, isLocalPhotoId, isPublicId, localPhotoUrl } from "@/lib/photos/keys";
import { offerStatus, type OfferChannel, type OfferFacts, type OfferType } from "./offers";

// Offers shown on the public site (home page, /offers, menu). Only offers the
// owner marked "show on website". The cache holds the RAW list (tag "offers",
// expired instantly by every admin save); whether an offer is live right now is
// decided at request time, so an offer that ends or starts never lingers or
// appears early because of a cached page.

export type PublicOffer = {
  id: number;
  name: string;
  type: OfferType;
  value: number | null;
  categoryName: string | null;
  channel: OfferChannel;
  code: string | null;
  minSpend: number;
  startsAt: string | null; // ISO: cache entries must be plain data
  endsAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  imageUrl: string;
  hasCustomImage: boolean;
};

const CATEGORY_OFFER_FALLBACK: Record<string, string> = {
  burgers: "/menu/classic-burger.webp",
  wings: "/menu/hot-honey-wings.webp",
  wraps: "/menu/crispy-chicken-wrap.webp",
  "loaded fries": "/menu/chicken-loaded-fries.webp",
  tenders: "/menu/peri-peri-tenders.webp",
  sides: "/menu/mozzarella-sticks.webp",
  drinks: "/menu/soft-drink.webp",
  desserts: "/menu/red-velvet-sponge-cake.webp",
};

export function resolveOfferImageUrl(
  imageKey: string | null | undefined,
  categoryName: string | null | undefined,
  photoCloud: string | null | undefined,
): { imageUrl: string; hasCustomImage: boolean } {
  if (imageKey) {
    if (isLocalPhotoId(imageKey)) {
      const url = localPhotoUrl(imageKey);
      if (url) return { imageUrl: url, hasCustomImage: true };
    }
    if (isPublicId(imageKey) && photoCloud) {
      const url = bannerUrl(photoCloud, imageKey, 1200);
      if (url) return { imageUrl: url, hasCustomImage: true };
    }
  }
  const key = (categoryName ?? "").trim().toLowerCase();
  return {
    imageUrl: CATEGORY_OFFER_FALLBACK[key] ?? "/images/hero-bg.webp",
    hasCustomImage: false,
  };
}

export async function loadPublicOffers(db: Db): Promise<PublicOffer[]> {
  const [rows, cats] = await db.batch([
    db.select().from(offer).where(eq(offer.showOnSite, true)).orderBy(asc(offer.id)),
    db.select({ id: category.id, name: category.name }).from(category),
  ]);
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const photoCloud = getPhotoCloudName();
  return rows.map((o) => {
    const categoryName = o.appliesToCategoryId ? (names.get(o.appliesToCategoryId) ?? null) : null;
    const { imageUrl, hasCustomImage } = resolveOfferImageUrl(o.imageKey, categoryName, photoCloud);
    return {
      id: o.id,
      name: o.name,
      type: o.type,
      value: o.value,
      categoryName,
      channel: o.channel,
      code: o.code,
      minSpend: o.minSpend,
      startsAt: o.startsAt?.toISOString() ?? null,
      endsAt: o.endsAt?.toISOString() ?? null,
      usageLimit: o.usageLimit,
      usedCount: o.usedCount,
      imageUrl,
      hasCustomImage,
    };
  });
}

export async function getPublicOffers(): Promise<PublicOffer[]> {
  return cachedKv("offers:public", () => loadPublicOffers(getDb())); // 24 h KV; admin saves clear it (lib/menu-cache.ts)
}

export const toFacts = (o: PublicOffer): OfferFacts => ({
  type: o.type,
  value: o.value,
  categoryName: o.categoryName,
  channel: o.channel,
  code: o.code,
  minSpend: o.minSpend,
  startsAt: o.startsAt ? new Date(o.startsAt) : null,
  endsAt: o.endsAt ? new Date(o.endsAt) : null,
  usageLimit: o.usageLimit,
  usedCount: o.usedCount,
});

/** Offers customers could use right now (not scheduled, not ended, not used up). */
export function liveOffers(offers: PublicOffer[], now: Date): PublicOffer[] {
  return offers.filter((o) => offerStatus(toFacts(o), now) === "active");
}
