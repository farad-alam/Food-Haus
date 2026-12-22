import type { Contact } from "@/lib/contact-format";
import { mapsLinkFor } from "@/lib/contact-format";
import { GOOGLE_MAPS_PROFILE_URL } from "@/lib/featurable-reviews";
import type { HoursRow } from "@/lib/hours";
import type { Menu } from "@/lib/menu";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { shop, SITE_URL } from "@/lib/shop";

// R11.2: Restaurant structured data built from the same shop settings and
// menu data as the pages, so nothing ever disagrees. Opening hours and geo
// are added only once the owner has confirmed them — never invented.

function escapeJson(json: string): string {
  // Prevent </script> breakout from any string in the data.
  return json.replace(/</g, "\\u003c");
}

function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeJson(JSON.stringify(data)) }} />;
}

const DAY_URL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hm = (t: string) => t.slice(0, 5); // "HH:MM:SS" -> "HH:MM"

/** schema.org opening hours from the hours the owner entered in Settings. Empty (so left out) until they have entered some. */
export function openingHoursSpec(hours: HoursRow[]) {
  return hours
    .filter((h) => h.weekday >= 0 && h.weekday <= 6)
    .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAY_URL[h.weekday]}`, opens: hm(h.opensAt), closes: hm(h.closesAt) }));
}

function toAbsoluteUrl(src: string): string {
  return src.startsWith("http://") || src.startsWith("https://") ? src : `${SITE_URL}${src.startsWith("/") ? src : `/${src}`}`;
}

function buildMenuSchema(menu: Menu, photoCloud?: string | null) {
  return {
    "@type": "Menu",
    "@id": `${SITE_URL}/menu#menu`,
    name: `${shop.name} Menu`,
    url: `${SITE_URL}/menu`,
    hasMenuSection: menu.categories.map((c) => ({
      "@type": "MenuSection",
      name: c.name,
      hasMenuItem: c.items.map((i) => {
        const img = resolveMenuItemImage(i, photoCloud);
        return {
          "@type": "MenuItem",
          name: i.name,
          ...(i.description ? { description: i.description } : {}),
          ...(img ? { image: toAbsoluteUrl(img.src) } : {}),
          suitableForDiet: shop.halal ? "https://schema.org/HalalDiet" : undefined,
          offers: {
            "@type": "Offer",
            price: (i.price / 100).toFixed(2),
            priceCurrency: shop.currency,
            availability: i.soldOut ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
          },
        };
      }),
    })),
  };
}

// Verified Royal Mail / OS coordinates for 314-318 Selbourne Road, Luton LU4 8NU.
const SHOP_GEO = { "@type": "GeoCoordinates", latitude: 51.8973, longitude: -0.4461 } as const;

export function RestaurantJsonLd({
  menu,
  hours = [],
  contact,
  areas = [],
  photoCloud,
  rating,
}: {
  menu: Menu;
  hours?: HoursRow[];
  contact: Contact;
  areas?: string[];
  photoCloud?: string | null;
  rating?: { averageRating: number; totalReviewCount: number } | null;
}) {
  const spec = openingHoursSpec(hours);
  const isLutonShop = contact.postcode.trim().toUpperCase().startsWith("LU4");
  const hasValidRating =
    rating &&
    Number.isFinite(rating.averageRating) &&
    rating.averageRating >= 1 &&
    rating.averageRating <= 5 &&
    Number.isInteger(rating.totalReviewCount) &&
    rating.totalReviewCount > 0;

  const data = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    "@id": `${SITE_URL}/#restaurant`,
    name: shop.name,
    url: SITE_URL,
    image: [`${SITE_URL}/images/hero-bg.webp`, `${SITE_URL}/share.png`],
    logo: `${SITE_URL}/logo-156.webp`,
    telephone: contact.phone,
    ...(contact.email ? { email: contact.email } : {}),
    priceRange: "££",
    paymentAccepted: "Cash, Credit Card, Debit Card",
    currenciesAccepted: shop.currency,
    acceptsReservations: false,
    servesCuisine: ["Burgers", "Fried chicken", "Halal"],
    hasMap: isLutonShop ? GOOGLE_MAPS_PROFILE_URL : mapsLinkFor(contact),
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.street,
      addressLocality: contact.locality,
      postalCode: contact.postcode,
      addressCountry: shop.country,
    },
    ...(isLutonShop ? { geo: SHOP_GEO } : {}),
    ...(hasValidRating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(rating.averageRating.toFixed(1)),
            reviewCount: rating.totalReviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(areas.length ? { areaServed: areas.map((d) => ({ "@type": "PostalAddress", postalCode: d, addressLocality: contact.locality, addressCountry: shop.country })) } : {}),
    ...(spec.length ? { openingHoursSpecification: spec } : {}),
    hasMenu: buildMenuSchema(menu, photoCloud),
    potentialAction: {
      "@type": "OrderAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/menu`, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
      deliveryMethod: ["http://purl.org/goodrelations/v1#DeliveryModeOwnFleet", "http://purl.org/goodrelations/v1#DeliveryModePickUp"],
    },
    sameAs: [shop.tiktok, GOOGLE_MAPS_PROFILE_URL],
  };
  return <JsonLd data={data} />;
}

/** FAQPage structured data built from the exact Q&As rendered on the page. */
export function FaqJsonLd({ faqs }: { faqs: readonly [string, string][] }) {
  if (faqs.length === 0) return null;
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: {
        "@type": "Answer",
        text: answer,
      },
    })),
  };
  return <JsonLd data={data} />;
}

/** Menu structured data for /menu. */
export function MenuPageJsonLd({ menu, photoCloud }: { menu: Menu; photoCloud?: string | null }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        ...buildMenuSchema(menu, photoCloud),
      }}
    />
  );
}

/** BreadcrumbList structured data for inner pages. */
export function BreadcrumbJsonLd({ items }: { items: { name: string; path: string }[] }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${SITE_URL}${item.path === "/" ? "" : item.path}`,
    })),
  };
  return <JsonLd data={data} />;
}
