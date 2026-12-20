import { describe, expect, it } from "vitest";
import { classifyCategory, pickCheckoutUpsells, type UpsellCatalogItem } from "@/lib/checkout-upsell";

const item = (id: string, name: string, price: number, category: string): UpsellCatalogItem => ({
  id,
  name,
  price,
  category,
  categorySlug: category.toLowerCase().replace(/\s+/g, "-"),
  image: null,
});

const CATALOG: UpsellCatalogItem[] = [
  item("b1", "Classic Burger", 799, "Burgers"),
  item("b2", "Sunset Burger", 899, "Burgers"),
  item("b3", "The CluckerStack", 1199, "Burgers"),
  item("w1", "Hot Honey Wings", 799, "Wings"),
  item("lf1", "Chicken Loaded Fries", 799, "Loaded Fries"),
  item("s1", "Curly Fries", 399, "Sides"),
  item("s2", "Mozzarella Sticks", 399, "Sides"),
  item("s3", "Mac and Cheese Bites", 399, "Sides"),
  item("s4", "Onion Rings", 399, "Sides"),
  item("s5", "Chips", 199, "Sides"),
  item("d1", "Soft drink", 170, "Drinks"),
  item("d2", "Red Bull", 199, "Drinks"),
];

describe("checkout-upsell", () => {
  it("classifies categories cleanly including Loaded Fries and future Desserts", () => {
    expect(classifyCategory("Burgers")).toBe("main");
    expect(classifyCategory("Wings")).toBe("sharer");
    expect(classifyCategory("Tenders")).toBe("sharer");
    expect(classifyCategory("Loaded Fries")).toBe("sharer");
    expect(classifyCategory("Sides")).toBe("side");
    expect(classifyCategory("Drinks")).toBe("drink");
    expect(classifyCategory("Milkshakes")).toBe("drink");
    expect(classifyCategory("Desserts")).toBe("dessert");
    expect(classifyCategory("Cakes & Sweets")).toBe("dessert");
  });

  it("£7.99 Classic Burger cart prioritizes £3.99 sides that unlock £10 delivery plus a drink", () => {
    const picks = pickCheckoutUpsells({
      catalog: CATALOG,
      cartItemIds: ["b1"],
      subtotal: 799,
      minOrder: 1000,
      orderType: "delivery",
      limit: 4,
    });
    expect(picks).toHaveLength(4);
    expect(picks.some((p) => p.id === "b1")).toBe(false);
    // Top picks must include £3.99 sides marked as unlocking delivery
    expect(picks[0].price).toBe(399);
    expect(picks[0].unlocksDelivery).toBe(true);
    expect(picks[0].tag).toBe("Unlocks delivery");
    // Balanced variety includes a drink as well
    expect(picks.some((p) => p.bucket === "drink")).toBe(true);
  });

  it("£8.99 Sunset Burger cart prioritizes under-£2 drinks/chips that unlock £10 delivery", () => {
    const picks = pickCheckoutUpsells({
      catalog: CATALOG,
      cartItemIds: ["b2"],
      subtotal: 899,
      minOrder: 1000,
      orderType: "delivery",
      limit: 4,
    });
    expect(picks).toHaveLength(4);
    expect(picks.some((p) => p.id === "b2")).toBe(false);
    const topThreeIds = picks.slice(0, 3).map((p) => p.id);
    expect(topThreeIds).toContain("s5"); // Chips £1.99
    expect(topThreeIds).toContain("d1"); // Soft drink £1.70
    expect(picks.every((p) => p.unlocksDelivery)).toBe(true);
  });

  it("marks unlocksDelivery false when already over £10 or on Collection", () => {
    const overMin = pickCheckoutUpsells({
      catalog: CATALOG,
      cartItemIds: ["b3"],
      subtotal: 1199,
      minOrder: 1000,
      orderType: "delivery",
      limit: 3,
    });
    expect(overMin).toHaveLength(3);
    expect(overMin.every((p) => !p.unlocksDelivery)).toBe(true);
    expect(overMin.some((p) => p.bucket === "side")).toBe(true);
    expect(overMin.some((p) => p.bucket === "drink")).toBe(true);

    const collection = pickCheckoutUpsells({
      catalog: CATALOG,
      cartItemIds: ["b1"],
      subtotal: 799,
      minOrder: 1000,
      orderType: "collection",
      limit: 3,
    });
    expect(collection.every((p) => !p.unlocksDelivery)).toBe(true);
  });

  it("automatically surfaces future Desserts category when added in Admin", () => {
    const withDessert = [...CATALOG, item("ds1", "Churros", 449, "Desserts")];
    const picks = pickCheckoutUpsells({
      catalog: withDessert,
      cartItemIds: ["b1", "s5", "d1"], // already has main + side + drink
      subtotal: 1168,
      minOrder: 1000,
      orderType: "delivery",
      limit: 3,
    });
    expect(picks.some((p) => p.id === "ds1")).toBe(true);
    expect(picks.find((p) => p.id === "ds1")?.bucket).toBe("dessert");
    expect(picks.some((p) => ["b1", "s5", "d1"].includes(p.id))).toBe(false);
  });
});
