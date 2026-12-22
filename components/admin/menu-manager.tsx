"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ALLERGENS, DIETARY_TAGS } from "@/lib/menu-constants";
import { resolveMenuItemImage } from "@/lib/menu-photos";
import { isLocalPhotoId, localPhotoUrl, photoUrl } from "@/lib/photos/keys";
import { MAX_ALT_LENGTH, MAX_UPLOAD_BYTES, MIN_SOURCE } from "@/lib/photos/types";
import { formatPenceExact, parsePounds, penceToInput } from "@/lib/money";
import type { AdminCategory, AdminItem, AdminOptionGroup, MenuAdminView } from "@/lib/admin/menu";
import { AdminSkeleton } from "@/components/loading-ui";
import { api, emitAdminEvent, failMessage, field, Msg, PageHeader } from "./ui";

// Menu manager (R9.7). Searchable, filterable, collapsible categories.
// Prices are typed in pounds and sent as whole pence; server re-validates everything.

type FilterMode = "all" | "missing-allergens" | "sold-out" | "hidden";
const btn = "btn btn-ghost !min-h-[40px] !rounded-xl !px-3 !py-1.5 text-xs font-bold";

export function MenuManager() {
  const searchParams = useSearchParams();
  const [view, setView] = useState<MenuAdminView | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>(() =>
    searchParams.get("filter") === "missing-allergens" ? "missing-allergens" : "all",
  );
  const [showAddCat, setShowAddCat] = useState(false);

  const syncAllergens = (v: MenuAdminView) => {
    const visibleItems = v.items.filter((i) => i.visible);
    const itemsMissing = visibleItems.filter((i) => i.allergens === null).length;
    const optsMissing = v.optionGroups.flatMap((g) => g.options).filter((o) => o.allergens === null).length;
    emitAdminEvent("fh:allergens-updated", {
      items: itemsMissing,
      total: visibleItems.length,
      opts: optsMissing,
      ready: visibleItems.length > 0 && itemsMissing === 0 && optsMissing === 0,
    });
  };

  const reload = useCallback(async () => {
    const o = await api("GET", "/api/admin/menu");
    if (o.ok) {
      const data = o.data as unknown as MenuAdminView;
      setView(data);
      syncAllergens(data);
    } else setError(failMessage(o));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = await api("GET", "/api/admin/menu");
      if (cancelled) return;
      if (o.ok) {
        const data = o.data as unknown as MenuAdminView;
        setView(data);
        syncAllergens(data);
      } else setError(failMessage(o));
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
  if (!view) return <AdminSkeleton label="Loading menu manager…" />;

  const missingCount = view.items.filter((i) => i.visible && i.allergens === null).length;
  const soldOutCount = view.items.filter((i) => i.soldOut).length;
  const hiddenCount = view.items.filter((i) => !i.visible).length;
  const q = query.trim().toLowerCase();

  const matchesItem = (i: AdminItem) => {
    if (q && !i.name.toLowerCase().includes(q) && !i.description.toLowerCase().includes(q)) return false;
    if (filter === "missing-allergens") return i.visible && i.allergens === null;
    if (filter === "sold-out") return i.soldOut;
    if (filter === "hidden") return !i.visible;
    return true;
  };

  const filters: { id: FilterMode; label: string; count: number; warn?: boolean }[] = [
    { id: "all", label: "All items", count: view.items.length },
    { id: "sold-out", label: "Sold out", count: soldOutCount },
    { id: "hidden", label: "Hidden", count: hiddenCount },
    { id: "missing-allergens", label: "Missing allergens", count: missingCount, warn: missingCount > 0 },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title="Menu Manager"
        subtitle={`${view.categories.length} categories · ${view.items.length} items. Saves update the live site automatically.`}
        action={
          <button type="button" className="btn btn-primary !min-h-[44px] !rounded-xl text-sm" onClick={() => setShowAddCat((s) => !s)}>
            {showAddCat ? "Close" : "+ Add category"}
          </button>
        }
      />

      {showAddCat && (
        <AddCategory
          cloud={view.photoCloud}
          onCreated={reload}
          onAdded={() => {
            setShowAddCat(false);
            reload();
          }}
          onCancel={() => setShowAddCat(false)}
        />
      )}

      {/* Search + filter toolbar */}
      <div className="space-y-3 rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <input
              type="search"
              aria-label="Search menu items"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search burgers, wings, fries…"
              className={`${field} w-full`}
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ${
                    active
                      ? "border-brand bg-brand text-black"
                      : f.warn
                        ? "border-yellow-400/60 bg-yellow-400/10 text-yellow-300"
                        : "border-line bg-surface-2 text-text hover:border-brand/60"
                  }`}
                >
                  <span>{f.label}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[11px] ${active ? "bg-black/20" : "bg-black/30"}`}>{f.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Category jump pills */}
        {view.categories.length > 0 && (
          <nav aria-label="Jump to category" className="flex gap-1.5 overflow-x-auto border-t border-line pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {view.categories.map((c) => {
              const count = view.items.filter((i) => i.categoryId === c.id && matchesItem(i)).length;
              return (
                <a
                  key={c.id}
                  href={`#cat-${c.id}`}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-bold text-text no-underline transition hover:border-brand"
                >
                  <span>{c.name}</span>
                  <span className="text-muted">({count})</span>
                </a>
              );
            })}
          </nav>
        )}
      </div>

      {view.categories.map((c, n) => (
        <CategoryBlock key={c.id} cat={c} index={n} view={view} matchesItem={matchesItem} filtering={Boolean(q || filter !== "all")} reload={reload} />
      ))}
    </div>
  );
}

function resolveCategoryPhoto(image: string | undefined | null, cloud: string | null): string {
  if (!image) return "";
  if (isLocalPhotoId(image)) return localPhotoUrl(image);
  return cloud ? photoUrl(cloud, image, 400) : "";
}

function AddCategory({
  cloud,
  onAdded,
  onCreated,
  onCancel,
}: {
  cloud: string | null;
  onAdded: () => void;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function pickPhoto(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      setMsg(`That file is too big. Photos can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
      return;
    }
    setMsg("");
    setPhotoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function clearPhoto() {
    setPhotoFile(null);
    setPreviewUrl(null);
  }

  async function add() {
    setBusy(true);
    setMsg("");
    let slug = createdSlug ?? "";
    if (!slug) {
      const o = await api("POST", "/api/admin/menu/categories", { name });
      if (!o.ok) {
        setBusy(false);
        setMsg(failMessage(o));
        return;
      }
      slug = (o.data as { slug?: string }).slug ?? "";
    }
    if (photoFile && slug) {
      try {
        const payload = cloud ? photoFile : await prepareLocalPhoto(photoFile, 600, 600).catch(() => photoFile);
        const form = new FormData();
        form.set("file", payload);
        form.set("slot", "category");
        form.set("slug", slug);
        const res = await fetch("/api/admin/settings/home-images", { method: "POST", body: form });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || out.ok === false) {
          setCreatedSlug(slug);
          onCreated();
          const reason = res.status === 401 ? "You have been signed out. Sign in again." : out.message || "That did not work. Please try again.";
          setMsg(`Category added, but the photo could not be uploaded: ${reason}. Choose another photo to retry, or click Close.`);
          setBusy(false);
          return;
        }
      } catch {
        setCreatedSlug(slug);
        onCreated();
        setMsg("Category added, but the photo could not be uploaded: No connection. Choose another photo to retry, or click Close.");
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    setName("");
    clearPhoto();
    setCreatedSlug(null);
    onAdded();
  }

  return (
    <div className="space-y-3 rounded-2xl border border-brand/50 bg-surface p-4">
      <h2 className="font-bold">New category</h2>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="New category name"
          className={`${field} min-w-[200px] flex-1`}
          value={name}
          maxLength={60}
          disabled={createdSlug !== null}
          placeholder="e.g. Desserts, Milkshakes"
          onChange={(e) => setName(e.target.value)}
        />
        <button type="button" className="btn btn-primary !min-h-[46px] !rounded-xl" disabled={busy || (!createdSlug && !name.trim())} onClick={add}>
          {busy ? (createdSlug ? "Uploading…" : "Adding…") : createdSlug ? "Retry photo upload" : "Add category"}
        </button>
        <button type="button" className="btn btn-ghost !min-h-[46px] !rounded-xl" onClick={onCancel}>
          {createdSlug ? "Close" : "Cancel"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-ink/50 p-3">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
          <img src={previewUrl} alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-line" />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-medium text-muted">No img</div>
        )}
        <div className="min-w-[200px] flex-1 space-y-1.5">
          <label className="block text-xs font-bold text-muted">
            Category photo (optional · JPEG, PNG or WebP{cloud ? `, min ${MIN_SOURCE.width}×${MIN_SOURCE.height}` : ""})
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="mt-1 block min-h-[38px] w-full text-xs text-text"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) pickPhoto(f);
              }}
            />
          </label>
          {photoFile && (
            <button type="button" className={btn} disabled={busy} onClick={clearPhoto}>
              Remove
            </button>
          )}
        </div>
      </div>
      <Msg text={msg} />
    </div>
  );
}

function CategoryPhotoFields({
  slug,
  name,
  image,
  cloud,
  onChanged,
}: {
  slug: string;
  name: string;
  image: string | null;
  cloud: string | null;
  onChanged: () => void;
}) {
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  const preview = resolveCategoryPhoto(image, cloud);

  async function upload(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      setMsg({ text: `That file is too big. Photos can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
      return;
    }
    setBusy(true);
    setMsg({ text: "Uploading…", good: true });
    try {
      const payload = cloud ? file : await prepareLocalPhoto(file, 600, 600).catch(() => file);
      const form = new FormData();
      form.set("file", payload);
      form.set("slot", "category");
      form.set("slug", slug);
      const res = await fetch("/api/admin/settings/home-images", { method: "POST", body: form });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok !== false) {
        setMsg({ text: "Photo saved.", good: true });
        onChanged();
      } else {
        setMsg({ text: res.status === 401 ? "You have been signed out. Sign in again." : out.message || "That did not work. Please try again." });
      }
    } catch {
      setMsg({ text: "No connection. The photo was not saved." });
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Remove the custom photo for “${name}”?`)) return;
    setBusy(true);
    const o = await api("DELETE", "/api/admin/settings/home-images", { slot: "category", slug });
    setMsg(o.ok ? { text: "Custom photo removed.", good: true } : { text: failMessage(o) });
    if (o.ok) onChanged();
    setBusy(false);
  }

  return (
    <div className="mt-3 rounded-xl border border-line bg-ink/50 p-3">
      <div className="flex flex-wrap items-center gap-3">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- pre-sized circular category preview
          <img src={preview} alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-line" />
        ) : (
          <span className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-muted">Using built-in photo</span>
        )}
        <div className="min-w-[200px] flex-1 space-y-2">
          <label className="block text-xs font-bold text-muted">
            {preview ? "Replace category photo" : "Upload category photo"} (JPEG, PNG or WebP{cloud ? `, min ${MIN_SOURCE.width}×${MIN_SOURCE.height}` : ""})
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="mt-1 block min-h-[38px] w-full text-xs text-text"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
          {image && (
            <button type="button" className={btn} disabled={busy} onClick={remove}>
              Remove custom photo
            </button>
          )}
        </div>
      </div>
      <Msg text={msg.text} good={msg.good} />
    </div>
  );
}

// ---- one category -----------------------------------------------------------------------

function CategoryBlock({
  cat,
  index,
  view,
  matchesItem,
  filtering,
  reload,
}: {
  cat: AdminCategory;
  index: number;
  view: MenuAdminView;
  matchesItem: (i: AdminItem) => boolean;
  filtering: boolean;
  reload: () => void;
}) {
  const items = view.items.filter((i) => i.categoryId === cat.id);
  const shown = items.filter(matchesItem);
  const group = view.optionGroups.find((g) => g.categoryId === cat.id) ?? null;
  const [collapsed, setCollapsed] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [name, setName] = useState(cat.name);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState("");
  const catPhoto = view.categoryImages?.[cat.slug];
  const catPreview = resolveCategoryPhoto(catPhoto, view.photoCloud);

  if (filtering && shown.length === 0) return null;

  async function move(dir: -1 | 1) {
    const ids = view.categories.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    const o = await api("POST", "/api/admin/menu/categories/reorder", { ids });
    if (o.ok) reload();
    else setMsg(failMessage(o));
  }
  async function save(patch: { name?: string; visible?: boolean }) {
    setMsg("");
    const o = await api("PUT", `/api/admin/menu/categories/${cat.id}`, { name: patch.name ?? cat.name, visible: patch.visible ?? cat.visible });
    if (o.ok) {
      setRenaming(false);
      reload();
    } else setMsg(failMessage(o));
  }
  async function remove() {
    if (!window.confirm(`Delete the “${cat.name}” category? This cannot be undone.`)) return;
    const o = await api("DELETE", `/api/admin/menu/categories/${cat.id}`);
    if (o.ok) reload();
    else setMsg(failMessage(o));
  }

  // Signature ensures OptionsEditor cleanly re-syncs if the group is edited/saved/reloaded.
  const groupKey = group
    ? `${group.id}-${group.name}-${group.required}-${group.minPicks}-${group.maxPicks}-${group.options.map((o) => `${o.id}:${o.name}:${o.priceChange}:${o.allergens?.join(",") ?? "null"}`).join("|")}`
    : `none-${cat.id}`;

  return (
    <section aria-labelledby={`cat-${cat.id}`} className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renaming ? (
          <div className="flex flex-1 flex-wrap gap-2">
            <input aria-label="Category name" className={`${field} min-w-[180px] flex-1`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="btn btn-primary !min-h-[44px] !rounded-xl text-sm" onClick={() => save({ name })}>Save</button>
            <button type="button" className={btn} onClick={() => { setRenaming(false); setName(cat.name); }}>Cancel</button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex min-h-[44px] items-center gap-2.5 text-left"
            aria-expanded={!collapsed}
          >
            <span className="text-sm text-muted" aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
            {catPreview && (
              // eslint-disable-next-line @next/next/no-img-element -- pre-sized circular category thumbnail
              <img src={catPreview} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-line" />
            )}
            <h2 id={`cat-${cat.id}`} className="font-display text-2xl sm:text-3xl">
              {cat.name}
            </h2>
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-muted">{shown.length}</span>
            {!cat.visible && <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-[11px] font-extrabold text-black">HIDDEN</span>}
          </button>
        )}

        {!renaming && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className="btn btn-primary !min-h-[40px] !rounded-xl !px-3 !py-1.5 text-xs" onClick={() => { setCollapsed(false); setAdding(true); }}>
              + Add item
            </button>
            <button type="button" className={btn} aria-label={`Move ${cat.name} up`} onClick={() => move(-1)} disabled={index === 0}>▲</button>
            <button type="button" className={btn} aria-label={`Move ${cat.name} down`} onClick={() => move(1)} disabled={index === view.categories.length - 1}>▼</button>
            <button type="button" className={btn} onClick={() => setRenaming(true)}>Rename</button>
            <button
              type="button"
              className={editingPhoto ? "btn btn-primary !min-h-[40px] !rounded-xl !px-3 !py-1.5 text-xs font-bold" : btn}
              aria-expanded={editingPhoto}
              onClick={() => setEditingPhoto((v) => !v)}
            >
              Photo
            </button>
            <button type="button" className={btn} onClick={() => save({ visible: !cat.visible })}>{cat.visible ? "Hide" : "Show"}</button>
            <button type="button" className={btn} onClick={remove}>Delete</button>
          </div>
        )}
      </div>
      {editingPhoto && (
        <CategoryPhotoFields slug={cat.slug} name={cat.name} image={catPhoto ?? null} cloud={view.photoCloud} onChanged={reload} />
      )}
      <Msg text={msg} />

      {!collapsed && (
        <>
          {adding && (
            <div className="mt-3">
              <ItemEditor
                categories={view.categories}
                initial={{ categoryId: cat.id }}
                cloud={view.photoCloud}
                onPhotoChanged={reload}
                onDone={() => { setAdding(false); reload(); }}
                onCancel={() => setAdding(false)}
              />
            </div>
          )}

          <ul className="mt-3 divide-y divide-line border-t border-line">
            {shown.map((it) => (
              <ItemRow key={it.id} it={it} items={items} categories={view.categories} cloud={view.photoCloud} reload={reload} />
            ))}
            {shown.length === 0 && <li className="py-4 text-sm text-muted">No items in this category yet.</li>}
          </ul>

          <OptionsEditor key={groupKey} catId={cat.id} catName={cat.name} group={group} onChanged={reload} />
        </>
      )}
    </section>
  );
}

// ---- one item ----------------------------------------------------------------------------------

function ItemRow({
  it,
  items,
  categories,
  cloud,
  reload,
}: {
  it: AdminItem;
  items: AdminItem[];
  categories: AdminCategory[];
  cloud: string | null;
  reload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const idx = items.findIndex((x) => x.id === it.id);

  async function flag(p: { soldOut?: boolean; visible?: boolean }) {
    setMsg("");
    const o = await api("PATCH", `/api/admin/menu/items/${it.id}`, p);
    if (o.ok) reload();
    else setMsg(failMessage(o));
  }
  async function move(dir: -1 | 1) {
    const ids = items.map((x) => x.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    const o = await api("POST", "/api/admin/menu/items/reorder", { categoryId: it.categoryId, ids });
    if (o.ok) reload();
    else setMsg(failMessage(o));
  }

  const rowImg = resolveMenuItemImage(
    { slug: it.slug, name: it.name, photo: it.photo ? { key: it.photo, alt: it.photoAlt || it.name } : null },
    cloud,
  );

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {rowImg ? (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 thumbnail
            <img src={rowImg.src} alt="" width={72} height={54} className="h-[54px] w-[72px] shrink-0 rounded-xl bg-surface-2 object-cover" />
          ) : (
            <div className="flex h-[54px] w-[72px] shrink-0 items-center justify-center rounded-xl bg-surface-2 text-xs text-muted">No img</div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold text-text">{it.name}</p>
              <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-extrabold text-brand">{formatPenceExact(it.price)}</span>
            </div>
            {it.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{it.description}</p>}
            <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-bold">
              {!it.visible && <span className="rounded-md bg-yellow-400 px-2 py-0.5 text-black">HIDDEN</span>}
              {it.soldOut && <span className="rounded-md bg-red-500 px-2 py-0.5 text-white">SOLD OUT</span>}
              {it.allergens === null && <span className="rounded-md border border-yellow-400/60 bg-yellow-400/10 px-2 py-0.5 text-yellow-300">Allergens missing</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn} aria-label={`Move ${it.name} up`} disabled={idx === 0} onClick={() => move(-1)}>▲</button>
          <button type="button" className={btn} aria-label={`Move ${it.name} down`} disabled={idx === items.length - 1} onClick={() => move(1)}>▼</button>
          <button
            type="button"
            className={`btn !min-h-[40px] !rounded-xl !px-3 !py-1.5 text-xs font-bold ${
              it.soldOut ? "border-red-500/60 bg-red-500/15 text-red-300" : "btn-ghost"
            }`}
            aria-pressed={it.soldOut}
            onClick={() => flag({ soldOut: !it.soldOut })}
          >
            {it.soldOut ? "Back in stock" : "Sold out"}
          </button>
          <button type="button" className={btn} aria-pressed={!it.visible} onClick={() => flag({ visible: !it.visible })}>
            {it.visible ? "Hide" : "Show"}
          </button>
          <button
            type="button"
            className={`btn !min-h-[40px] !rounded-xl !px-3.5 !py-1.5 text-xs font-bold ${editing ? "btn-primary" : "btn-ghost"}`}
            aria-expanded={editing}
            onClick={() => setEditing((e) => !e)}
          >
            {editing ? "Close" : "Edit"}
          </button>
        </div>
      </div>
      <Msg text={msg} />
      {editing && (
        <div className="mt-3">
          <ItemEditor categories={categories} item={it} cloud={cloud} onPhotoChanged={reload} onDone={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}

type Draft = {
  name: string;
  description: string;
  price: string;
  categoryId: number;
  confirmed: boolean;
  allergens: string[];
  tags: string[];
  soldOut: boolean;
  visible: boolean;
};

function ItemEditor({
  categories,
  item,
  initial,
  cloud = null,
  onDone,
  onCancel,
  onPhotoChanged,
}: {
  categories: AdminCategory[];
  item?: AdminItem;
  initial?: { categoryId: number };
  cloud?: string | null;
  onDone: () => void;
  onCancel: () => void;
  onPhotoChanged?: () => void;
}) {
  const [d, setD] = useState<Draft>({
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item ? penceToInput(item.price) : "",
    categoryId: item?.categoryId ?? initial!.categoryId,
    confirmed: item ? item.allergens !== null : false,
    allergens: item?.allergens ?? [],
    tags: item?.dietaryTags ?? [],
    soldOut: item?.soldOut ?? false,
    visible: item?.visible ?? true,
  });
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [pendingAlt, setPendingAlt] = useState("");
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const toggle = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

  function pickPendingPhoto(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      setMsg(`That file is too big. Photos can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
      return;
    }
    setMsg("");
    setPendingPhoto(file);
    setPendingPreview(URL.createObjectURL(file));
  }

  function clearPendingPhoto() {
    setPendingPhoto(null);
    setPendingPreview(null);
  }

  async function save() {
    const price = parsePounds(d.price);
    if (price === null || price < 1) return setMsg("Enter the price in pounds, like 7.99.");
    if (item && (price > item.price * 3 || price * 3 < item.price) && !window.confirm(`The price changes from ${formatPenceExact(item.price)} to ${formatPenceExact(price)}. Is that right?`)) return;
    const body = {
      name: d.name,
      description: d.description,
      price,
      categoryId: d.categoryId,
      allergens: d.confirmed ? ALLERGENS.map((a) => a.key).filter((k) => d.allergens.includes(k)) : null,
      dietaryTags: DIETARY_TAGS.map((t) => t.key).filter((k) => d.tags.includes(k)),
      soldOut: d.soldOut,
      visible: d.visible,
    };
    setBusy(true);
    setMsg("");
    const existingId = item?.id ?? createdId;
    const o =
      existingId !== null
        ? await api("PUT", `/api/admin/menu/items/${existingId}`, body)
        : await api("POST", "/api/admin/menu/items", body);
    if (!o.ok) {
      setBusy(false);
      setMsg(failMessage(o));
      return;
    }
    if (!item && pendingPhoto) {
      const targetId = existingId ?? Number((o.data as { id?: number }).id);
      if (Number.isInteger(targetId) && targetId > 0) {
        try {
          const payload = cloud ? pendingPhoto : await prepareLocalPhoto(pendingPhoto).catch(() => pendingPhoto);
          const form = new FormData();
          form.append("file", payload);
          form.append("alt", pendingAlt);
          const url = cloud ? `/api/admin/menu/items/${targetId}/photo` : `/api/admin/menu/items/${targetId}/local-photo`;
          const res = await fetch(url, { method: "POST", body: form });
          const out = await res.json().catch(() => ({}));
          if (!res.ok || out.ok === false) {
            setCreatedId(targetId);
            onPhotoChanged?.();
            const reason = res.status === 401 ? "You have been signed out. Sign in again." : out.message || "That did not work. Please try again.";
            setMsg(`Item saved, but the photo could not be uploaded: ${reason}. Choose another photo and click Save to retry, or click Cancel.`);
            setBusy(false);
            return;
          }
        } catch {
          setCreatedId(targetId);
          onPhotoChanged?.();
          setMsg("Item saved, but the photo could not be uploaded: No connection. Choose another photo and click Save to retry, or click Cancel.");
          setBusy(false);
          return;
        }
      }
    }
    setBusy(false);
    onDone();
  }
  async function remove() {
    if (!item || !window.confirm(`Delete “${item.name}”? Past orders keep their own record. This cannot be undone. (To just take it off the menu, use Hide.)`)) return;
    const o = await api("DELETE", `/api/admin/menu/items/${item.id}`);
    if (o.ok) onDone();
    else setMsg(failMessage(o));
  }

  const id = `item-${item?.id ?? "new"}-${d.categoryId}`;
  return (
    <div className="space-y-4 rounded-2xl border border-brand/40 bg-ink/60 p-4">
      <h3 className="font-display text-xl text-brand">{item ? `Edit ${item.name}` : "New menu item"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-bold sm:col-span-2">
          Name
          <input className={`${field} mt-1 block w-full font-normal`} value={d.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="block text-sm font-bold sm:col-span-2">
          Description
          <textarea className={`${field} mt-1 block w-full font-normal`} rows={2} value={d.description} maxLength={600} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <label className="block text-sm font-bold">
          Price (£)
          <input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={d.price} placeholder="7.99" onChange={(e) => set({ price: e.target.value })} />
        </label>
        <label className="block text-sm font-bold">
          Category
          <select className={`${field} mt-1 block w-full font-normal`} value={d.categoryId} onChange={(e) => set({ categoryId: Number(e.target.value) })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>

      {item ? (
        <PhotoFields key={`${item.id}-${item.photo ?? ""}-${item.photoAlt ?? ""}`} item={item} cloud={cloud} onChanged={() => onPhotoChanged?.()} />
      ) : (
        <fieldset className="rounded-xl border border-line bg-surface p-3">
          <legend className="px-1 text-sm font-bold">Item Photo</legend>
          <div className="flex flex-wrap items-start gap-4">
            {pendingPreview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
              <img src={pendingPreview} alt={pendingAlt || d.name || "Item preview"} width={180} height={135} className="aspect-[4/3] w-40 shrink-0 rounded-xl object-cover" />
            ) : (
              <p className="text-sm text-muted">No photo selected yet.</p>
            )}
            <div className="min-w-[200px] flex-1 space-y-2.5">
              <label className="block text-xs font-bold text-muted">
                {pendingPreview ? "Choose a different photo" : "Add a photo"} (optional · JPEG, PNG or WebP{cloud ? `, min ${MIN_SOURCE.width}×${MIN_SOURCE.height}` : ""})
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  className="mt-1 block min-h-[42px] w-full text-sm text-text"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) pickPendingPhoto(f);
                  }}
                />
              </label>
              <label className="block text-xs font-bold text-muted">
                Photo alt description (optional)
                <input
                  className={`${field} mt-1 block w-full font-normal`}
                  value={pendingAlt}
                  maxLength={MAX_ALT_LENGTH}
                  placeholder="Double smash burger with melted cheese on a toasted bun"
                  onChange={(e) => setPendingAlt(e.target.value)}
                />
              </label>
              {pendingPhoto && (
                <button type="button" className={btn} disabled={busy} onClick={clearPendingPhoto}>
                  Clear selected photo
                </button>
              )}
            </div>
          </div>
        </fieldset>
      )}

      <AllergenFields id={id} confirmed={d.confirmed} selected={d.allergens} subject="this item" onChange={(p) => set(p)} />

      <fieldset>
        <legend className="text-sm font-bold">Dietary tags</legend>
        <div className="mt-1 flex flex-wrap gap-x-4">
          {DIETARY_TAGS.map((t) => (
            <label key={t.key} className="flex min-h-[42px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={d.tags.includes(t.key)} onChange={() => set({ tags: toggle(d.tags, t.key) })} /> {t.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-[42px] items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={d.visible} onChange={(e) => set({ visible: e.target.checked })} /> Shown on the menu
        </label>
        <label className="flex min-h-[42px] items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={d.soldOut} onChange={(e) => set({ soldOut: e.target.checked })} /> Sold out
        </label>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className="btn btn-primary !min-h-[46px] !rounded-xl" disabled={busy} onClick={save}>
          {busy ? "Saving…" : item || createdId !== null ? "Save changes" : "Add item"}
        </button>
        <button type="button" className="btn btn-ghost !min-h-[46px] !rounded-xl" onClick={onCancel}>Cancel</button>
        {item && <button type="button" className="btn btn-ghost !min-h-[46px] !rounded-xl text-red-300 hover:border-red-400" onClick={remove}>Delete item</button>}
      </div>
      <Msg text={msg} />
    </div>
  );
}

// ---- options ("Make it a Meal") ---------------------------------------------------------------------

type OptRow = { name: string; price: string; confirmed: boolean; allergens: string[] };
type OptDraft = { name: string; required: boolean; minPicks: string; maxPicks: string; options: OptRow[] };
const newOpt = (): OptRow => ({ name: "", price: "0.00", confirmed: false, allergens: [] });
const toDraft = (g: AdminOptionGroup | null): OptDraft =>
  g
    ? {
        name: g.name,
        required: g.required,
        minPicks: String(g.minPicks),
        maxPicks: String(g.maxPicks),
        options: g.options.map((o) => ({
          name: o.name,
          price: penceToInput(o.priceChange),
          confirmed: o.allergens !== null,
          allergens: o.allergens ?? [],
        })),
      }
    : { name: "", required: false, minPicks: "0", maxPicks: "1", options: [newOpt()] };

function OptionsEditor({ catId, catName, group, onChanged }: { catId: number; catName: string; group: AdminOptionGroup | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<OptDraft>(() => toDraft(group));
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);

  async function save() {
    const options = d.options.map((o) => ({
      name: o.name,
      priceChange: parsePounds(o.price),
      allergens: o.confirmed ? ALLERGENS.map((a) => a.key).filter((k) => o.allergens.includes(k)) : null,
    }));
    if (options.some((o) => o.priceChange === null)) return setMsg({ text: "Enter each extra price in pounds, like 3.49 (or 0 for no charge)." });
    const min = Number(d.minPicks);
    const max = Number(d.maxPicks);
    if (!Number.isInteger(min) || !Number.isInteger(max)) return setMsg({ text: "Use whole numbers for the minimum and maximum." });
    setBusy(true);
    const o = await api("PUT", `/api/admin/menu/options/${catId}`, { name: d.name, required: d.required, minPicks: min, maxPicks: max, options });
    setBusy(false);
    if (o.ok) {
      setMsg({ text: "Options saved.", good: true });
      onChanged();
    } else setMsg({ text: failMessage(o) });
  }
  async function remove() {
    if (!window.confirm(`Remove the options from ${catName}?`)) return;
    const o = await api("DELETE", `/api/admin/menu/options/${catId}`);
    if (o.ok) {
      setD(toDraft(null));
      setOpen(false);
      onChanged();
    } else setMsg({ text: failMessage(o) });
  }
  const setOpt = (i: number, p: Partial<OptRow>) => setD((x) => ({ ...x, options: x.options.map((o, n) => (n === i ? { ...o, ...p } : o)) }));

  return (
    <div className="mt-3 border-t border-line pt-3">
      <button type="button" className={btn} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {group ? `Meal / add-on options: ${group.name} (${group.options.length})` : "+ Add category options (e.g. Make it a Meal)"}
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-2xl border border-line bg-ink/60 p-4">
          <p className="text-xs text-muted">Options apply to every item in {catName}. Customers pick between the minimum and maximum number of choices.</p>
          <label className="block text-sm font-bold">
            Group name
            <input className={`${field} mt-1 block w-full font-normal`} value={d.name} maxLength={60} placeholder="Make it a Meal" onChange={(e) => setD({ ...d, name: e.target.value })} />
          </label>
          <label className="flex min-h-[42px] items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={d.required} onChange={(e) => setD({ ...d, required: e.target.checked })} /> Customers must choose one
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-bold">Fewest to pick<input inputMode="numeric" className={`${field} mt-1 block w-full font-normal`} value={d.minPicks} onChange={(e) => setD({ ...d, minPicks: e.target.value })} /></label>
            <label className="block text-sm font-bold">Most to pick<input inputMode="numeric" className={`${field} mt-1 block w-full font-normal`} value={d.maxPicks} onChange={(e) => setD({ ...d, maxPicks: e.target.value })} /></label>
          </div>
          <ul className="space-y-2.5">
            {d.options.map((o, i) => (
              <li key={i} className="space-y-2 rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-[160px] flex-1 text-xs font-bold text-muted">
                    Option
                    <input className={`${field} mt-1 block w-full font-normal`} value={o.name} maxLength={60} placeholder="Regular meal (fries + drink)" onChange={(e) => setOpt(i, { name: e.target.value })} />
                  </label>
                  <label className="w-28 text-xs font-bold text-muted">
                    Extra (£)
                    <input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={o.price} onChange={(e) => setOpt(i, { price: e.target.value })} />
                  </label>
                  <button type="button" className={btn} aria-label={`Remove option ${i + 1}`} onClick={() => setD((x) => ({ ...x, options: x.options.filter((_, n) => n !== i) }))}>
                    Remove
                  </button>
                </div>
                <details>
                  <summary className={`cursor-pointer text-xs font-bold ${o.confirmed ? "text-muted" : "text-yellow-300"}`}>
                    Allergens: {o.confirmed ? (o.allergens.length ? ALLERGENS.filter((a) => o.allergens.includes(a.key)).map((a) => a.label).join(", ") : "none of the 14 (confirmed)") : "NOT ENTERED YET — tap to set"}
                  </summary>
                  <AllergenFields id={`cat-${catId}-opt-${i}`} confirmed={o.confirmed} selected={o.allergens} subject="this option" onChange={(p) => setOpt(i, p)} />
                </details>
              </li>
            ))}
          </ul>
          <button type="button" className={btn} onClick={() => setD((x) => ({ ...x, options: [...x.options, newOpt()] }))}>+ Add another option</button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary !min-h-[44px] !rounded-xl text-sm" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save options"}</button>
            {group && <button type="button" className={btn} onClick={remove}>Remove options</button>}
          </div>
          <Msg text={msg.text} good={msg.good} />
        </div>
      )}
    </div>
  );
}

const toggleKey = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

function AllergenFields({
  id,
  confirmed,
  selected,
  subject,
  onChange,
}: {
  id: string;
  confirmed: boolean;
  selected: string[];
  subject: string;
  onChange: (p: { confirmed?: boolean; allergens?: string[] }) => void;
}) {
  return (
    <fieldset className="mt-2 rounded-xl border border-line bg-surface p-3">
      <legend className="px-1 text-sm font-bold">Allergens (UK 14)</legend>
      <div className="space-y-1 text-sm">
        <label className="flex min-h-[40px] items-center gap-2">
          <input type="radio" name={`${id}-conf`} className="h-4 w-4" checked={!confirmed} onChange={() => onChange({ confirmed: false })} />
          <span>Not entered yet (site asks customer to check before ordering)</span>
        </label>
        <label className="flex min-h-[40px] items-center gap-2">
          <input type="radio" name={`${id}-conf`} className="h-4 w-4" checked={confirmed} onChange={() => onChange({ confirmed: true })} />
          <span>Confirmed — tick everything {subject} contains</span>
        </label>
      </div>
      {confirmed && (
        <>
          <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {ALLERGENS.map((a) => (
              <label key={a.key} className="flex min-h-[38px] items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={selected.includes(a.key)} onChange={() => onChange({ allergens: toggleKey(selected, a.key) })} />
                <span>{a.label}</span>
              </label>
            ))}
          </div>
          {selected.length === 0 && (
            <p className="mt-2 text-xs text-yellow-300">
              Nothing ticked means “contains none of the 14”. Only confirm that if you have checked every ingredient{subject === "this option" ? " in this option" : ""}.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

/** Resize and center-crop a photo to WebP in-browser for built-in DB storage when Cloudinary is not configured. */
async function prepareLocalPhoto(file: File, targetW = 800, targetH = 600): Promise<File> {
  if (typeof document === "undefined") return file;
  const bitmap = await createImageBitmap(file);
  try {
    const targetRatio = targetW / targetH;
    const srcRatio = bitmap.width / bitmap.height;
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;
    if (srcRatio > targetRatio) {
      sw = Math.round(bitmap.height * targetRatio);
      sx = Math.round((bitmap.width - sw) / 2);
    } else {
      sh = Math.round(bitmap.width / targetRatio);
      sy = Math.round((bitmap.height - sh) / 2);
    }
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, targetW, targetH);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob) return file;
    return new File([blob], "photo.webp", { type: "image/webp" });
  } finally {
    bitmap.close();
  }
}

function PhotoFields({ item, cloud, onChanged }: { item: AdminItem; cloud: string | null; onChanged: () => void }) {
  const [alt, setAlt] = useState(item.photoAlt ?? "");
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  const cloudinaryUrl = `/api/admin/menu/items/${item.id}/photo`;
  const localUrl = `/api/admin/menu/items/${item.id}/local-photo`;
  const resolved = resolveMenuItemImage(
    { slug: item.slug, name: item.name, photo: item.photo ? { key: item.photo, alt: item.photoAlt || item.name } : null },
    cloud,
  );
  const hasCustom = Boolean(item.photo && (isLocalPhotoId(item.photo) || cloud));

  async function upload(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) return setMsg({ text: `That file is too big. Photos can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
    setBusy(true);
    setMsg({ text: "Uploading…", good: true });
    try {
      const payload = cloud ? file : await prepareLocalPhoto(file).catch(() => file);
      const form = new FormData();
      form.append("file", payload);
      form.append("alt", alt);
      const res = await fetch(cloud ? cloudinaryUrl : localUrl, { method: "POST", body: form });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok !== false) {
        setMsg({ text: "Photo saved.", good: true });
        onChanged();
      } else setMsg({ text: res.status === 401 ? "You have been signed out. Sign in again." : out.message || "That did not work. Please try again." });
    } catch {
      setMsg({ text: "No connection. The photo was not saved." });
    }
    setBusy(false);
  }
  async function saveAlt() {
    setBusy(true);
    const o = await api("PUT", cloudinaryUrl, { alt: alt.trim() || null });
    setBusy(false);
    if (o.ok) {
      setMsg({ text: "Description saved.", good: true });
      onChanged();
    } else setMsg({ text: failMessage(o) });
  }
  async function remove() {
    if (!window.confirm("Remove this custom photo?")) return;
    setBusy(true);
    const o = await api("DELETE", isLocalPhotoId(item.photo) ? localUrl : cloudinaryUrl);
    setBusy(false);
    if (o.ok) {
      setAlt("");
      setMsg({ text: "Custom photo removed.", good: true });
      onChanged();
    } else setMsg({ text: failMessage(o) });
  }
  return (
    <fieldset className="rounded-xl border border-line bg-surface p-3">
      <legend className="px-1 text-sm font-bold">Item Photo</legend>
      <div className="flex flex-wrap items-start gap-4">
        {resolved ? (
          <div className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 4:3 preview */}
            <img src={resolved.src} srcSet={resolved.srcSet} sizes="180px" alt={resolved.alt} width={180} height={135} className="aspect-[4/3] w-40 rounded-xl object-cover" />
            <p className="mt-1 text-[11px] font-bold text-muted">
              {resolved.source === "builtin" ? "Built-in photo" : resolved.source === "local" ? "Custom uploaded photo" : "Cloudinary photo"}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">No photo yet.</p>
        )}
        <div className="min-w-[200px] flex-1 space-y-2.5">
          <label className="block text-xs font-bold text-muted">
            {resolved ? "Upload new photo" : "Add a photo"} (JPEG, PNG or WebP{cloud ? `, min ${MIN_SOURCE.width}×${MIN_SOURCE.height}` : ""})
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="mt-1 block min-h-[42px] w-full text-sm text-text"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
          <label className="block text-xs font-bold text-muted">
            Photo alt description (optional)
            <input
              className={`${field} mt-1 block w-full font-normal`}
              value={alt}
              maxLength={MAX_ALT_LENGTH}
              placeholder="Double smash burger with melted cheese on a toasted bun"
              onChange={(e) => setAlt(e.target.value)}
            />
          </label>
          {hasCustom && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} disabled={busy} onClick={saveAlt}>Save description</button>
              <button type="button" className={btn} disabled={busy} onClick={remove}>Remove custom photo</button>
            </div>
          )}
        </div>
      </div>
      <Msg text={msg.text} good={msg.good} />
    </fieldset>
  );
}
