import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildMenu, rowsToMenu, seedRows, slugify } from "@/lib/menu-model";
import { MENU_ITEM_PHOTO_SLUGS, resolveMenuItemImage } from "@/lib/menu-photos";
import { isLocalPhotoId, isStoredPhotoKey, localPhotoUrl } from "@/lib/photos/keys";
import { VELVET_CAKES, VELVET_MILKSHAKES } from "@/lib/velvet-menu";

describe("menu item images and fallback resolution", () => {
  it("provides a built-in WebP file for every seeded menu item and all seeded popular items", () => {
    const menu = buildMenu();
    const items = menu.categories.flatMap((c) => c.items);
    expect(items.length).toBeGreaterThanOrEqual(38);
    expect(menu.popular.map((i) => i.name)).toEqual([
      "Classic Burger",
      "Sunset Burger",
      "Thai Sweet Chilli Wings",
      "Sticky Korean Wings",
      "House Beef Wrap",
      "Beef Loaded Fries",
      "Sweet Chilli Tenders",
      "Mozzarella Sticks",
      "Curly Fries",
    ]);

    for (const item of items) {
      expect(MENU_ITEM_PHOTO_SLUGS.has(item.slug)).toBe(true);
      const file = path.join(process.cwd(), "public", "menu", `${item.slug}.webp`);
      expect(existsSync(file), `missing ${file}`).toBe(true);
    }
  });

  it("includes all 11 client top-selling products in menu.popular once milkshakes are loaded", () => {
    const base = seedRows();
    const fullMenu = rowsToMenu({
      ...base,
      categories: [...base.categories, { name: "Drinks", slug: "drinks", sortOrder: 7, visible: true }],
      items: [
        ...base.items,
        ...VELVET_MILKSHAKES.map((s, idx) => ({
          category: "Drinks",
          name: s.name,
          description: s.description,
          price: s.price,
          allergens: null,
          dietaryTags: [],
          soldOut: false,
          visible: true,
          sortOrder: idx + 1,
        })),
      ],
    });
    expect(fullMenu.popular.map((i) => i.name)).toEqual([
      "Classic Burger",
      "Sunset Burger",
      "Thai Sweet Chilli Wings",
      "Sticky Korean Wings",
      "House Beef Wrap",
      "Beef Loaded Fries",
      "Sweet Chilli Tenders",
      "Mozzarella Sticks",
      "Curly Fries",
      "Oreo Milkshake",
      "Luxurious Ferrero Rocher Shake",
    ]);
  });

  it("validates local DB photo keys strictly and rejects malformed values", () => {
    expect(isLocalPhotoId("local/0123456789abcdef")).toBe(true);
    expect(localPhotoUrl("local/0123456789abcdef")).toBe("/api/photos/0123456789abcdef");
    expect(isStoredPhotoKey("local/0123456789abcdef")).toBe(true);
    expect(isStoredPhotoKey("food-haus/menu/0123456789abcdef")).toBe(true);

    for (const bad of ["", "local/XYZ", "local/0123456789abcde", "../../etc/passwd", "local/0123456789abcdef/../x"]) {
      expect(isLocalPhotoId(bad)).toBe(false);
      expect(isStoredPhotoKey(bad)).toBe(false);
      expect(localPhotoUrl(bad)).toBe("");
    }
  });

  it("prioritises uploaded Cloudinary or local DB photos over built-in photos", () => {
    const base = { slug: "classic-burger", name: "Classic Burger" };
    expect(resolveMenuItemImage({ ...base, photo: null }, null)).toEqual({
      src: "/menu/classic-burger.webp",
      alt: "Classic Burger",
      source: "builtin",
    });

    const local = resolveMenuItemImage({ ...base, photo: { key: "local/0123456789abcdef", alt: "Custom burger" } }, null);
    expect(local).toEqual({ src: "/api/photos/0123456789abcdef", alt: "Custom burger", source: "local" });

    const cloud = resolveMenuItemImage(
      { ...base, photo: { key: "food-haus/menu/0123456789abcdef", alt: "Cloud burger" } },
      "demo-cloud",
    );
    expect(cloud?.source).toBe("cloudinary");
    expect(cloud?.src).toContain("res.cloudinary.com/demo-cloud/");

    expect(resolveMenuItemImage({ slug: "custom-new-item", name: "Custom", photo: null }, null)).toBeNull();
  });

  it("maps every Velvet Desserts cake and milkshake to an existing WebP file and checks House Special pricing", () => {
    expect(VELVET_CAKES).toHaveLength(9);
    expect(VELVET_MILKSHAKES).toHaveLength(42);

    const houseSpecials = VELVET_MILKSHAKES.filter((s) => s.group === "house_special");
    expect(houseSpecials).toHaveLength(9);
    for (const s of houseSpecials) {
      expect(s.price).toBe(699); // £6.99 Regular
      expect(s.largeExtra).toBe(100); // £7.99 Large
    }

    for (const entry of [...VELVET_CAKES, ...VELVET_MILKSHAKES]) {
      const slug = slugify(entry.name);
      const resolved = resolveMenuItemImage({ slug, name: entry.name, photo: null }, null);
      expect(resolved, `missing mapping for ${slug}`).not.toBeNull();
      expect(resolved!.source).toBe("builtin");
      const file = path.join(process.cwd(), "public", resolved!.src.replace(/^\//, ""));
      expect(existsSync(file), `missing ${file}`).toBe(true);
    }
  });
});
