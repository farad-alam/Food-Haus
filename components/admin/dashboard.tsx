"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPenceExact } from "@/lib/money";
import type { Dashboard } from "@/lib/admin/dashboard";
import { AdminSkeleton } from "@/components/loading-ui";
import { api, card, failMessage, PageHeader } from "./ui";

const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-1.5 font-display text-3xl leading-none sm:text-4xl ${accent ? "text-brand" : "text-text"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

const DASHBOARD_POLL_MS = 120_000;

export function DashboardView() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      if (stop || document.visibilityState !== "visible") return;
      const o = await api("GET", "/api/admin/dashboard");
      if (stop) return;
      if (o.ok) {
        setData(o.data as unknown as Dashboard);
        setError("");
      } else setError(failMessage(o));
      if (document.visibilityState === "visible") timer = setTimeout(load, DASHBOARD_POLL_MS);
    };

    const onVisibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible" && !stop) void load();
    };

    if (document.visibilityState === "visible") void load();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!data) {
    return error ? (
      <div className="p-6">
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-300">
          {error} <Link href="/admin/login" className="underline">Sign in</Link>
        </p>
      </div>
    ) : (
      <AdminSkeleton label="Loading sales reports…" />
    );
  }
  const t = data.today.totals;
  const max = Math.max(1, ...data.days.map((d) => d.revenue));

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title="Sales Reports"
        subtitle="Live trading figures matching the daily sales email. Auto-refreshes every 2 minutes while open."
        action={
          <Link href="/admin/history" className="btn btn-ghost !min-h-[44px] !rounded-xl text-sm">
            Order history →
          </Link>
        }
      />
      {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">Could not refresh: {error}</p>}

      <section aria-labelledby="today-h" className="space-y-4">
        <h2 id="today-h" className="font-display text-2xl sm:text-3xl">
          Today so far <span className="font-sans text-sm font-normal text-muted">· {dayLabel(data.today.day)}</span>
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Orders" value={String(t.orders)} />
          <Stat label="Revenue" value={formatPenceExact(t.revenue)} accent />
          <Stat label="Average order" value={t.orders ? formatPenceExact(t.average) : "–"} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className={card}>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">Payment &amp; channel breakdown</h3>
            <dl className="mt-3 divide-y divide-line text-sm">
              {([
                ["Paid online (card)", `${t.card.orders} · ${formatPenceExact(t.card.revenue)}`],
                ["Cash", `${t.cash.orders} · ${formatPenceExact(t.cash.revenue)}`],
                ["Delivery", `${t.delivery.orders} · ${formatPenceExact(t.delivery.revenue)}`],
                ["Collection", `${t.collection.orders} · ${formatPenceExact(t.collection.revenue)}`],
                ["Discounts given", formatPenceExact(t.discounts)],
                ["Delivery fees", formatPenceExact(t.deliveryFees)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-bold text-text">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={card}>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">Top sellers today</h3>
            {t.topItems.length > 0 ? (
              <ol className="mt-3 divide-y divide-line text-sm">
                {t.topItems.map((i, idx) => (
                  <li key={i.name} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate font-bold">
                      <span className="mr-2 text-brand">{idx + 1}.</span>
                      {i.name}
                    </span>
                    <span className="shrink-0 text-muted">
                      {i.quantity} sold · <strong className="text-text">{formatPenceExact(i.revenue)}</strong>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-muted">No completed orders recorded yet today.</p>
            )}
          </div>
        </div>

        {(t.rejected > 0 || t.cancelled > 0 || t.refunded.orders > 0) && (
          <p className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs text-muted">
            Not counted above:{" "}
            {[
              t.rejected ? `${t.rejected} rejected` : "",
              t.cancelled ? `${t.cancelled} unpaid card expired` : "",
              t.refunded.orders ? `${t.refunded.orders} refunded (${formatPenceExact(t.refunded.revenue)})` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </section>

      <section aria-labelledby="week-h" className="space-y-4">
        <h2 id="week-h" className="font-display text-2xl sm:text-3xl">Last 7 trading days</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="7-day orders" value={String(data.week.orders)} />
          <Stat label="7-day revenue" value={formatPenceExact(data.week.revenue)} sub={`${formatPenceExact(data.week.averagePerDay)} / day`} accent />
          <Stat label="Best day" value={data.week.bestDay ? formatPenceExact(data.week.bestDay.revenue) : "–"} sub={data.week.bestDay ? dayLabel(data.week.bestDay.day) : undefined} />
        </div>

        <div className={card}>
          <ul className="space-y-3" aria-label="Revenue by day">
            {[...data.days].reverse().map((d) => (
              <li key={d.day} className={`rounded-xl border p-3 ${d.day === data.today.day ? "border-brand bg-brand/5" : "border-line bg-ink/40"}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-bold">
                    {dayLabel(d.day)}
                    {d.day === data.today.day && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-black">TODAY</span>}
                  </span>
                  <span>
                    {d.orders} order{d.orders === 1 ? "" : "s"} · <strong className="text-brand">{formatPenceExact(d.revenue)}</strong>
                    {d.orders > 0 ? <span className="text-muted"> · avg {formatPenceExact(d.average)}</span> : ""}
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${formatPenceExact(d.revenue)} of ${formatPenceExact(max)} best day`}>
                  <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round((d.revenue / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
