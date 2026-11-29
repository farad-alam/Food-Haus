"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { formatPenceExact } from "@/lib/money";
import type { HistoryRow } from "@/lib/admin/history";
import { LoadingSpinner } from "@/components/loading-ui";
import { api, failMessage, field, Msg, PageHeader } from "./ui";
import { paymentText, StatusBadge } from "./status-badge";

type Result = { rows: HistoryRow[]; total: number; sales: { orders: number; revenue: number }; page: number; pageSize: number };
const STATUS_OPTIONS = [
  ["", "Any status"], ["pending_payment", "Awaiting payment"], ["received", "Received"], ["preparing", "Preparing"], ["ready", "Ready"],
  ["out_for_delivery", "Out for delivery"], ["completed", "Completed"], ["rejected", "Rejected"], ["cancelled", "Cancelled"], ["refunded", "Refunded"],
] as const;
const ukDate = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(ms));
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const DAY = 86_400_000;

export function HistoryView({ canExport }: { canExport: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const qs = params.toString();
  const [result, setResult] = useState<{ qs: string; data: Result } | null>(null);
  const [error, setError] = useState<{ qs: string; text: string } | null>(null);
  const [exportMsg, setExportMsg] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = await api("GET", `/api/admin/history?${qs}`);
      if (cancelled) return;
      if (o.ok) setResult({ qs, data: o.data as unknown as Result });
      else setError({ qs, text: failMessage(o) });
    })();
    return () => {
      cancelled = true;
    };
  }, [qs]);

  const go = (next: URLSearchParams) => router.push(`/admin/history?${next.toString()}`);
  const withoutPage = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("page");
    return p;
  };

  async function download() {
    setExporting(true);
    setExportMsg("");
    try {
      const res = await fetch(`/api/admin/history/export?${withoutPage().toString()}`);
      if (!res.ok) {
        const out = await res.json().catch(() => ({}));
        setExportMsg(res.status === 401 ? "You have been signed out. Sign in again." : (out.message ?? "The export did not work. Please try again."));
      } else {
        const blob = await res.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "food-haus-orders.csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(a.href);
      }
    } catch {
      setExportMsg("No connection. The export was not downloaded.");
    }
    setExporting(false);
  }

  const current = result && result.qs === qs ? result.data : null;
  const failed = error && error.qs === qs ? error.text : "";
  const page = Number(params.get("page") ?? 1) || 1;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title="Order History"
        subtitle="Search past orders, print receipts, and export CSV records."
        action={
          canExport && current && current.total > 0 ? (
            <button type="button" className="btn btn-primary !min-h-[44px] !rounded-xl text-sm" disabled={exporting} onClick={download}>
              {exporting ? "Preparing CSV…" : "Download CSV"}
            </button>
          ) : undefined
        }
      />

      <Filters key={qs} initial={params} onApply={go} />
      <Msg text={exportMsg} />

      {failed && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-300">{failed}</p>}
      {!current && !failed && <LoadingSpinner label="Loading order history…" />}

      {current && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
            <p role="status">
              <strong>{current.total.toLocaleString("en-GB")}</strong> order{current.total === 1 ? "" : "s"} found
              {current.total > 0 && (
                <span className="text-muted">
                  {" "}· {current.sales.orders.toLocaleString("en-GB")} accepted, total{" "}
                  <strong className="text-brand">{formatPenceExact(current.sales.revenue)}</strong>
                </span>
              )}
            </p>
          </div>

          {current.rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
              No orders match your filters. Try wider dates or click Clear.
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {current.rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/history/${r.number}`} className="flex flex-wrap items-center justify-between gap-3 p-4 no-underline transition hover:bg-surface-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-2xl leading-none text-text">#{r.number}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {when(r.createdAt)} · <span className="text-text">{r.customerName}</span> · {r.type === "delivery" ? "Delivery" : "Collection"} · {paymentText(r.paymentMethod, r.paymentStatus)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-base font-extrabold text-brand">{formatPenceExact(r.total)}</span>
                      <span className="text-xs font-bold text-muted">Receipt →</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {current.total > current.pageSize && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3">
              <button
                type="button"
                className="btn btn-ghost !min-h-[44px] !rounded-xl"
                disabled={page <= 1}
                onClick={() => {
                  const p = new URLSearchParams(params.toString());
                  p.set("page", String(page - 1));
                  go(p);
                }}
              >
                ← Newer
              </button>
              <span className="text-sm text-muted">
                Page {page} of {Math.ceil(current.total / current.pageSize)}
              </span>
              <button
                type="button"
                className="btn btn-ghost !min-h-[44px] !rounded-xl"
                disabled={page * current.pageSize >= current.total}
                onClick={() => {
                  const p = new URLSearchParams(params.toString());
                  p.set("page", String(page + 1));
                  go(p);
                }}
              >
                Older →
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function Filters({ initial, onApply }: { initial: URLSearchParams; onApply: (p: URLSearchParams) => void }) {
  const [v, setV] = useState({
    from: initial.get("from") ?? "",
    to: initial.get("to") ?? "",
    status: initial.get("status") ?? "",
    payment: initial.get("payment") ?? "",
    type: initial.get("type") ?? "",
    q: initial.get("q") ?? "",
  });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const apply = (over: Partial<typeof v> = {}) => {
    const next = { ...v, ...over };
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(next)) if (val.trim() !== "") p.set(k, val.trim());
    onApply(p);
  };
  const preset = (fromDaysAgo: number, toDaysAgo: number) => apply({ from: ukDate(Date.now() - fromDaysAgo * DAY), to: ukDate(Date.now() - toDaysAgo * DAY) });
  const pill = "btn btn-ghost !min-h-[38px] !rounded-full !px-3.5 !py-1 text-xs";

  return (
    <form onSubmit={(e) => { e.preventDefault(); apply(); }} className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-label="Filters">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Search orders"
          className={`${field} min-w-[200px] flex-1`}
          value={v.q}
          maxLength={80}
          placeholder="Search order #, customer name, phone, email or postcode"
          onChange={(e) => set({ q: e.target.value })}
        />
        <button type="submit" className="btn btn-primary !min-h-[46px] !rounded-xl">Search</button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="block text-xs font-bold text-muted">From<input type="date" className={`${field} mt-1 block w-full font-normal`} value={v.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="block text-xs font-bold text-muted">To<input type="date" className={`${field} mt-1 block w-full font-normal`} value={v.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="col-span-2 block text-xs font-bold text-muted sm:col-span-1">
          Status
          <select className={`${field} mt-1 block w-full font-normal`} value={v.status} onChange={(e) => set({ status: e.target.value })}>
            {STATUS_OPTIONS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold text-muted">
          Payment
          <select className={`${field} mt-1 block w-full font-normal`} value={v.payment} onChange={(e) => set({ payment: e.target.value })}>
            <option value="">All</option>
            <option value="card">Card</option>
            <option value="cash">Cash</option>
          </select>
        </label>
        <label className="block text-xs font-bold text-muted">
          Type
          <select className={`${field} mt-1 block w-full font-normal`} value={v.type} onChange={(e) => set({ type: e.target.value })}>
            <option value="">All</option>
            <option value="delivery">Delivery</option>
            <option value="collection">Collection</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5 pt-1">
        <button type="button" className={pill} onClick={() => preset(0, 0)}>Today</button>
        <button type="button" className={pill} onClick={() => preset(1, 1)}>Yesterday</button>
        <button type="button" className={pill} onClick={() => preset(6, 0)}>Last 7 days</button>
        <button type="button" className={pill} onClick={() => preset(29, 0)}>Last 30 days</button>
        <button type="button" className={pill} onClick={() => onApply(new URLSearchParams())}>Clear filters</button>
      </div>
    </form>
  );
}
