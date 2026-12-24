"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useBasket } from "@/components/basket";
import { CheckoutUpsell } from "@/components/checkout-upsell";
import { beginCheckoutEvent, promoAppliedEvent, track } from "@/lib/analytics-events";
import type { UpsellCatalogItem } from "@/lib/checkout-upsell";
import { Turnstile } from "@/components/turnstile";
import { MAX_NOTE } from "@/lib/basket-store";
import { normaliseUkMobile, sanitiseUkPhoneInput } from "@/lib/checkout-schema";
import { PREP_MINUTES, formatDeliveryRangeSplit, formatDeliverySplit, splitDeliveryMinutes } from "@/lib/delivery-time";
import { formatPenceExact } from "@/lib/money";
import { parsePostcode } from "@/lib/pricing";
import { useContact } from "@/components/contact-context";
import { phoneDisplay } from "@/lib/contact-format";

// E-commerce mobile-first checkout (R6.6, R6.9, R6.10, R6.14, R13.7).
// Every total is previewed via POST /api/quote and recomputed server-side on POST /api/checkout.

type Err = { code: string; message: string; itemId?: string };
type Zone = { district: string; fee: number; minOrder: number; estimatedMinutes: number };
type QuoteOut =
  | {
      ok: true;
      open: boolean;
      cardAvailable?: boolean;
      closedMessage?: string;
      closedLabel?: string;
      lines: { itemId: string; lineTotal: number }[];
      subtotal: number;
      deliveryFee: number;
      discount: number;
      total: number;
      appliedOffer: { name: string } | null;
      estimatedMinutes: number | null;
      zone: Zone | null;
    }
  | {
      ok: false;
      open: boolean;
      cardAvailable?: boolean;
      closedMessage?: string;
      closedLabel?: string;
      errors?: Err[];
      message?: string;
      zone: Zone | null;
    };

const input =
  "mt-1.5 w-full min-h-[48px] rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-base text-text placeholder:text-muted/60 focus:border-brand focus:outline-none";
const cardCls = "rounded-2xl border border-line bg-surface p-4 sm:p-5";
const noop = () => () => {};
const turnstileKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export function CheckoutForm({ zones = [], upsellCatalog = [] }: { zones?: Zone[]; upsellCatalog?: UpsellCatalogItem[] }) {
  const router = useRouter();
  const cancelled = useSearchParams().get("cancelled") === "1";
  const { lines, note, count, setQty, setNote } = useBasket();
  const contact = useContact();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  const [orderType, setOrderType] = useState<"delivery" | "collection">("delivery");
  const [payment, setPayment] = useState<"card" | "cash">("cash");
  const [cardAvailable, setCardAvailable] = useState<boolean | null>(null);
  const [postcode, setPostcode] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "" });
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [quoteNetErr, setQuoteNetErr] = useState("");
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [token, setToken] = useState<string | null>(null);
  const [tsReset, setTsReset] = useState(0);
  const attempt = useRef<{ fp: string; key: string } | null>(null);

  const items = lines.map((l) => ({ itemId: l.id, quantity: l.qty, optionIds: l.optionIds }));
  const pc = orderType === "delivery" ? parsePostcode(postcode) : null;
  const canQuote = items.length > 0 && (orderType === "collection" || pc !== null);
  const reqKey = JSON.stringify({ items, orderType, paymentMethod: payment, postcode: pc?.formatted });
  const [quote, setQuote] = useState<{ key: string; out: QuoteOut } | null>(null);

  useEffect(() => {
    if (!canQuote) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        setQuoteNetErr("");
        const res = await fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: reqKey, signal: ctrl.signal });
        const out = (await res.json()) as QuoteOut;
        if (typeof out !== "object" || out === null || !("ok" in out)) {
          setQuoteNetErr("Could not calculate your total. Please try again.");
          return;
        }
        // Sync card availability from the server; auto-select cash if Stripe isn't configured.
        if (typeof out.cardAvailable === "boolean") {
          setCardAvailable((prev) => {
            if (prev === null && out.cardAvailable) setPayment("card");
            return out.cardAvailable!;
          });
          if (!out.cardAvailable) setPayment("cash");
        }
        setQuote({ key: reqKey, out });
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setQuoteNetErr("Connection issue while updating your total. Tap retry.");
        }
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [reqKey, canQuote, quoteRetry]);

  const current = quote && quote.key === reqKey ? quote.out : null;
  const loading = canQuote && !current && !quoteNetErr;
  const ok = current?.ok ? current : null;
  const zone = current?.zone ?? null;
  const defaultSplit = formatDeliveryRangeSplit(zones.map((z) => z.estimatedMinutes));
  const deliveryMinutesLabel = zone ? `~${splitDeliveryMinutes(zone.estimatedMinutes).delivery} min` : (defaultSplit?.deliveryPart ?? "~20 min");
  const totalMinutesLabel = zone ? `~${zone.estimatedMinutes} min` : (defaultSplit?.total ?? "~40 min");
  const errors = current && !current.ok ? (Array.isArray(current.errors) ? current.errors : current.message ? [{ code: "ERROR", message: current.message }] : []) : [];
  const badItemIds = new Set(errors.filter((e) => e.itemId).map((e) => e.itemId!));
  const closed = current && !current.open ? (current.closedMessage ?? "We are closed right now.") : null;
  const lineTotal = (index: number, qty: number, price: number) => ok?.lines[index]?.lineTotal ?? qty * price;
  const displaySubtotal = ok ? ok.subtotal : lines.reduce((n, l) => n + l.qty * l.price, 0);
  const effectiveMinOrder =
    orderType === "delivery"
      ? (zone?.minOrder ?? (zones.length > 0 ? Math.min(...zones.map((z) => z.minOrder)) : 0))
      : 0;

  const needsToken = !!turnstileKey && !token;
  const canSubmit = hydrated && ok !== null && !closed && !submitting && !needsToken;

  const began = useRef(false);
  const lastPromo = useRef<string | null>(null);
  useEffect(() => {
    if (!ok) return;
    if (!began.current) {
      began.current = true;
      track(beginCheckoutEvent(ok.total));
    }
    const name = ok.appliedOffer?.name ?? null;
    if (name && name !== lastPromo.current) track(promoAppliedEvent(name));
    lastPromo.current = name;
  }, [ok]);

  const onToken = useCallback((t: string | null) => setToken(t), []);
  const setField = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (fieldErrors[k]) setFieldErrors((fe) => ({ ...fe, [k]: "" }));
  };

  function switchOrderType(next: "delivery" | "collection") {
    setOrderType(next);
    setBanner("");
    if (next === "collection") {
      setFieldErrors((fe) => {
        const copy = { ...fe };
        delete copy.postcode;
        delete copy.address;
        return copy;
      });
    }
  }

  const phoneValid = normaliseUkMobile(form.phone) !== null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    if (!normaliseUkMobile(form.phone)) {
      setPhoneTouched(true);
      setFieldErrors((fe) => ({ ...fe, phone: "Enter a valid UK mobile number, for example 07123 456789." }));
      setBanner("Please check the highlighted details below.");
      return;
    }
    setSubmitting(true);
    setBanner("");
    setFieldErrors({});

    const details = {
      name: form.name,
      phone: form.phone,
      email: form.email,
      ...(orderType === "delivery" ? { address: form.address, postcode } : {}),
      note: note || undefined,
    };
    const fp = JSON.stringify([reqKey, details]);
    if (attempt.current?.fp !== fp) attempt.current = { fp, key: crypto.randomUUID() };

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: attempt.current.key,
          items,
          orderType,
          paymentMethod: payment,
          ...details,
          turnstileToken: token ?? undefined,
        }),
      });
      const out = await res.json();
      if (out.ok) {
        if (out.checkoutUrl) {
          let safeStripe = false;
          try {
            const u = new URL(out.checkoutUrl);
            safeStripe = u.protocol === "https:" && u.origin === "https://checkout.stripe.com";
          } catch {
            safeStripe = false;
          }
          if (!safeStripe) {
            setBanner("Unexpected payment redirect address. Please refresh and try again.");
            setSubmitting(false);
            return;
          }
          window.location.assign(out.checkoutUrl);
        } else {
          router.push(`/order/${out.token}`);
        }
        return;
      }
      if (out.code === "SESSION_EXPIRED" || out.code === "ORDER_EXPIRED" || out.code === "IDEMPOTENCY_CONFLICT") {
        attempt.current = null;
      }
      if (out.code === "VALIDATION") {
        setFieldErrors(out.fields ?? {});
        setBanner("Please check the highlighted details below.");
      } else if (out.code === "PAYMENTS_UNAVAILABLE") {
        setCardAvailable(false);
        setPayment("cash");
        setBanner(out.message ?? "Card payment is currently unavailable. Switched to Cash — tap Place order again.");
      } else {
        setBanner(out.message ?? "Something went wrong. Please try again.");
      }
    } catch {
      setBanner("We couldn’t reach the server. Check your connection and try again.");
    }
    setToken(null);
    setTsReset((n) => n + 1);
    setSubmitting(false);
  }

  if (hydrated && lines.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-line bg-surface p-8 text-center">
        <p className="font-display text-3xl">Your cart is empty</p>
        <p className="mt-2 text-sm text-muted">Add smash burgers, wings, or loaded fries from the menu to place an order.</p>
        <p className="mt-6">
          <Link href="/menu" className="btn btn-primary !rounded-full !px-7">
            Browse the menu
          </Link>
        </p>
      </div>
    );
  }

  const fieldErr = (k: string) =>
    fieldErrors[k] ? (
      <p id={`${k}-err`} className="mt-1 text-xs font-bold text-red-400">
        {fieldErrors[k]}
      </p>
    ) : null;
  const aria = (k: string) => ({ "aria-invalid": fieldErrors[k] ? true : undefined, "aria-describedby": fieldErrors[k] ? `${k}-err` : undefined });

  const submitLabel = submitting
    ? "Placing your order…"
    : closed
      ? (current?.closedLabel ?? "Closed")
      : ok
        ? payment === "card"
          ? `Pay ${formatPenceExact(ok.total)}`
          : `Place order · ${formatPenceExact(ok.total)}`
        : orderType === "delivery" && !pc
          ? "Enter postcode to continue"
          : "Place order";

  return (
    <form onSubmit={submit} className="space-y-5">
      {cancelled && (
        <p role="status" className="rounded-2xl border border-yellow-400/50 bg-yellow-400/10 p-4 text-sm font-bold text-yellow-200">
          Payment cancelled. Your cart is still saved below so you can try again or switch to cash.
        </p>
      )}
      {closed && (
        <div role="alert" className="rounded-2xl border-2 border-brand bg-brand/15 p-4">
          <p className="font-bold text-text">{closed}</p>
          <p className="mt-1 text-xs text-muted">Your cart stays saved — come back once we&apos;re open or call {phoneDisplay(contact.phone)}.</p>
        </div>
      )}

      <CheckoutUpsell
        variant="banner"
        catalog={upsellCatalog}
        subtotal={displaySubtotal}
        minOrder={effectiveMinOrder}
        orderType={orderType}
        onSwitchToCollection={() => switchOrderType("collection")}
      />

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN — Customer Flow */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Delivery or Collection */}
          <fieldset className={cardCls}>
            <legend className="font-display text-2xl">1. Delivery or Collection</legend>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(
                [
                  ["delivery", "Delivery", zone ? formatDeliverySplit(zone.estimatedMinutes) : (defaultSplit?.split ?? "~20 min prep + ~20 min delivery")],
                  ["collection", "Collection", "Ready to pick up"],
                ] as const
              ).map(([val, title, sub]) => {
                const active = orderType === val;
                return (
                  <label
                    key={val}
                    className={`flex min-h-[68px] cursor-pointer flex-col justify-center rounded-2xl border-2 px-4 py-3 transition ${
                      active ? "border-brand bg-brand/15 text-text" : "border-line bg-ink/40 text-muted hover:border-brand/50"
                    }`}
                  >
                    <input type="radio" name="orderType" value={val} checked={active} onChange={() => switchOrderType(val)} className="sr-only" />
                    <span className={`text-base font-extrabold ${active ? "text-brand" : "text-text"}`}>{title}</span>
                    <span className="text-xs text-muted">{sub}</span>
                  </label>
                );
              })}
            </div>

            {orderType === "collection" ? (
              <p className="mt-3 rounded-xl bg-ink/50 px-3.5 py-2.5 text-sm text-muted">
                Collect from <strong className="text-text">{contact.street}, {contact.locality} {contact.postcode}</strong>.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs">
                  <span className="font-extrabold text-brand">Fresh prep: ~{PREP_MINUTES} min</span>
                  <span className="text-muted" aria-hidden="true">+</span>
                  <span className="font-bold text-text">Delivery: {deliveryMinutesLabel}</span>
                  <span className="ml-auto font-bold text-text/90">Total: {totalMinutesLabel}</span>
                </div>
                {zones.length > 0 && (
                  <div>
                    <label htmlFor="delivery-zone" className="block text-sm font-bold">
                      Select delivery area
                    </label>
                    <select
                      id="delivery-zone"
                      className={input}
                      value={
                        zones.find((z) => postcode.trim().toUpperCase().startsWith(z.district.toUpperCase()))?.district ?? ""
                      }
                      onChange={(e) => {
                        const chosen = e.target.value;
                        if (!chosen) return;
                        const currentClean = postcode.trim().toUpperCase();
                        const rest = currentClean.includes(" ") ? currentClean.slice(currentClean.indexOf(" ") + 1) : "";
                        setPostcode(rest ? `${chosen} ${rest}` : `${chosen} `);
                        if (fieldErrors.postcode) setFieldErrors((fe) => ({ ...fe, postcode: "" }));
                      }}
                    >
                      <option value="">Choose your postcode area…</option>
                      {zones.map((z) => (
                        <option key={z.district} value={z.district}>
                          {z.district} — {formatPenceExact(z.fee)} delivery · min {formatPenceExact(z.minOrder)} · ~{z.estimatedMinutes} min ({formatDeliverySplit(z.estimatedMinutes)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="postcode" className="block text-sm font-bold">
                    Full Delivery Postcode
                  </label>
                  <input
                    id="postcode"
                    name="postcode"
                    className={`${input} uppercase`}
                    placeholder="e.g. LU4 8NU"
                    autoComplete="postal-code"
                    autoCapitalize="characters"
                    value={postcode}
                    onChange={(e) => {
                      setPostcode(e.target.value);
                      if (fieldErrors.postcode) setFieldErrors((fe) => ({ ...fe, postcode: "" }));
                    }}
                    required
                    {...aria("postcode")}
                  />
                  {fieldErr("postcode")}
                  {zone && (
                    <p className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300" role="status">
                      <span>✓ We deliver to {zone.district}</span>
                      <span>· {formatPenceExact(zone.fee)} fee</span>
                      <span>· Min {formatPenceExact(zone.minOrder)}</span>
                      <span>· ~{zone.estimatedMinutes} min ({formatDeliverySplit(zone.estimatedMinutes)})</span>
                    </p>
                  )}
                  {postcode.trim() !== "" && !pc && (
                    <p className="mt-1.5 text-xs text-muted">Enter your full UK postcode (e.g. LU4 8NU) so our driver can find you.</p>
                  )}
                </div>
              </div>
            )}
          </fieldset>

          {/* 2. Customer Details */}
          <section aria-labelledby="details-h" className={cardCls}>
            <h2 id="details-h" className="font-display text-2xl">2. Your Details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="name" className="block text-sm font-bold">Full name</label>
                <input id="name" name="name" className={input} placeholder="Your name" autoComplete="name" value={form.name} onChange={setField("name")} required maxLength={80} {...aria("name")} />
                {fieldErr("name")}
              </div>
              <div>
                <label htmlFor="phone" className="block text-sm font-bold">UK mobile number</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  className={input}
                  placeholder="07123 456789"
                  autoComplete="tel"
                  maxLength={17}
                  value={form.phone}
                  onChange={(e) => {
                    const clean = sanitiseUkPhoneInput(e.target.value);
                    setForm((f) => ({ ...f, phone: clean }));
                    if (fieldErrors.phone) setFieldErrors((fe) => ({ ...fe, phone: "" }));
                  }}
                  onBlur={() => setPhoneTouched(true)}
                  required
                  {...aria("phone")}
                />
                {fieldErr("phone")}
                {!fieldErrors.phone && form.phone.trim() !== "" && phoneValid && (
                  <p className="mt-1 text-xs font-bold text-emerald-400">✓ Valid UK mobile</p>
                )}
                {!fieldErrors.phone && phoneTouched && form.phone.trim() !== "" && !phoneValid && (
                  <p className="mt-1 text-xs font-bold text-red-400">Enter a valid UK mobile number, for example 07123 456789.</p>
                )}
              </div>
              <div>
                <label htmlFor="email" className="block text-sm font-bold">Email address</label>
                <input id="email" name="email" type="email" inputMode="email" className={input} placeholder="you@example.com" autoComplete="email" value={form.email} onChange={setField("email")} required {...aria("email")} />
                {fieldErr("email")}
              </div>
              {orderType === "delivery" && (
                <div className="sm:col-span-2">
                  <label htmlFor="address" className="block text-sm font-bold">Street address &amp; house number</label>
                  <input id="address" name="address" className={input} placeholder="e.g. 42 Selbourne Road" autoComplete="street-address" value={form.address} onChange={setField("address")} required maxLength={200} {...aria("address")} />
                  {fieldErr("address")}
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="note" className="block text-sm font-bold">Note for the kitchen (optional)</label>
                <input id="note" name="note" className={input} placeholder="Allergies, doorbell note, sauce requests…" value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} {...aria("note")} />
                <p className="mt-1.5 text-xs text-muted">
                  Allergies or intolerances? Note them here, check our <Link href="/allergens" className="text-brand underline">allergen info</Link>, or call {phoneDisplay(contact.phone)}.
                </p>
                {fieldErr("note")}
              </div>
            </div>
          </section>

          {/* 3. Payment Method */}
          <fieldset className={cardCls}>
            <legend className="font-display text-2xl">3. Payment Method</legend>
            <div className="mt-3 space-y-2.5">
              <label
                className={`flex min-h-[60px] items-center gap-3.5 rounded-2xl border-2 px-4 py-3 transition ${
                  payment === "cash" ? "border-brand bg-brand/15" : "border-line bg-ink/40 hover:border-brand/50 cursor-pointer"
                }`}
              >
                <input type="radio" name="payment" value="cash" className="h-5 w-5 accent-[var(--brand)]" checked={payment === "cash"} onChange={() => setPayment("cash")} />
                <span className="min-w-0 flex-1">
                  <strong className="block text-base">Cash on {orderType === "delivery" ? "delivery" : "collection"}</strong>
                  <span className="block text-xs text-muted">Pay in cash when your order arrives or when you pick up.</span>
                </span>
              </label>

              <label
                className={`flex min-h-[60px] items-center gap-3.5 rounded-2xl border-2 px-4 py-3 transition ${
                  cardAvailable === false
                    ? "cursor-not-allowed border-line bg-ink/20 opacity-55"
                    : payment === "card"
                      ? "border-brand bg-brand/15"
                      : "cursor-pointer border-line bg-ink/40 hover:border-brand/50"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  value="card"
                  disabled={cardAvailable === false}
                  className="h-5 w-5 accent-[var(--brand)]"
                  checked={payment === "card"}
                  onChange={() => setPayment("card")}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <strong className="text-base">Pay online (Card / Apple Pay / Google Pay)</strong>
                    {cardAvailable === false && (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-muted">
                        Temporarily unavailable
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted">
                    {cardAvailable === false ? "Please use Cash on delivery/collection for now." : "Secure checkout powered by Stripe."}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
        </div>

        {/* RIGHT COLUMN — Sticky E-Commerce Order Summary */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
          <div className={cardCls}>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <h2 id="basket-h" className="font-display text-2xl">
                Order Summary <span className="text-brand">({count})</span>
              </h2>
              <Link href="/menu" className="text-xs font-bold text-brand no-underline hover:underline">
                + Add items
              </Link>
            </div>

            <ul className="divide-y divide-line">
              {lines.map((l, i) => {
                const label = l.optionNames.length ? `${l.name} (${l.optionNames.join(", ")})` : l.name;
                const isBad = badItemIds.has(l.id);
                return (
                  <li key={l.key} className={`flex items-center justify-between gap-2.5 py-3 ${isBad ? "rounded-xl bg-red-500/10 px-2" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold leading-snug text-text">{l.name}</p>
                      {l.optionNames.length > 0 && <p className="text-xs text-brand">{l.optionNames.join(", ")}</p>}
                      <p className="mt-0.5 text-xs font-bold text-muted">{formatPenceExact(lineTotal(i, l.qty, l.price))}</p>
                      {isBad && <p className="mt-0.5 text-[11px] font-bold text-red-400">Unavailable — tap ✕ to remove</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-ink p-0.5" role="group" aria-label={`Quantity of ${label}`}>
                      <button
                        type="button"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-text hover:bg-surface-2"
                        onClick={() => setQty(l.key, l.qty - 1)}
                        aria-label={l.qty === 1 ? `Remove ${label}` : `One fewer ${label}`}
                      >
                        {l.qty === 1 ? "✕" : "−"}
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold" aria-live="polite">{l.qty}</span>
                      <button
                        type="button"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-black hover:bg-brand-dark"
                        onClick={() => setQty(l.key, l.qty + 1)}
                        aria-label={`One more ${label}`}
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <CheckoutUpsell
              variant="summary"
              catalog={upsellCatalog}
              subtotal={displaySubtotal}
              minOrder={effectiveMinOrder}
              orderType={orderType}
              onSwitchToCollection={() => switchOrderType("collection")}
            />

            {/* Totals & errors */}
            <section aria-labelledby="total-h" aria-live="polite" className="mt-3 border-t border-line pt-3">
              <h2 id="total-h" className="sr-only">Order total</h2>
              {ok?.appliedOffer && (
                <p className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-400" role="status">
                  ✓ Offer applied: {ok.appliedOffer.name}
                </p>
              )}
              {quoteNetErr && (
                <div role="alert" className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-bold text-red-300">
                  <span>{quoteNetErr}</span>
                  <button type="button" onClick={() => setQuoteRetry((n) => n + 1)} className="rounded-lg bg-red-500 px-2.5 py-1 text-white">
                    Retry
                  </button>
                </div>
              )}
              {errors.length > 0 && (
                <ul role="alert" className="mb-3 space-y-1 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-bold text-red-300">
                  {errors.map((e, n) => <li key={n}>• {e.message}</li>)}
                </ul>
              )}

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between text-muted">
                  <dt>Subtotal</dt>
                  <dd className="font-bold text-text">{formatPenceExact(displaySubtotal)}</dd>
                </div>
                {orderType === "delivery" && (
                  <div className="flex justify-between text-muted">
                    <dt>Delivery</dt>
                    <dd className="font-bold text-text">{ok ? formatPenceExact(ok.deliveryFee) : zone ? formatPenceExact(zone.fee) : "Enter postcode"}</dd>
                  </div>
                )}
                {ok && ok.discount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <dt>Discount{ok.appliedOffer ? ` (${ok.appliedOffer.name})` : ""}</dt>
                    <dd className="font-bold">−{formatPenceExact(ok.discount)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-line pt-2.5 text-lg font-extrabold">
                  <dt>Total</dt>
                  <dd className="font-display text-2xl text-brand">
                    {ok ? formatPenceExact(ok.total) : loading ? "Calculating…" : formatPenceExact(displaySubtotal)}
                  </dd>
                </div>
              </dl>
              {ok?.estimatedMinutes &&
                (orderType === "delivery" ? (
                  <p className="mt-2 rounded-xl border border-line bg-ink/50 px-3 py-2 text-xs font-semibold text-text/90">
                    Estimated delivery: ~{ok.estimatedMinutes} min ({formatDeliverySplit(ok.estimatedMinutes)})
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-muted">Estimated ready in ~{ok.estimatedMinutes} minutes</p>
                ))}
            </section>

            {turnstileKey && <div className="mt-4"><Turnstile siteKey={turnstileKey} onToken={onToken} resetKey={tsReset} /></div>}

            {banner && (
              <p role="alert" className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-bold text-red-300">
                {banner}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary mt-4 !min-h-[54px] w-full !rounded-2xl text-base shadow-[0_10px_28px_rgba(244,123,32,0.3)] disabled:opacity-50"
              disabled={!canSubmit}
            >
              {submitLabel}
            </button>
            <p className="mt-3 text-center text-[11px] text-muted">
              By placing an order you agree to our <Link href="/terms" className="underline">terms</Link> and{" "}
              <Link href="/privacy" className="underline">privacy policy</Link>.
            </p>
          </div>
        </aside>
      </div>
    </form>
  );
}
