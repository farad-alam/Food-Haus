"use client";

import { useMemo, useState } from "react";
import { useBasket } from "@/components/basket";
import { pickCheckoutUpsells, type UpsellCatalogItem } from "@/lib/checkout-upsell";
import { formatPence, formatPenceExact } from "@/lib/money";

export function CheckoutUpsell({
  catalog,
  subtotal,
  minOrder,
  orderType,
  onSwitchToCollection,
  variant = "summary",
}: {
  catalog: UpsellCatalogItem[];
  subtotal: number;
  minOrder: number;
  orderType: "delivery" | "collection";
  onSwitchToCollection: () => void;
  /** "banner" renders the prominent mobile top card when under minimum; "summary" lives inside Order Summary. */
  variant?: "banner" | "summary";
}) {
  const { lines, add } = useBasket();
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const shortfall = orderType === "delivery" && minOrder > 0 ? Math.max(0, minOrder - subtotal) : 0;
  const underMin = shortfall > 0;
  const pct = minOrder > 0 ? Math.min(100, Math.round((subtotal / minOrder) * 100)) : 100;

  const suggestions = useMemo(
    () =>
      pickCheckoutUpsells({
        catalog,
        cartItemIds: lines.map((l) => l.id),
        subtotal,
        minOrder,
        orderType,
        limit: underMin ? 4 : 3,
      }),
    [catalog, lines, subtotal, minOrder, orderType, underMin],
  );

  if (variant === "banner" && !underMin) return null;
  if (suggestions.length === 0 && !underMin) return null;

  function quickAdd(item: UpsellCatalogItem) {
    add({ id: item.id, name: item.name, price: item.price });
    setJustAddedId(item.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === item.id ? null : curr));
    }, 1200);
  }

  // On mobile, under-minimum progress & quick add-ons render via the top "banner" variant;
  // hide the duplicate under-minimum block inside Order Summary below lg.
  const sectionClass =
    variant === "banner"
      ? "rounded-2xl border-2 border-brand/60 bg-surface p-4 shadow-md lg:hidden"
      : underMin
        ? "mt-3 hidden rounded-2xl border border-brand/50 bg-brand/[0.07] p-3.5 lg:block"
        : "mt-3 border-t border-line pt-3";

  return (
    <section
      aria-label={underMin ? "Add items to reach delivery minimum" : "Complete your meal"}
      className={sectionClass}
    >
      {underMin ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-extrabold text-text">
              Add <span className="text-brand">{formatPenceExact(shortfall)}</span> more for delivery
            </p>
            <span className="text-[11px] font-bold text-muted">
              {formatPenceExact(subtotal)} / {formatPence(minOrder)} min
            </span>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-ink/80"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Minimum delivery order progress"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand to-amber transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>Tap an add-on below — no need to leave checkout.</span>
            <button
              type="button"
              onClick={onSwitchToCollection}
              className="font-bold text-brand underline underline-offset-2 hover:text-amber"
            >
              Or switch to Collection (no min)
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
            Complete your meal
          </h3>
          <span className="text-[11px] text-muted">1-tap add</span>
        </div>
      )}

      {suggestions.length > 0 && (
        <ul
          className={
            variant === "banner"
              ? "mt-3 flex snap-x gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              : "mt-2.5 space-y-2"
          }
        >
          {suggestions.map((item) => {
            const added = justAddedId === item.id;
            if (variant === "banner") {
              return (
                <li
                  key={item.id}
                  className="flex w-44 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-line bg-ink/70"
                >
                  {item.image && (
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- compact 4:3 add-on thumbnail */}
                      <img
                        src={item.image.src}
                        srcSet={item.image.srcSet}
                        sizes="176px"
                        alt={item.image.alt}
                        width={240}
                        height={180}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      {item.unlocksDelivery && (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-black shadow">
                          Unlocks delivery
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-1 p-2.5">
                    <p className="line-clamp-1 text-xs font-bold text-text">{item.name}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs font-extrabold text-brand">{formatPenceExact(item.price)}</span>
                      <button
                        type="button"
                        onClick={() => quickAdd(item)}
                        className="inline-flex min-h-[36px] items-center justify-center rounded-full bg-brand px-3 text-xs font-extrabold text-black transition hover:bg-brand-dark active:scale-95"
                      >
                        {added ? "Added ✓" : "+ Add"}
                      </button>
                    </div>
                  </div>
                </li>
              );
            }

            return (
              <li
                key={item.id}
                className="flex items-center gap-2.5 rounded-xl border border-line bg-ink/60 p-2 transition hover:border-brand/50"
              >
                {item.image && (
                  <div className="aspect-[4/3] w-14 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    {/* eslint-disable-next-line @next/next/no-img-element -- compact 4:3 add-on thumbnail */}
                    <img
                      src={item.image.src}
                      srcSet={item.image.srcSet}
                      sizes="56px"
                      alt={item.image.alt}
                      width={160}
                      height={120}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-text">{item.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold text-brand">{formatPenceExact(item.price)}</span>
                    {item.unlocksDelivery ? (
                      <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Unlocks delivery
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted">{item.tag}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => quickAdd(item)}
                  aria-label={`Add ${item.name} for ${formatPenceExact(item.price)}`}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-full bg-brand px-3 text-xs font-extrabold text-black transition hover:bg-brand-dark active:scale-95"
                >
                  {added ? "✓" : "+ Add"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
