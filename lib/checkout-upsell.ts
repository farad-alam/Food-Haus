// Pure checkout upsell & £10 minimum top-up recommendation engine.
// Runs 100% client-side on the cached menu passed from /checkout — zero extra DB queries.

export type UpsellCatalogItem = {
  id: string;
  name: string;
  price: number; // pence
  category: string;
  categorySlug: string;
  image: { src: string; srcSet?: string; alt: string } | null;
};

export type UpsellBucket = "drink" | "side" | "dessert" | "sharer" | "main";

export type UpsellSuggestion = UpsellCatalogItem & {
  bucket: UpsellBucket;
  /** True when adding this single item immediately meets the delivery minimum. */
  unlocksDelivery: boolean;
  /** Short badge text, e.g. "Unlocks delivery", "Popular side", "Add a drink". */
  tag: string;
};

export function classifyCategory(categoryName: string): UpsellBucket {
  const c = categoryName.trim().toLowerCase();
  if (/drink|beverage|shake|smoothie|juice|soda/.test(c)) return "drink";
  if (/dessert|sweet|cake|waffle|churro|ice\s*cream|cookie|brownie/.test(c)) return "dessert";
  if (/side|fries|chip|dip|sauce|extra/.test(c)) {
    // Loaded Fries are hearty sharers/mains (£7.99+), not small £1.99-£3.99 sides
    if (/loaded/.test(c)) return "sharer";
    return "side";
  }
  if (/wing|tender/.test(c)) return "sharer";
  return "main";
}

export type PickUpsellsInput = {
  catalog: UpsellCatalogItem[];
  /** Item ids currently in the customer's cart. */
  cartItemIds: string[];
  /** Order subtotal in pence (before delivery fee). */
  subtotal: number;
  /** Minimum order in pence for delivery (0 when collection or no minimum). */
  minOrder: number;
  orderType: "delivery" | "collection";
  limit?: number;
};

/**
 * Picks up to `limit` (default 4) 1-tap add-on suggestions tailored to:
 * 1. Closing the delivery minimum shortfall in 1 tap (closest price >= shortfall),
 * 2. Filling missing UK takeaway meal components (Side, Drink, Dessert),
 * 3. Avoiding duplicates already in the cart and keeping variety across buckets.
 */
export function pickCheckoutUpsells({
  catalog,
  cartItemIds,
  subtotal,
  minOrder,
  orderType,
  limit = 4,
}: PickUpsellsInput): UpsellSuggestion[] {
  const inCart = new Set(cartItemIds);
  const shortfall = orderType === "delivery" && minOrder > 0 ? Math.max(0, minOrder - subtotal) : 0;

  // Detect which meal components are already in the basket
  const cartBuckets = new Set<UpsellBucket>();
  for (const item of catalog) {
    if (inCart.has(item.id)) cartBuckets.add(classifyCategory(item.category));
  }
  const hasSide = cartBuckets.has("side");
  const hasDrink = cartBuckets.has("drink");
  const hasDessert = cartBuckets.has("dessert");

  const candidates = catalog
    .filter((item) => !inCart.has(item.id))
    .map((item) => {
      const bucket = classifyCategory(item.category);
      const unlocksDelivery = shortfall > 0 && item.price >= shortfall;
      let score = 0;

      // 1. Meal-component affinity (UK burger & wings takeaway habits)
      if (bucket === "side") score += hasSide ? 18 : 48;
      else if (bucket === "drink") score += hasDrink ? 12 : 44;
      else if (bucket === "dessert") score += hasDessert ? 15 : 42;
      else if (bucket === "sharer") score += 14;
      else score += 4;

      // 2. Price-gap matching when under the delivery minimum
      if (shortfall > 0) {
        if (unlocksDelivery) {
          const overshoot = item.price - shortfall;
          if (overshoot <= 250) score += 65; // e.g. £3.99 side for £2.01 gap, or £1.70-£1.99 for £1.01 gap
          else if (overshoot <= 450) score += 48;
          else if (overshoot <= 700) score += 25;
          else score += 5;
        } else if (bucket === "side" || bucket === "drink") {
          score += 28;
        }
      } else {
        // Already at/over minimum (or Collection): prefer affordable quick add-ons (<= £5)
        if (item.price <= 500) score += 24;
        else if (item.price <= 850) score += 8;
        else score -= 12;
      }

      // Slight preference for classic UK pairings by name
      const lower = item.name.toLowerCase();
      if (/chips|curly fries|mozzarella|mac and cheese|soft drink|red bull/.test(lower)) {
        score += 6;
      }

      const tag = unlocksDelivery
        ? "Unlocks delivery"
        : bucket === "drink"
          ? "Add a drink"
          : bucket === "dessert"
            ? "Sweet treat"
            : bucket === "side"
              ? "Popular side"
              : "Popular add-on";

      return { item, bucket, unlocksDelivery, tag, score };
    })
    .sort((a, b) => b.score - a.score || a.item.price - b.item.price);

  const picked: UpsellSuggestion[] = [];
  const usedIds = new Set<string>();
  const bucketCounts = new Map<UpsellBucket, number>();

  const take = (entry: (typeof candidates)[number]) => {
    picked.push({
      ...entry.item,
      bucket: entry.bucket,
      unlocksDelivery: entry.unlocksDelivery,
      tag: entry.tag,
    });
    usedIds.add(entry.item.id);
    bucketCounts.set(entry.bucket, (bucketCounts.get(entry.bucket) ?? 0) + 1);
  };

  // First pass: enforce variety across buckets
  const maxPerBucket: Record<UpsellBucket, number> = {
    side: 2,
    drink: 2,
    dessert: 2,
    sharer: 1,
    main: 1,
  };

  for (const entry of candidates) {
    if (picked.length >= limit) break;
    if (usedIds.has(entry.item.id)) continue;
    const count = bucketCounts.get(entry.bucket) ?? 0;
    if (count >= maxPerBucket[entry.bucket]) continue;
    take(entry);
  }

  // Second pass: fill remaining slots if catalog is small
  for (const entry of candidates) {
    if (picked.length >= limit) break;
    if (usedIds.has(entry.item.id)) continue;
    take(entry);
  }

  return picked;
}
