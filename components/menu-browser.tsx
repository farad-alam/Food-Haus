"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddToBasket } from "@/components/basket";
import { DIETARY_TAGS } from "@/lib/menu-constants";
import {
  DEFAULT_FILTER_STATE,
  PRICE_BUCKETS,
  SORT_OPTIONS,
  filterAndSortItems,
  parsePriceBucket,
  parseSortOption,
  type MenuFilterState,
  type PriceBucket,
  type SortOption,
} from "@/lib/menu-filter";
import type { ResolvedItemImage } from "@/lib/menu-photos";
import { formatPence } from "@/lib/money";
import type { PickerGroup } from "@/lib/option-select";

export type BrowserMenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  categorySlug: string;
  soldOut: boolean;
  dietaryTags: string[];
  image: ResolvedItemImage | null;
  eager: boolean;
  allergenLine: {
    text: string;
    ask: boolean;
    known: boolean;
  };
};

export type BrowserCategory = {
  name: string;
  slug: string;
  optionGroup: PickerGroup | null;
  optionSummary: string | null;
  items: BrowserMenuItem[];
};

type UrlInitPayload = {
  state: MenuFilterState;
  openFilters: boolean;
  focusSearch: boolean;
};

function MenuUrlSync({
  categorySlugs,
  dietaryKeys,
  onSync,
}: {
  categorySlugs: Set<string>;
  dietaryKeys: Set<string>;
  onSync: (payload: UrlInitPayload) => void;
}) {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  const appliedKey = useRef<string | null>(null);

  useEffect(() => {
    if (appliedKey.current === key) return;
    appliedKey.current = key;

    const q = searchParams.get("q") ?? "";
    const catParam = searchParams.get("cat") ?? "";
    const category = categorySlugs.has(catParam) ? catParam : "all";
    const price = parsePriceBucket(searchParams.get("price"));
    const sort = parseSortOption(searchParams.get("sort"));
    const dietaryParam = searchParams.get("dietary") ?? "";
    const dietary = dietaryKeys.has(dietaryParam) ? dietaryParam : "all";
    const openFilters = searchParams.get("filter") === "open";
    const focusSearch = searchParams.get("focus") === "search";

    onSync({
      state: { query: q, category, price, sort, dietary },
      openFilters,
      focusSearch,
    });
  }, [key, searchParams, categorySlugs, dietaryKeys, onSync]);

  return null;
}

function SearchIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function SlidersIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="9" cy="6" r="2" className="fill-surface" />
      <circle cx="15" cy="12" r="2" className="fill-surface" />
      <circle cx="10" cy="18" r="2" className="fill-surface" />
    </svg>
  );
}

export function MenuBrowser({
  categories,
  phone,
  categoryOffers,
}: {
  categories: BrowserCategory[];
  phone: string;
  categoryOffers: Record<string, React.ReactNode>;
}) {
  const [filters, setFilters] = useState<MenuFilterState>(DEFAULT_FILTER_STATE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hydratedFromUrl, setHydratedFromUrl] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const categoryBySlug = useMemo(() => {
    const map = new Map<string, BrowserCategory>();
    for (const c of categories) map.set(c.slug, c);
    return map;
  }, [categories]);

  const categorySlugs = useMemo(() => new Set(categories.map((c) => c.slug)), [categories]);

  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);

  const availableDietaryTags = useMemo(() => {
    const present = new Set<string>();
    for (const item of allItems) {
      for (const tag of item.dietaryTags) present.add(tag);
    }
    return DIETARY_TAGS.filter((t) => present.has(t.key));
  }, [allItems]);

  const dietaryKeys = useMemo(
    () => new Set<string>(availableDietaryTags.map((t) => t.key)),
    [availableDietaryTags],
  );

  const handleUrlSync = useCallback((payload: UrlInitPayload) => {
    setFilters(payload.state);
    if (payload.openFilters) setFiltersOpen(true);
    setHydratedFromUrl(true);
    if (payload.focusSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, []);

  // Keep URL shareable without triggering a server round-trip
  useEffect(() => {
    if (!hydratedFromUrl || typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.category !== "all") params.set("cat", filters.category);
    if (filters.price !== "all") params.set("price", filters.price);
    if (filters.sort !== "recommended") params.set("sort", filters.sort);
    if (filters.dietary !== "all") params.set("dietary", filters.dietary);
    const qs = params.toString();
    const target = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (target !== current) {
      window.history.replaceState(null, "", target);
    }
  }, [filters, hydratedFromUrl]);

  const selectedCategoryName =
    filters.category === "all" ? "all" : (categoryBySlug.get(filters.category)?.name ?? "all");

  const matchedItems = useMemo(
    () =>
      filterAndSortItems(allItems, {
        ...filters,
        category: selectedCategoryName,
      }),
    [allItems, filters, selectedCategoryName],
  );

  // Per-category counts using current search + price + dietary filters (ignoring selected category)
  const countsByCategorySlug = useMemo(() => {
    const base = filterAndSortItems(allItems, {
      ...filters,
      category: "all",
      sort: "recommended",
    });
    const counts = new Map<string, number>();
    for (const c of categories) counts.set(c.slug, 0);
    for (const item of base) {
      counts.set(item.categorySlug, (counts.get(item.categorySlug) ?? 0) + 1);
    }
    return { total: base.length, counts };
  }, [allItems, categories, filters]);

  const hasNonCategoryFilter =
    filters.query.trim().length > 0 || filters.price !== "all" || filters.dietary !== "all";
  const hasAnyFilter =
    hasNonCategoryFilter || filters.category !== "all" || filters.sort !== "recommended";
  const mobileBadgeCount =
    (filters.price !== "all" ? 1 : 0) +
    (filters.sort !== "recommended" ? 1 : 0) +
    (filters.dietary !== "all" ? 1 : 0);

  const resetFilters = () => setFilters(DEFAULT_FILTER_STATE);

  const groupedMatches = useMemo(() => {
    const map = new Map<string, BrowserMenuItem[]>();
    for (const item of matchedItems) {
      const list = map.get(item.categorySlug);
      if (list) list.push(item);
      else map.set(item.categorySlug, [item]);
    }
    return categories
      .map((cat) => ({ cat, items: map.get(cat.slug) ?? [] }))
      .filter((entry) => entry.items.length > 0);
  }, [categories, matchedItems]);

  const renderCard = (item: BrowserMenuItem, optionGroup: PickerGroup | null, showCategory: boolean) => (
    <li
      key={item.id}
      className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 transition hover:border-brand/60 sm:gap-3 sm:p-3"
    >
      {item.image && (
        <div className="aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-xl bg-surface-2 sm:w-32">
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 WebP or Cloudinary responsive image */}
          <img
            src={item.image.src}
            srcSet={item.image.srcSet}
            sizes="(min-width: 640px) 128px, 96px"
            alt={item.image.alt}
            width={480}
            height={360}
            loading={item.eager ? "eager" : "lazy"}
            fetchPriority={item.eager ? "high" : undefined}
            decoding="async"
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 self-stretch sm:gap-1">
        {showCategory && (
          <p className="text-[10px] font-bold uppercase tracking-wider text-brand">{item.category}</p>
        )}
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold leading-snug">{item.name}</h3>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-ink sm:px-2.5 sm:text-xs">
            {formatPence(item.price)}
          </span>
        </div>
        {item.description && (
          <p
            className="line-clamp-2 text-[11px] leading-snug text-muted sm:text-xs sm:text-[13px]"
            title={item.description}
          >
            {item.description}
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <p
            className="min-w-0 text-[11px] leading-tight text-muted"
            data-allergen-claim={item.allergenLine.known ? "entered" : "unknown"}
          >
            {item.allergenLine.text}
            {item.allergenLine.ask && <> Call {phone}.</>}
          </p>
          <div className="shrink-0">
            <AddToBasket
              id={item.id}
              name={item.name}
              price={item.price}
              soldOut={item.soldOut}
              optionGroup={optionGroup}
            />
          </div>
        </div>
      </div>
    </li>
  );

  return (
    <>
      <Suspense fallback={null}>
        <MenuUrlSync
          categorySlugs={categorySlugs}
          dietaryKeys={dietaryKeys}
          onSync={handleUrlSync}
        />
      </Suspense>

      {/* Sticky search, filter & category toolbar */}
      <div className="sticky top-[57px] z-20 mt-3 border-y border-line bg-ink/95 backdrop-blur sm:mt-4">
        <div className="mx-auto max-w-5xl space-y-2.5 px-3 py-2.5 sm:px-4 sm:py-3">
          {/* Row 1: Search input + mobile filter button + desktop sort */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                ref={searchInputRef}
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="Search burgers, wings, loaded fries…"
                aria-label="Search menu items"
                className="h-11 w-full rounded-full border border-white/15 bg-surface pl-10 pr-10 text-sm text-text placeholder:text-muted transition focus:border-brand focus:outline-none"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, query: "" }))}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-xs font-bold text-muted transition hover:bg-surface-2 hover:text-text"
                >
                  ✕
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-controls="menu-filter-controls"
              className={`relative inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition sm:hidden ${
                filtersOpen || mobileBadgeCount > 0
                  ? "border-brand bg-brand/15 text-brand"
                  : "border-white/15 bg-surface text-text hover:border-brand"
              }`}
            >
              <SlidersIcon className="h-4 w-4" />
              <span>Filter</span>
              {mobileBadgeCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-extrabold text-black">
                  {mobileBadgeCount}
                </span>
              )}
            </button>

            <label className="hidden shrink-0 items-center gap-2 text-xs font-bold text-muted sm:flex">
              <span className="sr-only">Sort menu</span>
              <select
                value={filters.sort}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, sort: e.target.value as SortOption }))
                }
                aria-label="Sort menu items"
                className="h-11 rounded-full border border-white/15 bg-surface px-4 text-sm font-semibold text-text transition focus:border-brand focus:outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 2: Price buckets, mobile sort & optional dietary tags */}
          <div
            id="menu-filter-controls"
            className={`${filtersOpen ? "block" : "hidden"} space-y-2.5 sm:block`}
          >
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                Price:
              </span>
              {PRICE_BUCKETS.map((bucket) => {
                const active = filters.price === bucket.key;
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, price: bucket.key as PriceBucket }))
                    }
                    className={`min-h-[38px] whitespace-nowrap rounded-full border px-3 text-xs font-bold transition sm:min-h-[36px] sm:px-3.5 ${
                      active
                        ? "border-brand bg-brand text-black"
                        : "border-white/15 bg-surface text-neutral-200 hover:border-brand/70 hover:text-white"
                    }`}
                  >
                    {bucket.label}
                  </button>
                );
              })}

              {availableDietaryTags.length > 0 && (
                <>
                  <span className="ml-2 mr-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    Tag:
                  </span>
                  <button
                    type="button"
                    aria-pressed={filters.dietary === "all"}
                    onClick={() => setFilters((prev) => ({ ...prev, dietary: "all" }))}
                    className={`min-h-[38px] whitespace-nowrap rounded-full border px-3 text-xs font-bold transition sm:min-h-[36px] sm:px-3.5 ${
                      filters.dietary === "all"
                        ? "border-brand bg-brand text-black"
                        : "border-white/15 bg-surface text-neutral-200 hover:border-brand/70 hover:text-white"
                    }`}
                  >
                    All
                  </button>
                  {availableDietaryTags.map((tag) => {
                    const active = filters.dietary === tag.key;
                    return (
                      <button
                        key={tag.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilters((prev) => ({ ...prev, dietary: tag.key }))}
                        className={`min-h-[38px] whitespace-nowrap rounded-full border px-3 text-xs font-bold transition sm:min-h-[36px] sm:px-3.5 ${
                          active
                            ? "border-brand bg-brand text-black"
                            : "border-white/15 bg-surface text-neutral-200 hover:border-brand/70 hover:text-white"
                        }`}
                      >
                        {tag.label}
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            <div className="flex items-center gap-2 sm:hidden">
              <label htmlFor="mobile-menu-sort" className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Sort:
              </label>
              <select
                id="mobile-menu-sort"
                value={filters.sort}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, sort: e.target.value as SortOption }))
                }
                className="h-10 flex-1 rounded-full border border-white/15 bg-surface px-3.5 text-sm font-semibold text-text focus:border-brand focus:outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Category pills */}
          <nav aria-label="Menu categories">
            <ul className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-2">
              <li className="shrink-0">
                <button
                  type="button"
                  aria-pressed={filters.category === "all"}
                  onClick={() => setFilters((prev) => ({ ...prev, category: "all" }))}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-bold transition sm:min-h-[42px] sm:px-4 sm:text-sm ${
                    filters.category === "all"
                      ? "border-brand bg-brand text-black"
                      : "border-white/15 bg-surface text-text hover:border-brand/70"
                  }`}
                >
                  <span>All</span>
                  {hasNonCategoryFilter && (
                    <span className={`text-[11px] ${filters.category === "all" ? "text-black/75" : "text-muted"}`}>
                      ({countsByCategorySlug.total})
                    </span>
                  )}
                </button>
              </li>
              {categories.map((cat) => {
                const active = filters.category === cat.slug;
                const count = countsByCategorySlug.counts.get(cat.slug) ?? 0;
                return (
                  <li key={cat.slug} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilters((prev) => ({ ...prev, category: cat.slug }))}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-bold transition sm:min-h-[42px] sm:px-4 sm:text-sm ${
                        active
                          ? "border-brand bg-brand text-black"
                          : "border-white/15 bg-surface text-text hover:border-brand/70"
                      }`}
                    >
                      <span>{cat.name}</span>
                      {hasNonCategoryFilter && (
                        <span className={`text-[11px] ${active ? "text-black/75" : "text-muted"}`}>
                          ({count})
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>

      {/* Results area */}
      <div className="mx-auto max-w-5xl space-y-8 px-3 py-5 sm:space-y-10 sm:px-4 sm:py-6">
        {hasAnyFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs sm:text-sm">
            <p className="font-medium text-neutral-200" role="status" aria-live="polite">
              Showing <strong className="text-brand">{matchedItems.length}</strong> of {allItems.length} items
              {filters.query.trim() && (
                <>
                  {" "}for <strong className="text-white">&ldquo;{filters.query.trim()}&rdquo;</strong>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[34px] rounded-full border border-white/15 px-3 text-xs font-bold text-brand transition hover:border-brand hover:bg-brand/10"
            >
              Clear all
            </button>
          </div>
        )}

        {matchedItems.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface px-6 py-12 text-center">
            <p className="font-display text-2xl text-text sm:text-3xl">No matching items</p>
            <p className="mt-2 text-sm text-muted">
              Try a different search term, price range, or category.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="btn btn-primary mt-5 !min-h-[44px] !rounded-full px-6 text-sm"
            >
              Reset filters
            </button>
          </div>
        ) : filters.sort === "recommended" ? (
          groupedMatches.map(({ cat, items }) => (
            <section key={cat.slug} id={cat.slug} aria-labelledby={`${cat.slug}-h`}>
              <h2 id={`${cat.slug}-h`} className="font-display text-2xl text-brand sm:text-3xl">
                {cat.name}
              </h2>
              {categoryOffers[cat.slug]}
              {cat.optionSummary && (
                <p className="mt-1 text-xs text-muted sm:text-sm">{cat.optionSummary}</p>
              )}
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 sm:gap-3">
                {items.map((item) => renderCard(item, cat.optionGroup, false))}
              </ul>
            </section>
          ))
        ) : (
          <section aria-label="Filtered menu items">
            <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
              {matchedItems.map((item) => {
                const cat = categoryBySlug.get(item.categorySlug);
                return renderCard(item, cat?.optionGroup ?? null, true);
              })}
            </ul>
          </section>
        )}

        <p className="rounded-xl border border-line bg-surface p-4 text-xs text-muted sm:text-sm">
          Food allergies or intolerances? Tell us in the note at checkout or call us before you order.
        </p>
      </div>
    </>
  );
}
