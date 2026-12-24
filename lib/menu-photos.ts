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
  // Velvet Desserts — Cakes
  "vanilla-cheesecake",
  "oreo-cheesecake",
  "ferrero-cheesecake",
  "lotus-biscoff-cheesecake",
  "white-chocolate-cheesecake",
  "red-velvet-sponge-cake",
  "american-fudge-sponge-cake",
  "flake-cheesecake",
  "terry-s-chocolate-orange-cheesecake",
]);

/** Maps milkshake slugs to shared studio photography assets in `public/menu/`. */
export const MENU_ITEM_PHOTO_MAP: Record<string, string> = {
  // Chocolate Orange (3)
  "sunset-orange-shake": "/menu/shake-choc-orange.webp",
  "terry-s-chocolate-orange-milkshake": "/menu/shake-choc-orange.webp",
  "jaffa-cake-milkshake": "/menu/shake-choc-orange.webp",
  // Dark Chocolate, Hazelnut, Brownie, Oreo, Coffee, Kinder & Classic (22)
  "luxurious-ferrero-rocher-shake": "/menu/shake-ferrero.webp",
  "nutty-madagascar-shake": "/menu/shake-ferrero.webp",
  "ferrero-rocher-milkshake": "/menu/shake-ferrero.webp",
  "nutella-milkshake": "/menu/shake-ferrero.webp",
  "yummy-oreo-shake": "/menu/shake-ferrero.webp",
  "oreo-milkshake": "/menu/shake-ferrero.webp",
  "demon-brownie-shake": "/menu/shake-ferrero.webp",
  "chocolate-fudge-milkshake": "/menu/shake-ferrero.webp",
  "brownie-milkshake": "/menu/shake-ferrero.webp",
  "chocolate-protein-shake": "/menu/shake-ferrero.webp",
  "coffee-twist-shake": "/menu/shake-ferrero.webp",
  "dairy-milk-milkshake": "/menu/shake-ferrero.webp",
  "flake-milkshake": "/menu/shake-ferrero.webp",
  "kitkat-milkshake": "/menu/shake-ferrero.webp",
  "maltesers-milkshake": "/menu/shake-ferrero.webp",
  "creme-egg-milkshake": "/menu/shake-ferrero.webp",
  "bounty-milkshake": "/menu/shake-ferrero.webp",
  "kinder-milkshake": "/menu/shake-ferrero.webp",
  "aero-mint-milkshake": "/menu/shake-ferrero.webp",
  "snickers-milkshake": "/menu/shake-ferrero.webp",
  "reese-s-cup-milkshake": "/menu/shake-ferrero.webp",
  "red-velvet-milkshake": "/menu/shake-ferrero.webp",
  // Caramel, Biscoff, Cheesecake, Vanilla, Peanut/Banana & Fruity (17)
  "caramel-delight-shake": "/menu/shake-caramel.webp",
  "cadbury-caramel-milkshake": "/menu/shake-caramel.webp",
  "caramel-shortbread-milkshake": "/menu/shake-caramel.webp",
  "daim-milkshake": "/menu/shake-caramel.webp",
  "crunchie-milkshake": "/menu/shake-caramel.webp",
  "lotus-biscoff-milkshake": "/menu/shake-caramel.webp",
  "cheesecake-milkshake": "/menu/shake-caramel.webp",
  "vanilla-protein-shake": "/menu/shake-caramel.webp",
  "milkybar-milkshake": "/menu/shake-caramel.webp",
  "muscle-up-shake": "/menu/shake-caramel.webp",
  "banana-milkshake": "/menu/shake-caramel.webp",
  "peanut-butter-milkshake": "/menu/shake-caramel.webp",
  "mango-milkshake": "/menu/shake-caramel.webp",
  "strawberry-triple-shake": "/menu/shake-caramel.webp",
  "strawberry-milkshake": "/menu/shake-caramel.webp",
  "strawberry-protein-shake": "/menu/shake-caramel.webp",
  "jammie-dodger-milkshake": "/menu/shake-caramel.webp",
};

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
  const mapped = MENU_ITEM_PHOTO_MAP[item.slug];
  if (mapped) {
    return {
      src: mapped,
      alt: item.name,
      source: "builtin",
    };
  }
  return null;
}
