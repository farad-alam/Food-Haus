import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingSpinner } from "@/components/loading-ui";
import { OrderLive } from "@/components/order-live";
import { TrackPurchase } from "@/components/track";
import { getDb } from "@/lib/db/client";
import { formatPenceExact } from "@/lib/money";
import { ACTIVE_STATUSES, orderWasPlaced, paymentLine, statusLine } from "@/lib/order-status";
import { loadOrderByToken } from "@/lib/order-view";
import { getContact } from "@/lib/contact-public";
import { phoneDisplay, telHref } from "@/lib/contact-format";

export const dynamic = "force-dynamic";

// R5.5 / R6.12 / R13.15: reached only through the random token in the URL.
// Never indexed, never cached, and the token is not leaked in the Referer header.
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
      <Suspense fallback={<LoadingSpinner label="Loading your live order…" />}>
        <OrderBody params={params} />
      </Suspense>
    </main>
  );
}

function progressSteps(type: "delivery" | "collection") {
  return type === "delivery"
    ? [
        { key: "received", label: "Received" },
        { key: "preparing", label: "Preparing" },
        { key: "ready", label: "Ready" },
        { key: "out_for_delivery", label: "On the way" },
        { key: "completed", label: "Delivered" },
      ]
    : [
        { key: "received", label: "Received" },
        { key: "preparing", label: "Preparing" },
        { key: "ready", label: "Ready" },
        { key: "completed", label: "Collected" },
      ];
}

async function OrderBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = await loadOrderByToken(getDb(), token);
  if (!o) notFound();

  const line = statusLine(o);
  const contact = await getContact();
  const phone = phoneDisplay(contact.phone);
  const tel = telHref(contact.phone);
  const isActive = ACTIVE_STATUSES.includes(o.status);
  const isRejected = o.status === "rejected";
  const isCardPaid = o.paymentMethod === "card" && o.paymentStatus === "paid";
  const isCardRefunded = o.paymentMethod === "card" && o.paymentStatus === "refunded";
  const steps = progressSteps(o.type);
  const stepIdx = steps.findIndex((s) => s.key === o.status);

  const toneRing =
    line.tone === "good"
      ? "border-emerald-500/50 bg-emerald-500/10"
      : line.tone === "bad"
        ? "border-red-500/50 bg-red-500/10"
        : "border-brand/50 bg-brand/10";
  const toneText = line.tone === "good" ? "text-emerald-400" : line.tone === "bad" ? "text-red-400" : "text-brand";

  return (
    <div className="space-y-5">
      <OrderLive active={isActive} placed={orderWasPlaced(o.status)} orderNumber={o.number} />
      <TrackPurchase
        placed={orderWasPlaced(o.status) && (o.paymentMethod === "cash" || o.paymentStatus === "paid")}
        order={{
          number: o.number,
          total: o.total,
          deliveryFee: o.deliveryFee,
          discount: o.discount,
          paymentMethod: o.paymentMethod,
          items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, lineTotal: i.lineTotal })),
        }}
      />

      {/* Hero Live Status Card */}
      <section aria-live="polite" className={`rounded-3xl border p-5 sm:p-6 ${toneRing}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-ink/80 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-text">
            Order #{o.number}
          </span>
          <span className="rounded-full bg-ink/80 px-3 py-1 text-xs font-bold text-muted">
            {o.type === "delivery" ? "Delivery" : "Collection"}
          </span>
        </div>

        <h1 className={`mt-4 font-display text-3xl leading-tight sm:text-4xl ${toneText}`}>{line.headline}</h1>
        {line.detail && (
          <p className="mt-1.5 text-base text-text/90">
            {isRejected ? (
              <>
                <span className="font-bold text-text">Reason:</span> {line.detail}
              </>
            ) : (
              line.detail
            )}
          </p>
        )}
        {o.type === "delivery" && (o.status === "received" || o.status === "preparing" || o.status === "ready" || o.status === "out_for_delivery") && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-line/80 bg-ink/60 px-3.5 py-2.5 text-xs sm:text-sm">
            <span className="rounded-lg bg-brand/15 px-2.5 py-1 font-bold text-brand">
              Fresh prep: ~{o.prepMinutes ?? 20} min
            </span>
            <span className="text-muted" aria-hidden="true">+</span>
            <span className="rounded-lg bg-surface px-2.5 py-1 font-bold text-text">
              Delivery: ~20 min
            </span>
            {(o.status === "received" || o.status === "preparing") && (
              <span className="text-xs text-muted">Freshly cooked to order before your rider heads out.</span>
            )}
          </div>
        )}
        {isRejected &&
          (isCardPaid ? (
            <div className="mt-4 rounded-2xl border border-amber/40 bg-ink/80 p-4 text-sm leading-relaxed text-text">
              <p className="font-extrabold text-amber">Don’t worry about your online payment</p>
              <p className="mt-1 text-text/90">
                You paid <strong>{formatPenceExact(o.total)}</strong> online by card. Your refund will be processed within{" "}
                <strong>10 minutes</strong>.
              </p>
              <p className="mt-2 text-text/90">
                If you haven’t received your refund after 10 minutes, please call us on{" "}
                <a href={tel} className="font-extrabold text-brand underline underline-offset-2">
                  {phone}
                </a>{" "}
                and quote <strong>Order #{o.number}</strong> so we can sort it out straight away.
              </p>
            </div>
          ) : isCardRefunded ? (
            <div className="mt-4 rounded-2xl border border-emerald-500/40 bg-ink/80 p-4 text-sm leading-relaxed text-text">
              <p className="font-extrabold text-emerald-400">Your online payment has been refunded</p>
              <p className="mt-1 text-text/90">
                Your card payment of <strong>{formatPenceExact(o.total)}</strong> has been refunded. If you have any
                questions, please call us on{" "}
                <a href={tel} className="font-extrabold text-brand underline underline-offset-2">
                  {phone}
                </a>{" "}
                and quote <strong>Order #{o.number}</strong>.
              </p>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-white/15 bg-ink/70 p-4 text-sm leading-relaxed text-text/90">
              <p>
                No online payment was taken for this order. If you have any questions, please call us on{" "}
                <a href={tel} className="font-extrabold text-brand underline underline-offset-2">
                  {phone}
                </a>{" "}
                and quote <strong>Order #{o.number}</strong>.
              </p>
            </div>
          ))}
        {isActive && <p className="mt-2 text-xs text-muted">This page refreshes automatically every 15 seconds.</p>}

        {/* Visual Progress Stepper for active/completed orders */}
        {stepIdx >= 0 && (
          <ol className="mt-6 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
            {steps.map((s, idx) => {
              const done = idx < stepIdx || o.status === "completed";
              const current = idx === stepIdx && o.status !== "completed";
              return (
                <li key={s.key} className="text-center">
                  <div
                    className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${
                      done
                        ? "bg-emerald-500 text-black"
                        : current
                          ? "bg-brand text-black ring-4 ring-brand/30"
                          : "border border-line bg-surface text-muted"
                    }`}
                  >
                    {done ? "✓" : idx + 1}
                  </div>
                  <p className={`mt-1.5 text-[11px] font-bold leading-tight ${done || current ? "text-text" : "text-muted"}`}>
                    {s.label}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Receipt / Summary Card */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <h2 className="font-display text-2xl">Order Receipt</h2>
          <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-bold text-brand">{paymentLine(o)}</span>
        </div>

        <ul className="divide-y divide-line">
          {o.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-4 py-3 text-sm">
              <span>
                <strong className="text-brand">{i.quantity} ×</strong> {i.name}
                {i.options.length > 0 && <span className="block pl-6 text-xs text-muted">{i.options.map((x) => x.name).join(", ")}</span>}
              </span>
              <span className="shrink-0 font-bold">{formatPenceExact(i.lineTotal)}</span>
            </li>
          ))}
        </ul>

        <dl className="mt-2 space-y-1.5 border-t border-line pt-3 text-sm">
          <div className="flex justify-between text-muted">
            <dt>Subtotal</dt>
            <dd className="font-bold text-text">{formatPenceExact(o.subtotal)}</dd>
          </div>
          {o.deliveryFee > 0 && (
            <div className="flex justify-between text-muted">
              <dt>Delivery</dt>
              <dd className="font-bold text-text">{formatPenceExact(o.deliveryFee)}</dd>
            </div>
          )}
          {o.discount > 0 && (
            <div className="flex justify-between text-emerald-400">
              <dt>Offer discount</dt>
              <dd className="font-bold">−{formatPenceExact(o.discount)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between border-t border-line pt-2.5 text-lg font-extrabold">
            <dt>Total</dt>
            <dd className="font-display text-2xl text-brand">{formatPenceExact(o.total)}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-line bg-surface-2 p-4 text-xs text-muted">
        <p className="text-sm font-bold text-text">Allergies or intolerances?</p>
        <p className="mt-1 leading-relaxed">
          Check our <Link href="/allergens" className="text-brand underline">allergen information</Link> and call us before you eat if you are unsure.
          {o.type === "delivery" && " A printed allergen list is included in your delivery bag."}
        </p>
      </section>

      <div className="flex flex-wrap gap-3">
        <a href={tel} className="btn btn-primary flex-1 !rounded-2xl">
          Call {phone}
        </a>
        <Link href="/menu" className="btn btn-ghost flex-1 !rounded-2xl">
          Order again
        </Link>
      </div>
    </div>
  );
}
