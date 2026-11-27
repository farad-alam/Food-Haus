"use client";

import { useId, useRef, useState } from "react";
import { useBasket } from "@/components/basket";
import { formatPenceExact } from "@/lib/money";
import { optionClaim, optionText } from "@/lib/allergens";
import { inGroupOrder, isSingleChoice, isValidSelection, optionNames, ruleText, toggleOption, unitPrice, type PickerGroup } from "@/lib/option-select";

// "Make it a Meal" and extras (R6.2). Native <dialog> styled as a mobile-first bottom sheet.
// Server re-prices everything at checkout; displayed total is a live preview.

export function AddWithOptions({
  id,
  name,
  price,
  group,
  inCartCount = 0,
}: {
  id: string;
  name: string;
  price: number;
  group: PickerGroup;
  inCartCount?: number;
}) {
  const { add } = useBasket();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const uid = useId();
  const single = isSingleChoice(group);
  const valid = isValidSelection(group, selected);
  const total = unitPrice(price, group, selected);

  function open() {
    setSelected([]);
    dialog.current?.showModal();
  }
  function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const ids = inGroupOrder(group, selected);
    add({ id, name, price: total, optionIds: ids, optionNames: optionNames(group, ids) });
    dialog.current?.close();
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-primary !min-h-[40px] !rounded-full !px-4 !py-1.5 text-sm shadow-xs"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`Add ${name} to basket`}
      >
        <span>+ Add</span>
        {inCartCount > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black px-1.5 text-[11px] font-extrabold text-brand">
            {inCartCount}
          </span>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${uid}-t`}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-line bg-ink p-0 text-text shadow-2xl backdrop:bg-black/75 sm:m-auto sm:max-w-md sm:rounded-3xl sm:border"
      >
        <form onSubmit={confirm} className="flex flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <p id={`${uid}-t`} className="font-display text-2xl leading-tight text-text">{name}</p>
              <p className="mt-0.5 text-sm font-bold text-brand">From {formatPenceExact(price)}</p>
            </div>
            <button
              type="button"
              aria-label="Close options"
              onClick={() => dialog.current?.close()}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-sm font-bold text-text hover:border-brand"
            >
              ✕
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto px-5 py-4">
            <fieldset>
              <div className="flex items-baseline justify-between gap-2">
                <legend className="text-base font-extrabold text-text">{group.name}</legend>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${group.required ? "bg-brand/20 text-brand" : "bg-surface-2 text-muted"}`}>
                  {group.required ? "Required" : "Optional"}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">{ruleText(group)}</p>
              <div className="mt-3 space-y-2">
                {single && !group.required && (
                  <label
                    className={`flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                      selected.length === 0 ? "border-brand bg-brand/10" : "border-line bg-surface hover:border-brand/50"
                    }`}
                  >
                    <input type="radio" name={`${uid}-opt`} className="h-5 w-5 accent-[var(--brand)]" checked={selected.length === 0} onChange={() => setSelected([])} />
                    <span className="grow font-bold">On its own (no meal)</span>
                    <span className="text-xs font-bold text-muted">Included</span>
                  </label>
                )}
                {group.options.map((o) => {
                  const on = selected.includes(o.id);
                  const atMax = !single && !on && selected.length >= group.maxPicks;
                  return (
                    <label
                      key={o.id}
                      className={`flex min-h-[54px] items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                        on ? "border-brand bg-brand/10" : "border-line bg-surface hover:border-brand/50"
                      } ${atMax ? "opacity-50" : "cursor-pointer"}`}
                    >
                      <input
                        type={single ? "radio" : "checkbox"}
                        name={`${uid}-opt`}
                        className="h-5 w-5 accent-[var(--brand)]"
                        checked={on}
                        disabled={atMax}
                        onChange={() => setSelected(toggleOption(group, selected, o.id))}
                      />
                      <span className="grow">
                        <span className="block font-bold leading-snug">{o.name}</span>
                        <span className="block text-[11px] text-muted">{optionText(optionClaim(o.allergens)).text}</span>
                      </span>
                      <span className="whitespace-nowrap rounded-full bg-surface-2 px-2.5 py-1 text-xs font-extrabold text-brand">
                        {o.priceChange > 0 ? `+${formatPenceExact(o.priceChange)}` : "Free"}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="border-t border-line bg-surface p-4">
            {!valid && <p className="mb-2 text-center text-xs font-bold text-yellow-300" role="status">{ruleText(group)} to continue.</p>}
            <button type="submit" className="btn btn-primary flex w-full justify-between !min-h-[52px] !rounded-2xl !px-5 text-base" disabled={!valid}>
              <span>Add to cart</span>
              <span>{formatPenceExact(total)}</span>
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
