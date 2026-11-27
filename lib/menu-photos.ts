import { isLocalPhotoId, isPublicId, localPhotoUrl, photoSrcSet, photoUrl } from "./photos/keys";

// Built-in 4:3 WebP food photography in `public/menu/<slug>.webp` for all seeded
// menu items + starter drinks. Any photo uploaded in Admin -> Menu (either
// Cloudinary or built-in DB storage) automatically overrides these defaults.

export const MENU_ITEM_PHOTO_SLUGS = new Set([
  "classic-burger",
  "fino-burger",
  "sunset-burger",
  "bane-beef-burger",
  "cheese-burger",
  "peri-peri-fried-chicken-burger",
  "the-cluckerstack",
  "mother-clucker-burger",
  "the-bullstack",
  "foodhaus-special-burger",
  "thai-sweet-chilli-wings",
  "bbq-wings",
  "peri-peri-wings",
  "sticky-korean-wings",
  "hot-chilli-wings",
  "hot-honey-wings",
  "peri-mayo-wings",
  "bbq-beef-wrap",
  "house-beef-wrap",
  "peri-peri-chicken-wrap",
  "crispy-chicken-wrap",
  "beef-loaded-fries",
  "chicken-loaded-fries",
  "chilli-chicken-loaded-fries",
  "haus-special-loaded-fries",
  "peri-mayo-tenders",
  "peri-peri-tenders",
  "sticky-korean-tenders",
  "bbq-tenders",
  "hot-chilli-tenders",
  "sweet-chilli-tenders",
  "hot-honey-tenders",
  "curly-fries",
  "mac-and-cheese-bites",
  "onion-rings",
  "mozzarella-sticks",
  "chili-and-cheese-nuggets",
  "chips",
  "soft-drink",
  "red-bull",
]);

export type ResolvedItemImage = {
  src: string;
  srcSet?: string;
  alt: string;
  source: "cloudinary" | "local" | "builtin";
};

export function resolveMenuItemImage(
  item: { slug: string; name: string; photo: { key: string; alt: string } | null },
  cloud: string | null | undefined,
): ResolvedItemImage | null {
  if (item.photo) {
    if (isPublicId(item.photo.key) && cloud) {
      const src = photoUrl(cloud, item.photo.key, 400);
      if (src) {
        return {
          src,
          srcSet: photoSrcSet(cloud, item.photo.key),
          alt: item.photo.alt,
          source: "cloudinary",
        };
      }
    }
    if (isLocalPhotoId(item.photo.key)) {
      const src = localPhotoUrl(item.photo.key);
      if (src) {
        return {
          src,
          alt: item.photo.alt,
          source: "local",
        };
      }
    }
  }
  if (MENU_ITEM_PHOTO_SLUGS.has(item.slug)) {
    return {
      src: `/menu/${item.slug}.webp`,
      alt: item.name,
      source: "builtin",
    };
  }
  return null;
}
