"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { dayName, validateWindows, type HoursWindow } from "@/lib/admin/hours-validate";
import { formatPenceExact, parsePounds, penceToInput } from "@/lib/money";
import type { ClosureView, General, SettingsView, ZoneRow } from "@/lib/admin/settings";
import { phoneDisplay, type Contact } from "@/lib/contact-format";
import { bannerUrl, isLocalPhotoId, localPhotoUrl, photoUrl, squareUrl } from "@/lib/photos/keys";
import { AdminSkeleton } from "@/components/loading-ui";
import { api, emitAdminEvent, failMessage, field, Msg, PageHeader, Section } from "./ui";

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

type TabId = "status" | "hours" | "zones" | "orders" | "branding";
const TABS: { id: TabId; label: string }[] = [
  { id: "status", label: "Status & Notice" },
  { id: "hours", label: "Opening Hours" },
  { id: "zones", label: "Delivery Zones" },
  { id: "orders", label: "Prep & Cash" },
  { id: "branding", label: "Shop Info & Photos" },
];

const isTab = (v: string | null): v is TabId => TABS.some((t) => t.id === v);

export function SettingsPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: TabId = isTab(tabParam) ? tabParam : "status";

  const [view, setView] = useState<SettingsView | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  const applyView = (data: SettingsView) => {
    setView(data);
    setVersion((v) => v + 1);
    emitAdminEvent("fh:shop-status", { open: data.status.open, reason: data.status.reason });
  };

  const load = useCallback(async () => {
    const o = await api("GET", "/api/admin/settings");
    if (o.ok) applyView(o.data as unknown as SettingsView);
    else setError(failMessage(o));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = await api("GET", "/api/admin/settings");
      if (cancelled) return;
      if (o.ok) applyView(o.data as unknown as SettingsView);
      else setError(failMessage(o));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectTab = (id: TabId) => {
    const p = new URLSearchParams(searchParams.toString());
    if (id === "status") p.delete("tab");
    else p.set("tab", id);
    const qs = p.toString();
    router.replace(qs ? `/admin/settings?${qs}` : "/admin/settings", { scroll: false });
  };

  if (error) {
    return (
      <div className="p-6">
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-300">
          {error} <Link href="/admin/login" className="underline">Sign in</Link>
        </p>
      </div>
    );
  }
  if (!view) return <AdminSkeleton label="Loading shop settings…" />;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader title="Shop Settings" subtitle="Manage opening hours, delivery postcodes, order rules, and storefront branding." />

      <StatusBanner view={view} />

      {/* Section tabs */}
      <nav aria-label="Settings sections" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-4 text-sm font-bold transition ${
                active ? "border-brand bg-brand text-black shadow-sm" : "border-line bg-surface text-text hover:border-brand/60"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      <div className="space-y-5">
        {activeTab === "status" && (
          <>
            <PauseSection key={`pause-${version}`} general={view.general} onSaved={load} />
            <NoticeSection key={`notice-${version}`} general={view.general} onSaved={load} />
          </>
        )}

        {activeTab === "hours" && (
          <>
            <HoursSection key={`hours-${version}`} initial={view.hours} onSaved={load} />
            <ClosuresSection closures={view.closures} onChanged={load} />
          </>
        )}

        {activeTab === "zones" && <ZonesSection zones={view.zones} version={version} onChanged={load} />}

        {activeTab === "orders" && <GeneralSection key={`gen-${version}`} general={view.general} onSaved={load} />}

        {activeTab === "branding" && (
          <>
            <ContactSection key={`contact-${version}`} contact={view.contact} confirmed={view.contactConfirmed} onSaved={load} />
            <HomeImagesSection />
          </>
        )}
      </div>
    </div>
  );
}

function StatusBanner({ view }: { view: SettingsView }) {
  const s = view.status;
  const text =
    s.reason === "open" ? "Open now: customers can place orders."
    : s.reason === "paused" ? "Paused: customers cannot order until you resume."
    : s.reason === "no_hours" ? "No opening hours are set, so customers cannot order yet."
    : s.reason === "closure" ? "Closed today (scheduled closed day): customers cannot order."
    : "Closed right now (outside weekly opening hours): customers cannot order.";
  return (
    <div className="space-y-2">
      <p
        role="status"
        className={`rounded-2xl border px-4 py-3 text-sm font-bold ${
          s.open ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300" : "border-yellow-400/50 bg-yellow-400/10 text-yellow-300"
        }`}
      >
        {text}
      </p>
      {view.zones.filter((z) => z.active).length === 0 && (
        <p className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-muted">
          No active delivery zones: delivery is unavailable until you activate one (collection still works).
        </p>
      )}
    </div>
  );
}

// ---- pause ---------------------------------------------------------------------

function PauseSection({ general, onSaved }: { general: General; onSaved: () => void }) {
  const [message, setMessage] = useState(general.pausedMessage ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  async function set(paused: boolean) {
    setBusy(true);
    setMsg({ text: "" });
    const o = await api("PUT", "/api/admin/settings/pause", { paused, message });
    if (o.ok) {
      setMsg({ text: paused ? "Online orders paused." : "Online orders resumed.", good: true });
      onSaved();
    } else setMsg({ text: failMessage(o) });
    setBusy(false);
  }
  return (
    <Section id="pause-h" title="Pause online orders" hint="Stops new orders straight away. Existing orders are unaffected.">
      <label htmlFor="pause-message" className="block text-sm font-bold">Message shown to customers while paused</label>
      <input
        id="pause-message"
        className={`${field} mt-1.5 w-full`}
        value={message}
        maxLength={200}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="We are very busy, back at 8pm"
      />
      <div className="mt-3">
        {general.paused ? (
          <button type="button" className="btn btn-primary w-full !rounded-xl sm:w-auto" disabled={busy} onClick={() => set(false)}>
            Resume orders
          </button>
        ) : (
          <button type="button" className="btn btn-ghost w-full !rounded-xl border-yellow-400/60 text-yellow-300 sm:w-auto" disabled={busy} onClick={() => set(true)}>
            Pause orders now
          </button>
        )}
      </div>
      <Msg text={msg.text} good={msg.good} />
    </Section>
  );
}

// ---- site-wide notice bar ---------------------------------------------------------------

function NoticeSection({ general, onSaved }: { general: General; onSaved: () => void }) {
  const [text, setText] = useState(general.noticeBar ?? "");
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  async function save(next: string) {
    setBusy(true);
    const o = await api("PUT", "/api/admin/settings/notice", { text: next.trim() || null });
    setMsg(o.ok ? { text: next.trim() ? "Notice bar saved." : "Notice bar removed.", good: true } : { text: failMessage(o) });
    if (o.ok) onSaved();
    setBusy(false);
  }
  return (
    <Section id="notice-h" title="Website notice bar" hint="Short announcement shown in an orange banner at the top of every public page (e.g. “Closed this Sunday”). Leave empty to hide.">
      <label className="block text-sm font-bold">
        Banner message
        <input className={`${field} mt-1.5 block w-full font-normal`} value={text} maxLength={200} placeholder="No notice" onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary !rounded-xl" disabled={busy} onClick={() => save(text)}>
          {busy ? "Saving…" : "Save notice"}
        </button>
        {general.noticeBar && (
          <button type="button" className="btn btn-ghost !rounded-xl" disabled={busy} onClick={() => { setText(""); void save(""); }}>
            Remove notice
          </button>
        )}
      </div>
      <Msg text={msg.text} good={msg.good} />
    </Section>
  );
}

// ---- opening hours -----------------------------------------------------------------

function HoursSection({ initial, onSaved }: { initial: HoursWindow[]; onSaved: () => void }) {
  const [windows, setWindows] = useState<HoursWindow[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const problem = validateWindows(windows);
  const patch = (i: number, p: Partial<HoursWindow>) => setWindows((ws) => ws.map((w, n) => (n === i ? { ...w, ...p } : w)));

  async function save() {
    if (problem) return setMsg({ text: problem });
    setBusy(true);
    const o = await api("PUT", "/api/admin/settings/hours", { windows });
    setMsg(o.ok ? { text: "Opening hours saved.", good: true } : { text: failMessage(o) });
    if (o.ok) onSaved();
    setBusy(false);
  }
  const copyToAll = (weekday: number) =>
    setWindows((ws) => {
      const src = ws.filter((w) => w.weekday === weekday);
      return [...ws.filter((w) => w.weekday === weekday), ...[0, 1, 2, 3, 4, 5, 6].filter((d) => d !== weekday).flatMap((d) => src.map((w) => ({ ...w, weekday: d })))];
    });

  return (
    <Section id="hours-h" title="Weekly opening hours" hint="UK time. If a closing time is at or before opening time, it runs past midnight into the next day.">
      <ul className="space-y-2.5">
        {MON_FIRST.map((d) => {
          const mine = windows.map((w, i) => ({ w, i })).filter((x) => x.w.weekday === d);
          return (
            <li key={d} className="rounded-xl border border-line bg-ink/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-text">{dayName(d)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {mine.length === 0 && <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-muted">Closed</span>}
                  <button
                    type="button"
                    className="btn btn-ghost !min-h-[38px] !rounded-lg !px-3 !py-1 text-xs"
                    onClick={() => setWindows((ws) => [...ws, { weekday: d, opensAt: "15:00", closesAt: "23:00" }])}
                  >
                    {mine.length ? "+ Split shift" : "Open this day"}
                  </button>
                  {mine.length > 0 && (
                    <button type="button" className="btn btn-ghost !min-h-[38px] !rounded-lg !px-3 !py-1 text-xs" onClick={() => copyToAll(d)}>
                      Copy to all days
                    </button>
                  )}
                </div>
              </div>
              {mine.map(({ w, i }) => (
                <div key={i} className="mt-2.5 flex flex-wrap items-end gap-2">
                  <label className="text-xs font-bold text-muted">
                    Opens
                    <input type="time" aria-label={`${dayName(d)} opens`} className={`${field} mt-1 block`} value={w.opensAt} onChange={(e) => patch(i, { opensAt: e.target.value })} />
                  </label>
                  <label className="text-xs font-bold text-muted">
                    Closes
                    <input type="time" aria-label={`${dayName(d)} closes`} className={`${field} mt-1 block`} value={w.closesAt} onChange={(e) => patch(i, { closesAt: e.target.value })} />
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost !min-h-[46px] !rounded-xl !px-3 text-xs"
                    onClick={() => setWindows((ws) => ws.filter((_, n) => n !== i))}
                    aria-label={`Remove ${dayName(d)} period`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      {problem && <Msg text={problem} />}
      {windows.length === 0 && <p className="mt-3 rounded-xl border border-yellow-400/50 bg-yellow-400/10 p-3 text-sm text-yellow-300">With no opening hours, customers cannot order.</p>}
      <button type="button" className="btn btn-primary mt-4 w-full !rounded-xl sm:w-auto" disabled={busy || !!problem} onClick={save}>
        {busy ? "Saving…" : "Save opening hours"}
      </button>
      {!problem && <Msg text={msg.text} good={msg.good} />}
    </Section>
  );
}

// ---- closures ----------------------------------------------------------------------

function ClosuresSection({ closures, onChanged }: { closures: ClosureView[]; onChanged: () => void }) {
  const [day, setDay] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  async function add() {
    setMsg("");
    const o = await api("POST", "/api/admin/settings/closures", { day, reason: reason || undefined });
    if (o.ok) {
      setDay("");
      setReason("");
      onChanged();
    } else setMsg(failMessage(o));
  }
  async function remove(id: number) {
    const o = await api("DELETE", `/api/admin/settings/closures/${id}`);
    if (o.ok) onChanged();
    else setMsg(failMessage(o));
  }
  return (
    <Section id="closures-h" title="Upcoming closed days" hint="Bank holidays or one-off closures. These override weekly hours.">
      {closures.length === 0 ? (
        <p className="text-sm text-muted">No upcoming closed days scheduled.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-ink/50 px-3">
          {closures.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>
                <strong>{new Date(`${c.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</strong>
                {c.reason ? ` · ${c.reason}` : ""}
              </span>
              <button type="button" className="btn btn-ghost !min-h-[38px] !rounded-lg !px-3 !py-1 text-xs" onClick={() => remove(c.id)} aria-label={`Remove closed day ${c.day}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-2.5">
        <label className="text-xs font-bold text-muted">
          Date
          <input type="date" className={`${field} mt-1 block`} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="min-w-[180px] flex-1 text-xs font-bold text-muted">
          Reason (optional)
          <input className={`${field} mt-1 block w-full`} value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Eid, Christmas Day" />
        </label>
        <button type="button" className="btn btn-primary !min-h-[46px] !rounded-xl" disabled={!day} onClick={add}>
          Add closed day
        </button>
      </div>
      <Msg text={msg} />
    </Section>
  );
}

// ---- prep time + cash limits ----------------------------------------------------------

function GeneralSection({ general, onSaved }: { general: General; onSaved: () => void }) {
  const [prep, setPrep] = useState(String(general.defaultPrepMinutes));
  const [cashMax, setCashMax] = useState(general.cashMaxPence === null ? "" : penceToInput(general.cashMaxPence));
  const [perPhone, setPerPhone] = useState(String(general.cashDailyCapPerPhone));
  const [perIp, setPerIp] = useState(String(general.cashDailyCapPerIp));
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);

  async function save() {
    const cashMaxPence = cashMax.trim() === "" ? null : parsePounds(cashMax);
    if (cashMax.trim() !== "" && cashMaxPence === null) return setMsg({ text: "Enter the cash limit in pounds, like 40 or 40.00." });
    const nums = [Number(prep), Number(perPhone), Number(perIp)];
    if (nums.some((n) => !Number.isInteger(n))) return setMsg({ text: "Use whole numbers for minutes and limits." });
    setBusy(true);
    const o = await api("PUT", "/api/admin/settings/general", { defaultPrepMinutes: nums[0], cashMaxPence, cashDailyCapPerPhone: nums[1], cashDailyCapPerIp: nums[2] });
    setMsg(o.ok ? { text: "Prep time and cash limits saved.", good: true } : { text: failMessage(o) });
    if (o.ok) onSaved();
    setBusy(false);
  }
  return (
    <Section id="general-h" title="Preparation time & cash order rules" hint="Default prep time shown on the order board, plus fraud protection limits for cash-on-delivery orders.">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-bold">
          Usual preparation time (minutes)
          <input inputMode="numeric" className={`${field} mt-1.5 block w-full font-normal`} value={prep} onChange={(e) => setPrep(e.target.value)} />
        </label>
        <label className="text-sm font-bold">
          Largest cash order (£)
          <input inputMode="decimal" className={`${field} mt-1.5 block w-full font-normal`} value={cashMax} onChange={(e) => setCashMax(e.target.value)} placeholder="No limit" />
        </label>
        <label className="text-sm font-bold">
          Cash orders per phone number / day
          <input inputMode="numeric" className={`${field} mt-1.5 block w-full font-normal`} value={perPhone} onChange={(e) => setPerPhone(e.target.value)} />
        </label>
        <label className="text-sm font-bold">
          Cash orders per device/network / day
          <input inputMode="numeric" className={`${field} mt-1.5 block w-full font-normal`} value={perIp} onChange={(e) => setPerIp(e.target.value)} />
        </label>
      </div>
      <p className="mt-2.5 text-xs text-muted">Leave the cash limit empty for no maximum. Daily caps protect against fake cash orders.</p>
      <button type="button" className="btn btn-primary mt-4 w-full !rounded-xl sm:w-auto" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save rules"}
      </button>
      <Msg text={msg.text} good={msg.good} />
    </Section>
  );
}

// ---- shop contact and company details ---------------------------------------------------

function ContactSection({ contact, confirmed, onSaved }: { contact: Contact; confirmed: boolean; onSaved: () => void }) {
  const [f, setF] = useState({
    legalName: contact.legalName ?? "",
    phone: phoneDisplay(contact.phone),
    email: contact.email,
    street: contact.street,
    locality: contact.locality,
    postcode: contact.postcode,
    companyNumber: contact.companyNumber ?? "",
    registeredOffice: contact.registeredOffice ?? "",
    vatNumber: contact.vatNumber ?? "",
  });
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save() {
    setBusy(true);
    const o = await api("PUT", "/api/admin/settings/contact", {
      ...f,
      legalName: f.legalName || null,
      companyNumber: f.companyNumber || null,
      registeredOffice: f.registeredOffice || null,
      vatNumber: f.vatNumber || null,
    });
    setMsg(o.ok ? { text: "Shop & company details saved.", good: true } : { text: failMessage(o) });
    if (o.ok) onSaved();
    setBusy(false);
  }
  const lbl = "block text-sm font-bold";
  const inp = `${field} mt-1.5 block w-full font-normal`;
  return (
    <Section id="contact-h" title="Shop & company details" hint="Used in the footer, contact page, emails, receipts, and Google structured data. Keep name, address, and phone identical to your Google Business Profile.">
      {!confirmed && (
        <p role="note" className="mb-4 rounded-xl border border-yellow-400/50 bg-yellow-400/10 p-3 text-sm text-yellow-300">
          Review these starting details and press Save once to confirm them.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={lbl}>Phone<input inputMode="tel" autoComplete="off" className={inp} value={f.phone} onChange={set("phone")} /></label>
        <label className={lbl}>Customer email<input type="email" inputMode="email" autoComplete="off" className={inp} value={f.email} onChange={set("email")} /></label>
        <label className={lbl}>Street address<input autoComplete="off" className={inp} value={f.street} maxLength={100} onChange={set("street")} /></label>
        <label className={lbl}>Town / City<input autoComplete="off" className={inp} value={f.locality} maxLength={60} onChange={set("locality")} /></label>
        <label className={lbl}>Postcode<input autoComplete="off" autoCapitalize="characters" className={inp} value={f.postcode} onChange={set("postcode")} /></label>
      </div>
      <h3 className="mt-6 border-t border-line pt-4 text-sm font-extrabold uppercase tracking-wider text-muted">Company legal details (footer &amp; legal pages)</h3>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <label className={`${lbl} sm:col-span-2`}>Exact legal business name<input autoComplete="off" className={inp} value={f.legalName} maxLength={120} placeholder="As registered at Companies House" onChange={set("legalName")} /></label>
        <label className={lbl}>Companies House number<input autoComplete="off" className={inp} value={f.companyNumber} placeholder="12345678" onChange={set("companyNumber")} /></label>
        <label className={lbl}>VAT number (if registered)<input autoComplete="off" className={inp} value={f.vatNumber} placeholder="GB123456789" onChange={set("vatNumber")} /></label>
        <label className={`${lbl} sm:col-span-2`}>Registered office address<input autoComplete="off" className={inp} value={f.registeredOffice} maxLength={250} onChange={set("registeredOffice")} /></label>
      </div>
      <button type="button" className="btn btn-primary mt-4 w-full !rounded-xl sm:w-auto" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save details"}
      </button>
      <Msg text={msg.text} good={msg.good} />
    </Section>
  );
}

// ---- home page images (supports Cloudinary AND built-in DB storage fallback) ------------

async function prepareLocalHomePhoto(file: File, shape: "round" | "wide" | "square"): Promise<File> {
  if (typeof document === "undefined") return file;
  const bitmap = await createImageBitmap(file);
  try {
    const targetW = shape === "wide" ? 1280 : 600;
    const targetH = shape === "wide" ? 720 : 600;
    const targetRatio = targetW / targetH;
    const srcRatio = bitmap.width / bitmap.height;
    let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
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
    return new File([blob], "home-photo.webp", { type: "image/webp" });
  } finally {
    bitmap.close();
  }
}

type HomeImagesData = {
  images: { hero: { key: string; alt: string } | null; banner: string | null; categories: Record<string, string> };
  categories: { slug: string; name: string }[];
  photoCloud: string | null;
};

function HomeImagesSection() {
  const [data, setData] = useState<HomeImagesData | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(() => setRefresh((n) => n + 1), []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = await api("GET", "/api/admin/settings/home-images");
      if (cancelled) return;
      if (o.ok) setData(o.data as unknown as HomeImagesData);
      else setError(failMessage(o));
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  if (error) return <Section id="homeimg-h" title="Home page images"><Msg text={error} /></Section>;
  if (!data) return <Section id="homeimg-h" title="Home page images"><p className="text-sm text-muted" role="status">Loading…</p></Section>;
  return (
    <Section id="homeimg-h" title="Home page images" hint="Customize the hero backdrop, banner, or category circles. Leaving a slot empty uses the built-in studio artwork automatically.">
      <div className="space-y-4">
        <HomeImageSlot label="Hero background picture (wide 16:9, dark on left for headline text)" slot={{ slot: "hero" }} image={data.images.hero?.key ?? null} cloud={data.photoCloud} shape="wide" onChanged={load} />
        <HomeImageSlot label="Wide showcase banner" slot={{ slot: "banner" }} image={data.images.banner} cloud={data.photoCloud} shape="wide" onChanged={load} />
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted">Category circle photos</h3>
          <ul className="mt-2.5 grid gap-3 sm:grid-cols-2">
            {data.categories.map((c) => (
              <li key={c.slug}>
                <HomeImageSlot label={c.name} slot={{ slot: "category", slug: c.slug }} image={data.images.categories[c.slug] ?? null} cloud={data.photoCloud} shape="round" onChanged={load} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

function resolveHomeSlotPreview(image: string | null, cloud: string | null, shape: "round" | "wide" | "square"): string {
  if (!image) return "";
  if (isLocalPhotoId(image)) return localPhotoUrl(image);
  if (!cloud) return "";
  return shape === "wide" ? bannerUrl(cloud, image, 400) : shape === "square" ? squareUrl(cloud, image, 400) : photoUrl(cloud, image, 400);
}

function HomeImageSlot({
  label,
  slot,
  image,
  cloud,
  shape,
  onChanged,
}: {
  label: string;
  slot: { slot: "hero" } | { slot: "banner" } | { slot: "category"; slug: string };
  image: string | null;
  cloud: string | null;
  shape: "round" | "wide" | "square";
  onChanged: () => void;
}) {
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  const preview = resolveHomeSlotPreview(image, cloud, shape);

  async function send(file: File) {
    setBusy(true);
    setMsg({ text: "Uploading…", good: true });
    try {
      const payload = cloud ? file : await prepareLocalHomePhoto(file, shape).catch(() => file);
      const form = new FormData();
      form.set("file", payload);
      form.set("slot", slot.slot);
      if (slot.slot === "category") form.set("slug", slot.slug);
      const res = await fetch("/api/admin/settings/home-images", { method: "POST", body: form });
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

  async function remove() {
    if (!window.confirm("Remove this custom photo and restore the built-in picture?")) return;
    setBusy(true);
    // Fixed: send exact slot.slot ("hero" | "banner") instead of always sending "hero".
    const payload = slot.slot === "category" ? { slot: "category", slug: slot.slug } : { slot: slot.slot };
    const o = await api("DELETE", "/api/admin/settings/home-images", payload);
    setMsg(o.ok ? { text: "Custom photo removed.", good: true } : { text: failMessage(o) });
    if (o.ok) onChanged();
    setBusy(false);
  }

  return (
    <div className="rounded-xl border border-line bg-ink/50 p-3">
      <p className="text-sm font-bold">{label}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-3">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- pre-sized admin preview
          <img
            src={preview}
            alt=""
            width={shape === "wide" ? 160 : 80}
            height={shape === "wide" ? 90 : 80}
            className={shape === "round" ? "h-20 w-20 rounded-full object-cover" : shape === "square" ? "h-20 w-20 rounded-xl object-cover" : "aspect-video w-40 rounded-xl object-cover"}
          />
        ) : (
          <span className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-muted">Using built-in photo</span>
        )}
        <div className="min-w-[180px] flex-1 space-y-2">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="block min-h-[40px] w-full text-xs text-text"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void send(f);
            }}
          />
          {image && (
            <button type="button" className="btn btn-ghost !min-h-[36px] !rounded-lg !px-3 !py-1 text-xs" disabled={busy} onClick={remove}>
              Remove custom photo
            </button>
          )}
        </div>
      </div>
      <Msg text={msg.text} good={msg.good} />
    </div>
  );
}

// ---- delivery zones -----------------------------------------------------------------------

function ZonesSection({ zones, version, onChanged }: { zones: ZoneRow[]; version: number; onChanged: () => void }) {
  const activeCount = zones.filter((z) => z.active).length;
  return (
    <Section
      id="zones-h"
      title="Delivery zones"
      hint={`${activeCount} of ${zones.length} postcode districts currently active. Collection always stays available.`}
    >
      {zones.length === 0 ? (
        <p className="text-sm text-muted">No delivery zones configured yet.</p>
      ) : (
        <ul className="space-y-3">
          {zones.map((z) => (
            <ZoneCard key={`${z.id}-${version}`} zone={z} onChanged={onChanged} />
          ))}
        </ul>
      )}
      <AddZone onAdded={onChanged} />
    </Section>
  );
}

type ZoneForm = { fee: string; minOrder: string; minutes: string; active: boolean };
function zoneBody(f: ZoneForm): { body?: { fee: number; minOrder: number; estimatedMinutes: number; active: boolean }; error?: string } {
  const fee = parsePounds(f.fee);
  const minOrder = parsePounds(f.minOrder);
  const minutes = Number(f.minutes);
  if (fee === null) return { error: "Enter the delivery fee in pounds, like 2.50." };
  if (minOrder === null) return { error: "Enter the minimum order in pounds, like 10." };
  if (!Number.isInteger(minutes)) return { error: "Enter the estimated time as whole minutes." };
  return { body: { fee, minOrder, estimatedMinutes: minutes, active: f.active } };
}

function ZoneFields({ f, set }: { f: ZoneForm; set: (p: Partial<ZoneForm>) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <label className="text-xs font-bold text-muted">Fee (£)<input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={f.fee} onChange={(e) => set({ fee: e.target.value })} /></label>
      <label className="text-xs font-bold text-muted">Min. order (£)<input inputMode="decimal" className={`${field} mt-1 block w-full font-normal`} value={f.minOrder} onChange={(e) => set({ minOrder: e.target.value })} /></label>
      <label className="text-xs font-bold text-muted">Est. minutes<input inputMode="numeric" className={`${field} mt-1 block w-full font-normal`} value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} /></label>
      <label className="flex min-h-[46px] items-center gap-2 self-end text-sm font-bold"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} className="h-5 w-5" /> Delivering</label>
    </div>
  );
}

function ZoneCard({ zone, onChanged }: { zone: ZoneRow; onChanged: () => void }) {
  const [f, setF] = useState<ZoneForm>({ fee: penceToInput(zone.fee), minOrder: penceToInput(zone.minOrder), minutes: String(zone.estimatedMinutes), active: zone.active });
  const [msg, setMsg] = useState<{ text: string; good?: boolean }>({ text: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    const z = zoneBody(f);
    if (!z.body) return setMsg({ text: z.error! });
    setBusy(true);
    const o = await api("PUT", `/api/admin/zones/${zone.id}`, z.body);
    setMsg(o.ok ? { text: "Zone saved.", good: true } : { text: failMessage(o) });
    if (o.ok) onChanged();
    setBusy(false);
  }
  async function remove() {
    if (!window.confirm(`Delete the ${zone.district} zone? Customers there will no longer be able to order delivery.`)) return;
    const o = await api("DELETE", `/api/admin/zones/${zone.id}`);
    if (o.ok) onChanged();
    else setMsg({ text: failMessage(o) });
  }
  return (
    <li className="rounded-xl border border-line bg-ink/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">
          <span className="font-display text-xl text-brand">{zone.district}</span>{" "}
          <span className="text-sm font-normal text-muted">
            · {formatPenceExact(zone.fee)} fee · min {formatPenceExact(zone.minOrder)} · ~{zone.estimatedMinutes} min
          </span>
        </p>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${zone.active ? "bg-emerald-500/20 text-emerald-300" : "bg-surface-2 text-muted"}`}>
          {zone.active ? "ACTIVE" : "PAUSED"}
        </span>
      </div>
      <ZoneFields f={f} set={(p) => setF((x) => ({ ...x, ...p }))} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary !min-h-[42px] !rounded-xl text-sm" disabled={busy} onClick={save}>Save {zone.district}</button>
        <button type="button" className="btn btn-ghost !min-h-[42px] !rounded-xl text-sm" onClick={remove}>Delete</button>
      </div>
      <Msg text={msg.text} good={msg.good} />
    </li>
  );
}

function AddZone({ onAdded }: { onAdded: () => void }) {
  const [district, setDistrict] = useState("");
  const [f, setF] = useState<ZoneForm>({ fee: "2.50", minOrder: "10.00", minutes: "40", active: true });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function add() {
    const z = zoneBody(f);
    if (!z.body) return setMsg(z.error!);
    setBusy(true);
    setMsg("");
    const o = await api("POST", "/api/admin/zones", { district, ...z.body });
    if (o.ok) {
      setDistrict("");
      onAdded();
    } else setMsg(failMessage(o));
    setBusy(false);
  }
  return (
    <div className="mt-5 rounded-xl border border-dashed border-line bg-ink/30 p-4">
      <h3 className="font-bold">Add a postcode district</h3>
      <label className="mt-2 block text-xs font-bold text-muted">
        Postcode district
        <input className={`${field} mt-1 block w-40 font-normal uppercase`} value={district} maxLength={4} placeholder="LU4" onChange={(e) => setDistrict(e.target.value)} />
      </label>
      <ZoneFields f={f} set={(p) => setF((x) => ({ ...x, ...p }))} />
      <button type="button" className="btn btn-primary mt-3 !min-h-[44px] !rounded-xl text-sm" disabled={busy || !district.trim()} onClick={add}>
        + Add zone
      </button>
      <Msg text={msg} />
    </div>
  );
}
