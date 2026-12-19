import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTER_STATE,
  filterAndSortItems,
  matchesPriceBucket,
  matchesQuery,
  parsePriceBucket,
  parseSortOption,
  type FilterableItem,
} from "@/lib/menu-filter";

const ITEMS: FilterableItem[] = [
  {
    id: "1",
    name: "Classic Burger",
    description: "Double smashed beef patty with cheese",
    price: 799,
    category: "Burgers",
    soldOut: false,
    dietaryTags: [],
  },
  {
    id: "2",
    name: "The CluckerStack",
    description: "3 fried chicken breasts with melted cheese",
    price: 1199,
    category: "Burgers",
    soldOut: false,
    dietaryTags: [],
  },
  {
    id: "3",
    name: "Hot Honey Wings",
    description: "5 pcs crispy chicken wings in spicy honey glaze",
    price: 799,
    category: "Wings",
    soldOut: false,
    dietaryTags: ["spicy"],
  },
  {
    id: "4",
    name: "Sunset Burger",
    description: "Halloumi cheese and chilli jam",
    price: 899,
    category: "Burgers",
    soldOut: false,
    dietaryTags: ["spicy"],
  },
  {
    id: "5",
    name: "Chips",
    description: "",
    price: 199,
    category: "Sides",
    soldOut: false,
    dietaryTags: ["vegetarian"],
  },
  {
    id: "6",
    name: "Soft drink",
    description: "Choose from our drinks fridge",
    price: 170,
    category: "Drinks",
    soldOut: false,
    dietaryTags: [],
  },
];

describe("menu-filter", () => {
  it("matches price buckets on exact boundaries", () => {
    expect(matchesPriceBucket(499, "under5")).toBe(true);
    expect(matchesPriceBucket(500, "under5")).toBe(false);
    expect(matchesPriceBucket(500, "5to8")).toBe(true);
    expect(matchesPriceBucket(800, "5to8")).toBe(true);
    expect(matchesPriceBucket(801, "5to8")).toBe(false);
    expect(matchesPriceBucket(801, "8to10")).toBe(true);
    expect(matchesPriceBucket(1000, "8to10")).toBe(true);
    expect(matchesPriceBucket(1001, "8to10")).toBe(false);
    expect(matchesPriceBucket(1001, "over10")).toBe(true);
    expect(matchesPriceBucket(0, "all")).toBe(true);
  });

  it("parses valid and invalid URL filter params safely", () => {
    expect(parsePriceBucket("5to8")).toBe("5to8");
    expect(parsePriceBucket("invalid")).toBe("all");
    expect(parsePriceBucket(null)).toBe("all");
    expect(parseSortOption("price_asc")).toBe("price_asc");
    expect(parseSortOption("price_desc")).toBe("price_desc");
    expect(parseSortOption("bogus")).toBe("recommended");
    expect(parseSortOption(undefined)).toBe("recommended");
  });

  it("matches multi-token search across name, description, and category", () => {
    expect(matchesQuery(ITEMS[0], "classic")).toBe(true);
    expect(matchesQuery(ITEMS[0], "beef cheese")).toBe(true);
    expect(matchesQuery(ITEMS[2], "wings honey")).toBe(true);
    expect(matchesQuery(ITEMS[2], "wings beef")).toBe(false);
    expect(matchesQuery(ITEMS[4], "   ")).toBe(true);
  });

  it("filters by query, category, price, and dietary tag", () => {
    expect(
      filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, query: "burger" }).map((i) => i.id),
    ).toEqual(["1", "2", "4"]);

    expect(
      filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, category: "Wings" }).map((i) => i.id),
    ).toEqual(["3"]);

    expect(
      filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, price: "under5" }).map((i) => i.id),
    ).toEqual(["5", "6"]);

    expect(
      filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, dietary: "spicy" }).map((i) => i.id),
    ).toEqual(["3", "4"]);

    expect(
      filterAndSortItems(ITEMS, {
        ...DEFAULT_FILTER_STATE,
        query: "halloumi",
        price: "8to10",
        category: "Burgers",
      }).map((i) => i.id),
    ).toEqual(["4"]);
  });

  it("sorts ascending and descending by price without mutating original order", () => {
    const asc = filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, sort: "price_asc" });
    expect(asc.map((i) => i.price)).toEqual([170, 199, 799, 799, 899, 1199]);

    const desc = filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, sort: "price_desc" });
    expect(desc.map((i) => i.price)).toEqual([1199, 899, 799, 799, 199, 170]);

    const rec = filterAndSortItems(ITEMS, DEFAULT_FILTER_STATE);
    expect(rec.map((i) => i.id)).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("returns empty array when no items match", () => {
    expect(
      filterAndSortItems(ITEMS, { ...DEFAULT_FILTER_STATE, query: "pizza", price: "over10" }),
    ).toEqual([]);
  });
});
