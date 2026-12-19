export type PriceBucket = "all" | "under5" | "5to8" | "8to10" | "over10";
export type SortOption = "recommended" | "price_asc" | "price_desc";

export type FilterableItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  soldOut: boolean;
  dietaryTags: string[];
};

export type MenuFilterState = {
  query: string;
  category: string;
  price: PriceBucket;
  sort: SortOption;
  dietary: string;
};

export const PRICE_BUCKETS: { key: PriceBucket; label: string }[] = [
  { key: "all", label: "All prices" },
  { key: "under5", label: "Under £5" },
  { key: "5to8", label: "£5 – £8" },
  { key: "8to10", label: "£8 – £10" },
  { key: "over10", label: "£10+" },
];

export const SORT_OPTIONS: { key: SortOption; label: string }[] = [
  { key: "recommended", label: "Recommended" },
  { key: "price_asc", label: "Price: Low to High" },
  { key: "price_desc", label: "Price: High to Low" },
];

export const DEFAULT_FILTER_STATE: MenuFilterState = {
  query: "",
  category: "all",
  price: "all",
  sort: "recommended",
  dietary: "all",
};

const VALID_PRICE_BUCKETS = new Set<PriceBucket>(PRICE_BUCKETS.map((b) => b.key));
const VALID_SORT_OPTIONS = new Set<SortOption>(SORT_OPTIONS.map((o) => o.key));

export function parsePriceBucket(value: string | null | undefined): PriceBucket {
  if (!value) return "all";
  return VALID_PRICE_BUCKETS.has(value as PriceBucket) ? (value as PriceBucket) : "all";
}

export function parseSortOption(value: string | null | undefined): SortOption {
  if (!value) return "recommended";
  return VALID_SORT_OPTIONS.has(value as SortOption) ? (value as SortOption) : "recommended";
}

export function matchesPriceBucket(pricePence: number, bucket: PriceBucket): boolean {
  switch (bucket) {
    case "under5":
      return pricePence < 500;
    case "5to8":
      return pricePence >= 500 && pricePence <= 800;
    case "8to10":
      return pricePence > 800 && pricePence <= 1000;
    case "over10":
      return pricePence > 1000;
    case "all":
    default:
      return true;
  }
}

export function matchesQuery(
  item: Pick<FilterableItem, "name" | "description" | "category">,
  rawQuery: string,
): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/);
  const haystack = `${item.name} ${item.description} ${item.category}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export function filterAndSortItems<T extends FilterableItem>(items: T[], state: MenuFilterState): T[] {
  const filtered = items.filter((item) => {
    if (state.category !== "all" && item.category !== state.category) return false;
    if (state.dietary !== "all" && !item.dietaryTags.includes(state.dietary)) return false;
    if (!matchesPriceBucket(item.price, state.price)) return false;
    if (!matchesQuery(item, state.query)) return false;
    return true;
  });

  if (state.sort === "price_asc") {
    return [...filtered].sort((a, b) => a.price - b.price);
  }
  if (state.sort === "price_desc") {
    return [...filtered].sort((a, b) => b.price - a.price);
  }
  return filtered;
}
