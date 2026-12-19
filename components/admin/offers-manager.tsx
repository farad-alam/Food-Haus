"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { londonLocalToUtc, utcToLondonLocal } from "@/lib/london-time";
import { parsePounds, penceToInput } from "@/lib/money";
import { describeConditions, describeDeal, type OfferChannel, type OfferType } from "@/lib/offers";
import type { OfferView } from "@/lib/admin/offers";
import { AdminSkeleton } from "@/components/loading-ui";
import { api, failMessage, field, Msg, PageHeader } from "./ui";

type Data = { offers: OfferView[]; categories: { id: number; name: string }[] };
const btn = "btn btn-ghost !min-h-[40px] !rounded-xl !px-3 !py-1.5 text-xs font-bold";
const STATUS: Record<OfferView["status"], { text: string; cls: string }> = {
  active: { text: "ACTIVE", cls: "bg-emerald-500 text-black" },
  scheduled: { text: "SCHEDULED", cls: "bg-yellow-400 text-black" },
  ended: { text: "ENDED", cls: "bg-surface-2 text-muted" },
  used_up: { text: "USED UP", cls: "bg-red-500 text-white" },
};

export function OffersManager() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const reload = useCallback(async () => {
    const o = await api("GET", "/api/admin/offers");
    if (o.ok) setData(o.data as unknown as Data);
    else setError(failMessage(o));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = await api("GET", "/api/admin/offers");
      if (cancelled) return;
      if (o.ok) setData(o.data as unknown as Data);
      else setError(failMessage(o));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="p-6">
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-300">
          {error} <Link href="/admin/login" className="underline">Sign in</Link>
        </p>
      </div>
    );
  }
  if (!data) return <AdminSkeleton label="Loading offers…" />;

  const activeCount = data.offers.filter((o) => o.status === "active").length;
  const scheduledCount = data.offers.filter((o) => o.status === "scheduled").length;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title="Offers & Promo Codes"
        subtitle={`${activeCount} active · ${scheduledCount} scheduled. Offers without a code apply automatically; customers get one offer per order.`}
        action={
          <button type="button" className="btn btn-primary !min-h-[44px] !rounded-xl text-sm" onClick={() => setCreating((v) => !v)}>
            {creating ? "Close" : "+ New offer"}
          </button>
        }
      />

      {creating && <OfferEditor categories={data.categories} onDone={() => { setCreating(false); reload(); }} onCancel={() => setCreating(false)} />}

      {data.offers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
          <p className="font-display text-2xl">No offers yet</p>
          <p className="mt-1 text-sm text-muted">Create automatic deals (like Buy 1 Get 1 Free or Free Delivery) or promo codes for checkout.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {data.offers.map((o) => (
            <OfferCard key={o.id} offer={o} categories={data.categories} reload={reload} />
          ))}
        </ul>
      )}
    </div>
  );
}

function OfferCard({ offer: o, categories, reload }: { offer: OfferView; categories: Data["categories"]; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const facts = {
    type: o.type, value: o.value, categoryName: o.appliesToCategory, channel: o.channel, code: o.code, minSpend: o.minSpend,
    startsAt: o.startsAt ? new Date(o.startsAt) : null, endsAt: o.endsAt ? new Date(o.endsAt) : null, usageLimit: o.usageLimit, usedCount: o.usedCount,
  };
  const st = STATUS[o.status];

  async function downscaleBanner(file: File): Promise<Blob> {
    if (file.size <= 1_400_000) return file;
    const bmp = await createImageBitmap(file);
    try {
      const maxW = 1200;
      const scale = bmp.width > maxW ? maxW / bmp.width : 1;
      const w = Math.max(200, Math.round(bmp.width * scale));
      const h = Math.max(150, Math.round(bmp.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
      return blob ?? file;
    } finally {
      bmp.close();
    }
  }

  async function uploadPhoto(file: File) {
    setUploading(true);
    setMsg("");
    try {
      const prepared = await downscaleBanner(file);
      const fd = new FormData();
      fd.append("file", prepared, prepared instanceof File ? prepared.name : "offer-banner.webp");
      const res = await fetch(`/api/admin/offers/${o.id}/photo`, { method: "POST", body: fd });
      const out = (await res.json()) as { ok?: boolean; message?: string };
      if (res.ok && out.ok) {
        reload();
      } else {
        setMsg(out.message ?? "Could not upload offer banner.");
      }
    } catch {
      setMsg("Could not upload offer banner. Check your connection and try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    if (!window.confirm(`Remove the custom banner for “${o.name}”? It will fall back to the default category photo.`)) return;
    setUploading(true);
    setMsg("");
    try {
      const out = await api("DELETE", `/api/admin/offers/${o.id}/photo`);
      if (out.ok) reload();
      else setMsg(failMessage(out));
    } finally {
      setUploading(false);
    }
  }

  async function endNow() {
    if (!window.confirm(`End “${o.name}” now? Customers will not be able to use it.`)) return;
    setMsg("");
    const out = await api("PUT", `/api/admin/offers/${o.id}`, { ...toBody(o), endsAt: utcToLondonLocal(new Date()) });
    if (out.ok) reload();
    else setMsg(failMessage(out));
  }
  async function remove() {
    if (!window.confirm(`Delete “${o.name}”? This cannot be undone.`)) return;
    setMsg("");
    const out = await api("DELETE", `/api/admin/offers/${o.id}`);
    if (out.ok) reload();
    else setMsg(failMessage(out));
  }

  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-text">{o.name}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${st.cls}`}>{st.text}</span>
          </div>
          <p className="mt-1 font-semibold text-brand">{describeDeal(facts)}</p>
          <p className="text-sm text-muted">{describeConditions(facts).join(" · ") || "No extra conditions"}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn} aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</button>
          {o.status === "active" && <button type="button" className={btn} onClick={endNow}>End now</button>}
          <button type="button" className={btn} onClick={remove}>Delete</button>
        </div>
      </div>

      {/* Offer Banner Image uploader with explicit recommended dimensions */}
      <div className="mt-3 flex flex-col gap-3 rounded-xl border border-line bg-ink/40 p-3 sm:flex-row sm:items-center">
        <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden rounded-lg border border-line bg-ink sm:w-44">
          {/* eslint-disable-next-line @next/next/no-img-element -- 16:9 offer banner preview */}
          <img src={o.imageUrl} alt={o.name} className="h-full w-full object-cover" />
          <span className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${o.hasCustomImage ? "bg-emerald-500 text-black" : "bg-black/75 text-neutral-200"}`}>
            {o.hasCustomImage ? "Custom banner" : "Default photo"}
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs font-bold text-text">Hot Offer Banner Image</p>
          <p className="text-xs text-muted">
            Recommended size: <strong className="text-brand">1200 × 675 px</strong> (16:9 landscape) · WebP, JPG or PNG · Max 5 MB
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadPhoto(f);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="btn btn-primary !min-h-[38px] !rounded-xl !px-3.5 !py-1.5 text-xs"
            >
              {uploading ? "Uploading…" : o.hasCustomImage ? "Replace image" : "Upload image"}
            </button>
            {o.hasCustomImage && (
              <button
                type="button"
                disabled={uploading}
                onClick={removePhoto}
                className={btn}
              >
                Remove image
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2.5 text-xs text-muted">
        <span>{o.code ? <>Promo code: <strong className="rounded bg-ink px-1.5 py-0.5 font-mono text-text">{o.code}</strong></> : "Automatic (no code needed)"}</span>
        <span>Used {o.usedCount}{o.usageLimit != null ? ` of ${o.usageLimit}` : ""} time{o.usedCount === 1 ? "" : "s"}</span>
        <span>{o.showOnSite ? "Visible on website" : "Hidden (private code)"}</span>
      </div>
      <Msg text={msg} />
      {editing && <div className="mt-3"><OfferEditor offer={o} categories={categories} onDone={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} /></div>}
    </li>
  );
}

const toBody = (o: OfferView) => ({
  name: o.name, type: o.type, value: o.value, appliesToCategoryId: o.appliesToCategoryId, channel: o.channel, code: o.code,
  minSpend: o.minSpend, startsAt: o.startsAtLocal, endsAt: o.endsAtLocal, usageLimit: o.usageLimit, showOnSite: o.showOnSite,
});

type Draft = { name: string; type: OfferType; value: string; categoryId: string; channel: OfferChannel; code: string; minSpend: string; startsAt: string; endsAt: string; usageLimit: string; showOnSite: boolean };

function OfferEditor({ offer, categories, onDone, onCancel }: { offer?: OfferView; categories: Data["categories"]; onDone: () => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>({
    name: offer?.name ?? "",
    type: offer?.type ?? "percentage",
    value: offer ? (offer.type === "fixed" ? penceToInput(offer.value ?? 0) : offer.value === null ? "" : String(offer.value)) : "",
    categoryId: offer?.appliesToCategoryId ? String(offer.appliesToCategoryId) : "",
    channel: offer?.channel ?? "any",
    code: offer?.code ?? "",
    minSpend: offer && offer.minSpend > 0 ? penceToInput(offer.minSpend) : "",
    startsAt: offer?.startsAtLocal ?? "",
    endsAt: offer?.endsAtLocal ?? "",
    usageLimit: offer?.usageLimit != null ? String(offer.usageLimit) : "",
    showOnSite: offer?.showOnSite ?? true,
  });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  function body(): { body?: Record<string, unknown>; error?: string } {
    let value: number | null = null;
    if (d.type === "percentage") {
      value = Number(d.value);
      if (!Number.isInteger(value) || value < 1 || value > 100) return { error: "Enter a percentage from 1 to 100." };
    } else if (d.type === "fixed") {
      value = parsePounds(d.value);
      if (value === null || value < 1) return { error: "Enter the amount off in pounds, like 2.50." };
    }
    const minSpend = d.minSpend.trim() === "" ? 0 : parsePounds(d.minSpend);
    if (minSpend === null) return { error: "Enter the minimum spend in pounds, like 15." };
    const limit = d.usageLimit.trim() === "" ? null : Number(d.usageLimit);
    if (limit !== null && !Number.isInteger(limit)) return { error: "Enter the usage limit as a whole number, or leave it empty." };
    if (d.type === "bogof" && !d.categoryId) return { error: "Choose which category it applies to." };
    return {
      body: {
        name: d.name, type: d.type, value, appliesToCategoryId: d.type === "bogof" ? Number(d.categoryId) : null, channel: d.channel,
        code: d.code.trim() === "" ? null : d.code.trim(), minSpend, startsAt: d.startsAt || null, endsAt: d.endsAt || null, usageLimit: limit, showOnSite: d.showOnSite,
      },
    };
  }

  async function save() {
    const b = body();
    if (!b.body) return setMsg(b.error!);
    setBusy(true);
    setMsg("");
    const o = offer ? await api("PUT", `/api/admin/offers/${offer.id}`, b.body) : await api("POST", "/api/admin/offers", b.body);
    setBusy(false);
    if (o.ok) onDone();
    else setMsg(failMessage(o));
  }

  const facts = {
    type: d.type,
    value: d.type === "fixed" ? parsePounds(d.value) : d.type === "percentage" ? Number(d.value) || null : null,
    categoryName: categories.find((c) => String(c.id) === d.categoryId)?.name ?? null,
    channel: d.channel,
    code: d.code.trim() === "" ? null : d.code.trim().toUpperCase(),
    minSpend: parsePounds(d.minSpend || "0") ?? 0,
    startsAt: d.startsAt ? londonLocalToUtc(d.startsAt) : null,
    endsAt: d.endsAt ? londonLocalToUtc(d.endsAt) : null,
    usageLimit: d.usageLimit.trim() === "" ? null : Number(d.usageLimit) || null,
    usedCount: 0,
  };

  return (
    <div className="space-y-4 rounded-2xl border border-brand/40 bg-ink/60 p-4">
      <h2 className="font-display text-2xl text-brand">{offer ? `Edit ${offer.name}` : "New offer"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold sm:col-span-2">Name (shown to customers)<input className={`${field} mt-1 block w-full font-normal`} value={d.name} maxLength={80} placeholder="Welcome offer" onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block text-sm font-bold">
          What it does
          <select className={`${field} mt-1 block w-full font-normal`} value={d.type} onChange={(e) => set({ type: e.target.value as OfferType })}>
            <option value="percentage">Percentage off the order</option>
            <option value="fixed">Fixed amount off the order</option>
            <option value="free_delivery">Free delivery</option>
            <option value="bogof">Buy one get one free on a category</option>
          </select>
        </label>
        {d.type === "percentage" && <label className="block text-sm font-bold">Percent off<input inputMode="numeric" className={`${field} mt-1 block w-full font-normal`} value={d.value} placeholder="10" onChange={(e) => set({ value: e.target.value })} /></label>}
        {d.type === "fixed" && <label className="block text-sm font-bold">Amount off (£)<input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={d.value} placeholder="2.00" onChange={(e) => set({ value: e.target.value })} /></label>}
        {d.type === "bogof" && (
          <label className="block text-sm font-bold">
            Category
            <select className={`${field} mt-1 block w-full font-normal`} value={d.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              <option value="">Choose a category…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label className="block text-sm font-bold">
          Who can use it
          <select className={`${field} mt-1 block w-full font-normal`} value={d.channel} onChange={(e) => set({ channel: e.target.value as OfferChannel })}>
            <option value="any">Delivery and collection</option>
            <option value="collection">Collection only</option>
            <option value="delivery">Delivery only</option>
          </select>
        </label>
        <label className="block text-sm font-bold">Minimum spend (£, optional)<input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={d.minSpend} placeholder="No minimum" onChange={(e) => set({ minSpend: e.target.value })} /></label>
        <label className="block text-sm font-bold">Promo code (optional)<input className={`${field} mt-1 block w-full font-mono font-normal uppercase`} value={d.code} maxLength={20} placeholder="Leave empty for automatic" autoCapitalize="characters" onChange={(e) => set({ code: e.target.value })} /></label>
        <label className="block text-sm font-bold">Total usage limit (optional)<input inputMode="numeric" className={`${field} mt-1 block w-full font-normal`} value={d.usageLimit} placeholder="Unlimited" onChange={(e) => set({ usageLimit: e.target.value })} /></label>
        <label className="block text-xs font-bold text-muted">Starts (UK time)<input type="datetime-local" className={`${field} mt-1 block w-full font-normal`} value={d.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></label>
        <label className="block text-xs font-bold text-muted">Ends (UK time)<input type="datetime-local" className={`${field} mt-1 block w-full font-normal`} value={d.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></label>
      </div>

      <label className="flex min-h-[42px] items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={d.showOnSite} onChange={(e) => set({ showOnSite: e.target.checked })} /> Show on the home page and Offers page
      </label>
      {d.showOnSite && d.code.trim() !== "" && <p className="text-xs text-yellow-300">Note: the promo code will be visible publicly on the site.</p>}

      <p className="rounded-xl border border-line bg-surface p-3 text-sm">
        <span className="text-muted">Preview: </span><strong>{d.name || "Your offer"}</strong> · {describeDeal(facts)}
        {describeConditions(facts).map((c) => ` · ${c}`).join("")}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary !min-h-[46px] !rounded-xl" disabled={busy} onClick={save}>{busy ? "Saving…" : offer ? "Save changes" : "Add offer"}</button>
        <button type="button" className="btn btn-ghost !min-h-[46px] !rounded-xl" onClick={onCancel}>Cancel</button>
      </div>
      <Msg text={msg} />
    </div>
  );
}
