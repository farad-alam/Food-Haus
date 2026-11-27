"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { formatPenceExact } from "@/lib/money";
import { AddWithOptions } from "@/components/option-picker";
import type { PickerGroup } from "@/lib/option-select";
import { addToCartEvent, track } from "@/lib/analytics-events";
import {
  addLine,
  EMPTY,
  getServerSnapshot,
  getSnapshot,
  lineKey,
  MAX_NOTE,
  setLineQty,
  subscribe,
  write,
  type BasketLine,
  type NewLine,
} from "@/lib/basket-store";

// R6.4: basket survives reload and a closed tab (localStorage), with a 200
// character note. Prices here are DISPLAY ONLY — the server recomputes every
// total from the database at checkout and never trusts the browser (R6.14).

export type { BasketLine };

type BasketState = {
  lines: BasketLine[];
  note: string;
  count: number;
  total: number;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  add: (line: NewLine) => void;
  setQty: (key: string, qty: number) => void;
  setNote: (note: string) => void;
  clear: () => void;
};

const Ctx = createContext<BasketState | null>(null);
const noopSubscribe = () => () => {};

export function useBasket(): BasketState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBasket must be used inside <BasketProvider>");
  return v;
}

export function BasketProvider({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const add = useCallback((line: NewLine) => {
    write(addLine(getSnapshot(), line));
    track(addToCartEvent(line)); // R11.8; does nothing unless analytics was accepted
  }, []);
  const setQty = useCallback((key: string, qty: number) => write(setLineQty(getSnapshot(), key, qty)), []);
  const setNote = useCallback((n: string) => write({ ...getSnapshot(), note: n.slice(0, MAX_NOTE) }), []);
  const clear = useCallback(() => write(EMPTY), []);

  const value = useMemo<BasketState>(
    () => ({
      lines: stored.lines,
      note: stored.note,
      count: stored.lines.reduce((n, l) => n + l.qty, 0),
      total: stored.lines.reduce((n, l) => n + l.qty * l.price, 0),
      drawerOpen,
      openDrawer,
      closeDrawer,
      add,
      setQty,
      setNote,
      clear,
    }),
    [stored, drawerOpen, openDrawer, closeDrawer, add, setQty, setNote, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function BagIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

/** Header cart icon button with live item count badge (opens the slide-out cart drawer). */
export function HeaderCartButton() {
  const { count, openDrawer } = useBasket();
  const path = usePathname();
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const shownCount = hydrated ? count : 0;

  if (path.startsWith("/checkout") || path.startsWith("/order")) return null;

  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label={shownCount > 0 ? `Open cart, ${shownCount} item${shownCount === 1 ? "" : "s"}` : "Open cart"}
      className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/15 bg-surface text-text transition hover:border-brand hover:text-brand"
    >
      <BagIcon className="h-5 w-5" />
      {shownCount > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-extrabold text-black shadow">
          {shownCount}
        </span>
      )}
    </button>
  );
}

export function AddToBasket({
  id,
  name,
  price,
  soldOut,
  optionGroup,
}: {
  id: string;
  name: string;
  price: number;
  soldOut: boolean;
  optionGroup?: PickerGroup | null;
}) {
  const { lines, add, setQty } = useBasket();
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);

  if (soldOut) {
    return (
      <span className="inline-flex min-h-[40px] items-center rounded-full border border-line bg-surface-2 px-3.5 text-xs font-bold text-muted">
        Sold out
      </span>
    );
  }

  const totalForItem = hydrated ? lines.filter((l) => l.id === id).reduce((n, l) => n + l.qty, 0) : 0;

  if (optionGroup && optionGroup.options.length > 0) {
    return <AddWithOptions id={id} name={name} price={price} group={optionGroup} inCartCount={totalForItem} />;
  }

  const key = lineKey(id, []);
  const line = hydrated ? lines.find((l) => l.key === key) : undefined;

  if (line && line.qty > 0) {
    return (
      <div
        className="inline-flex items-center gap-0.5 rounded-full border border-brand bg-brand/15 p-0.5"
        role="group"
        aria-label={`Quantity of ${name}`}
      >
        <button
          type="button"
          onClick={() => setQty(key, line.qty - 1)}
          aria-label={line.qty === 1 ? `Remove ${name}` : `One fewer ${name}`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface text-sm font-extrabold text-text transition hover:bg-brand hover:text-black"
        >
          {line.qty === 1 ? "✕" : "−"}
        </button>
        <span className="min-w-[1.75rem] text-center text-sm font-extrabold text-brand" aria-live="polite">
          {line.qty}
        </span>
        <button
          type="button"
          onClick={() => setQty(key, line.qty + 1)}
          aria-label={`One more ${name}`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-base font-extrabold text-black transition hover:bg-brand-dark"
        >
          +
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="btn btn-primary !min-h-[40px] !rounded-full !px-4 !py-1.5 text-sm shadow-xs"
      onClick={() => add({ id, name, price })}
      aria-label={`Add ${name} to basket`}
    >
      + Add
    </button>
  );
}

/** E-commerce slide-out cart drawer (bottom sheet on mobile, right drawer on desktop). */
export function CartDrawer() {
  const { lines, count, total, drawerOpen, closeDrawer, setQty, clear } = useBasket();
  const path = usePathname();
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, closeDrawer]);

  if (!hydrated || !drawerOpen || path.startsWith("/checkout") || path.startsWith("/order")) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch" role="dialog" aria-modal="true" aria-label="Your cart">
      <button type="button" aria-label="Close cart" onClick={closeDrawer} className="fixed inset-0 bg-black/70 backdrop-blur-xs" />

      <div className="relative z-10 flex max-h-[88vh] w-full flex-col rounded-t-3xl border-t border-line bg-ink text-text shadow-2xl sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0">
        {/* Drawer header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <BagIcon className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-2xl leading-none">Your Cart</p>
              <p className="text-xs text-muted">
                {count} item{count === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {count > 0 && (
              <button
                type="button"
                onClick={clear}
                className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-muted transition hover:bg-surface hover:text-red-400"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Close cart"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold text-text hover:border-brand"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Cart items */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {lines.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface text-muted">
                <BagIcon className="h-8 w-8" />
              </span>
              <p className="mt-4 font-display text-2xl">Your cart is empty</p>
              <p className="mt-1 text-sm text-muted">Add smash burgers, wings, or loaded fries to get started.</p>
              <Link href="/menu" onClick={closeDrawer} className="btn btn-primary mt-5 !rounded-full !px-6">
                Browse menu
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => {
                const label = l.optionNames.length ? `${l.name} (${l.optionNames.join(", ")})` : l.name;
                return (
                  <li key={l.key} className="flex items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold leading-snug text-text">{l.name}</p>
                      {l.optionNames.length > 0 && (
                        <p className="mt-0.5 text-xs text-brand">{l.optionNames.join(", ")}</p>
                      )}
                      <p className="mt-1 text-sm font-bold text-muted">{formatPenceExact(l.qty * l.price)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface p-0.5" role="group" aria-label={`Quantity of ${label}`}>
                      <button
                        type="button"
                        onClick={() => setQty(l.key, l.qty - 1)}
                        aria-label={l.qty === 1 ? `Remove ${label}` : `One fewer ${label}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-text hover:bg-surface-2"
                      >
                        {l.qty === 1 ? "✕" : "−"}
                      </button>
                      <span className="w-7 text-center text-sm font-extrabold" aria-live="polite">
                        {l.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQty(l.key, l.qty + 1)}
                        aria-label={`One more ${label}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-black hover:bg-brand-dark"
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Drawer footer */}
        {lines.length > 0 && (
          <div className="border-t border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold text-muted">Subtotal</span>
              <span className="font-display text-2xl text-text">{formatPenceExact(total)}</span>
            </div>
            <p className="mt-1 text-xs text-muted">Delivery fee &amp; offers are calculated at checkout.</p>
            <div className="mt-4 space-y-2">
              <Link
                href="/checkout"
                onClick={closeDrawer}
                className="btn btn-primary flex w-full justify-between !rounded-2xl !px-5 !py-3.5 text-base shadow-[0_10px_28px_rgba(244,123,32,0.3)]"
              >
                <span>Proceed to Checkout</span>
                <span>{formatPenceExact(total)} →</span>
              </Link>
              <Link
                href="/menu"
                onClick={closeDrawer}
                className="block py-1.5 text-center text-xs font-bold text-muted no-underline hover:text-brand"
              >
                + Add more items
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** R6.5: Floating mobile-first sticky bottom cart bar. Space is reserved by bottom padding so nothing jumps (R10.8). */
export function StickyBasketBar() {
  const { count, total, openDrawer } = useBasket();
  const path = usePathname();
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!hydrated) return null;
  if (count === 0 || path.startsWith("/checkout") || path.startsWith("/order")) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 pt-2 pointer-events-none" role="region" aria-label="Cart">
      <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-2 rounded-2xl border border-brand/50 bg-[#141414]/95 p-2 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md">
        <button
          type="button"
          onClick={openDrawer}
          className="flex min-h-[48px] flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-surface-2"
        >
          <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-brand px-2 text-sm font-extrabold text-black">
            {count}
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-bold uppercase tracking-wider text-muted">View cart</span>
            <span className="block text-base font-extrabold leading-tight text-text">{formatPenceExact(total)}</span>
          </span>
        </button>
        <Link
          href="/checkout"
          className="btn btn-primary !min-h-[48px] shrink-0 !rounded-xl !px-5 text-sm shadow-sm"
        >
          Checkout →
        </Link>
      </div>
    </div>
  );
}
