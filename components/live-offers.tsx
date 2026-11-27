import { getPublicOffers, liveOffers } from "@/lib/offers-public";
import {
  CategoryOffersClient,
  HomeOfferCardsClient,
  OfferBadgeClient,
  OfferBandClient,
  OfferCardsClient,
  OfferStripClient,
} from "./live-offers-client";

// Live offers for the public pages (R9.8). Loaded during static/ISR render (no
// `connection()`) so every page stays statically/ISR cacheable at the edge, while
// the client wrapper re-checks the clock on mount so expiring offers disappear promptly.

async function loadOffers() {
  const allOffers = await getPublicOffers();
  const initialActive = liveOffers(allOffers, new Date());
  return { allOffers, initialActive };
}

export async function OfferStrip() {
  const { allOffers, initialActive } = await loadOffers();
  return <OfferStripClient allOffers={allOffers} initialActive={initialActive} />;
}

export async function CategoryOffers({ category }: { category: string }) {
  const { allOffers, initialActive } = await loadOffers();
  return <CategoryOffersClient category={category} allOffers={allOffers} initialActive={initialActive} />;
}

export async function OfferCards() {
  const { allOffers, initialActive } = await loadOffers();
  return <OfferCardsClient allOffers={allOffers} initialActive={initialActive} />;
}

export async function OfferBand() {
  const { allOffers, initialActive } = await loadOffers();
  return <OfferBandClient allOffers={allOffers} initialActive={initialActive} />;
}

export async function HomeOfferCards() {
  const { allOffers, initialActive } = await loadOffers();
  return <HomeOfferCardsClient allOffers={allOffers} initialActive={initialActive} />;
}

export async function OfferBadge() {
  const { allOffers, initialActive } = await loadOffers();
  return <OfferBadgeClient allOffers={allOffers} initialActive={initialActive} />;
}
