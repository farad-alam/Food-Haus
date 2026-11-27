"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Readiness } from "@/lib/allergens";

type Access = {
  canSettings: boolean;
  canMenu: boolean;
  canOffers: boolean;
  canHistory: boolean;
  canReports: boolean;
};

type ShopBadge = { open: boolean; reason: "open" | "paused" | "no_hours" | "closure" | "outside_hours" };

type Props = {
  email: string;
  role: string;
  initialShop: ShopBadge;
  initialReadiness: Readiness | null;
  children: React.ReactNode;
} & Access;

type NavItem = {
  href: string;
  label: string;
  shortLabel: string;
  icon: IconName;
  group: "Operations" | "Storefront" | "System";
  badge?: number;
  warn?: boolean;
};

type IconName = "orders" | "history" | "reports" | "menu" | "offers" | "settings" | "account" | "external" | "logout" | "more" | "close";

function NavIcon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const props = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "orders":
      return <svg {...props}><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M9 12h6M9 16h4" /></svg>;
    case "history":
      return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case "reports":
      return <svg {...props}><path d="M3 3v18h18" /><path d="M7 16v-4M12 16V8M17 16v-6" /></svg>;
    case "menu":
      return <svg {...props}><path d="M3 6h18M3 12h18M3 18h18" /><circle cx="7" cy="6" r="1" fill="currentColor" /><circle cx="7" cy="12" r="1" fill="currentColor" /><circle cx="7" cy="18" r="1" fill="currentColor" /></svg>;
    case "offers":
      return <svg {...props}><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" /><circle cx="7" cy="7" r="1.5" fill="currentColor" /></svg>;
    case "settings":
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" /></svg>;
    case "account":
      return <svg {...props}><circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>;
    case "external":
      return <svg {...props}><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6M10 14 21 3" /></svg>;
    case "logout":
      return <svg {...props}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>;
    case "more":
      return <svg {...props}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
    case "close":
      return <svg {...props}><path d="M18 6 6 18M6 6l12 12" /></svg>;
  }
}

function ShopStatusPill({ shop }: { shop: ShopBadge }) {
  const label = shop.open ? "Shop Open" : shop.reason === "paused" ? "Orders Paused" : "Shop Closed";
  const cls = shop.open
    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
    : shop.reason === "paused"
      ? "border-yellow-400/50 bg-yellow-400/15 text-yellow-300"
      : "border-neutral-600 bg-surface-2 text-muted";
  const dot = shop.open ? "bg-emerald-400" : shop.reason === "paused" ? "bg-yellow-400" : "bg-neutral-500";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${cls}`}>
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function AdminShell({
  email,
  role,
  canSettings,
  canMenu,
  canOffers,
  canHistory,
  canReports,
  initialShop,
  initialReadiness,
  children,
}: Props) {
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const [shop, setShop] = useState<ShopBadge>(initialShop);
  const [allergenMissing, setAllergenMissing] = useState<{ items: number; total: number; opts: number; ready: boolean } | null>(() =>
    initialReadiness
      ? {
          items: initialReadiness.itemsMissing.length,
          total: initialReadiness.itemsTotal,
          opts: initialReadiness.optionsMissing.length,
          ready: initialReadiness.ready,
        }
      : null,
  );

  // Sync live updates emitted by OrderBoard, MenuManager, and SettingsPanel so badges never go stale.
  useEffect(() => {
    const onOrders = (e: Event) => {
      const d = (e as CustomEvent<{ newCount?: number; paused?: boolean }>).detail;
      if (typeof d?.newCount === "number") setNewOrdersCount(d.newCount);
      if (typeof d?.paused === "boolean") {
        setShop((prev) => (d.paused ? { open: false, reason: "paused" } : prev.reason === "paused" ? { open: true, reason: "open" } : prev));
      }
    };
    const onAllergens = (e: Event) => {
      const d = (e as CustomEvent<{ items: number; total: number; opts: number; ready: boolean }>).detail;
      if (d) setAllergenMissing(d);
    };
    const onShop = (e: Event) => {
      const d = (e as CustomEvent<ShopBadge>).detail;
      if (d && typeof d.open === "boolean") setShop(d);
    };
    window.addEventListener("fh:orders-badge", onOrders);
    window.addEventListener("fh:allergens-updated", onAllergens);
    window.addEventListener("fh:shop-status", onShop);
    return () => {
      window.removeEventListener("fh:orders-badge", onOrders);
      window.removeEventListener("fh:allergens-updated", onAllergens);
      window.removeEventListener("fh:shop-status", onShop);
    };
  }, []);

  const isActive = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));

  const items: NavItem[] = [
    { href: "/admin", label: "Live Orders", shortLabel: "Orders", icon: "orders", group: "Operations", badge: newOrdersCount || undefined },
    ...(canHistory ? [{ href: "/admin/history", label: "Order History", shortLabel: "History", icon: "history" as const, group: "Operations" as const }] : []),
    ...(canReports ? [{ href: "/admin/reports", label: "Sales Reports", shortLabel: "Reports", icon: "reports" as const, group: "Operations" as const }] : []),
    ...(canMenu ? [{ href: "/admin/menu", label: "Menu Manager", shortLabel: "Menu", icon: "menu" as const, group: "Storefront" as const, warn: Boolean(allergenMissing && !allergenMissing.ready) }] : []),
    ...(canOffers ? [{ href: "/admin/offers", label: "Offers & Promos", shortLabel: "Offers", icon: "offers" as const, group: "Storefront" as const }] : []),
    ...(canSettings ? [{ href: "/admin/settings", label: "Shop Settings", shortLabel: "Settings", icon: "settings" as const, group: "Storefront" as const }] : []),
    { href: "/admin/account", label: "My Account", shortLabel: "Account", icon: "account", group: "System" },
  ];

  const groups = (["Operations", "Storefront", "System"] as const)
    .map((g) => ({ name: g, items: items.filter((i) => i.group === g) }))
    .filter((g) => g.items.length > 0);

  // Mobile bottom tabs: up to 4 most-used daily tabs + "More" drawer trigger.
  const bottomTabs = [
    items.find((i) => i.href === "/admin"),
    items.find((i) => i.href === "/admin/menu"),
    items.find((i) => i.href === "/admin/reports"),
    items.find((i) => i.href === "/admin/settings"),
  ].filter((x): x is NavItem => Boolean(x));

  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } finally {
      // Deliberate hard navigation: drops the session cookie and discards cached authenticated views.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/admin/login";
    }
  }

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Admin" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g.name}>
          <p className="px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted/70">{g.name}</p>
          <ul className="mt-1.5 space-y-1">
            {g.items.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-bold no-underline transition ${
                      active
                        ? "bg-brand text-black shadow-sm"
                        : "text-neutral-200 hover:bg-surface-2 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${active ? "bg-black text-brand" : "bg-brand text-black"}`}>
                        {item.badge}
                      </span>
                    ) : item.warn ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" title="Allergen details incomplete" aria-label="Allergen details incomplete" />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="border-t border-line pt-4">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-muted no-underline transition hover:bg-surface-2 hover:text-text"
        >
          <NavIcon name="external" className="h-[18px] w-[18px] shrink-0" />
          <span>View live website</span>
        </a>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-ink text-text">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-[#101010] lg:flex print:hidden">
        <div className="border-b border-line px-4 py-4">
          <Link href="/admin" className="block font-display text-2xl leading-none tracking-wide text-brand no-underline">
            FOOD HAUS <span className="text-text">ADMIN</span>
          </Link>
          <div className="mt-3">
            <ShopStatusPill shop={shop} />
          </div>
        </div>

        {renderNavLinks()}

        <div className="border-t border-line p-3">
          <div className="rounded-xl bg-surface p-3">
            <p className="truncate text-xs font-bold text-text" title={email}>{email}</p>
            <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-brand">{role}</p>
            <button
              type="button"
              onClick={signOut}
              disabled={busy}
              className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-bold text-text transition hover:border-brand"
            >
              <NavIcon name="logout" className="h-4 w-4" />
              <span>{busy ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile/Tablet top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-ink/95 px-3 py-2.5 backdrop-blur lg:hidden print:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href="/admin" className="font-display text-xl leading-none tracking-wide text-brand no-underline">
              FOOD HAUS
            </Link>
            <ShopStatusPill shop={shop} />
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open admin menu"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-line bg-surface text-text"
          >
            <NavIcon name="more" className="h-5 w-5" />
          </button>
        </header>

        {/* Compact, live Allergen readiness alert (owners & managers only) */}
        {allergenMissing && !allergenMissing.ready && (
          <div role="alert" data-testid="allergen-warning" className="border-b border-yellow-400/40 bg-yellow-400/10 px-4 py-2.5 text-sm text-yellow-200 print:hidden">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <p className="min-w-0">
                <strong className="text-yellow-300">Allergens incomplete:</strong>{" "}
                {allergenMissing.total === 0
                  ? "No menu items listed yet."
                  : `${allergenMissing.items} of ${allergenMissing.total} item${allergenMissing.total === 1 ? "" : "s"}${
                      allergenMissing.opts ? ` and ${allergenMissing.opts} option${allergenMissing.opts === 1 ? "" : "s"}` : ""
                    } missing allergen info.`}
              </p>
              <Link href="/admin/menu?filter=missing-allergens" className="shrink-0 rounded-lg bg-yellow-400 px-3 py-1 text-xs font-extrabold text-black no-underline hover:bg-yellow-300">
                Fix in Menu →
              </Link>
            </div>
          </div>
        )}

        {/* Page content — bottom padding on <lg reserves space for the mobile bottom tab bar */}
        <main className="flex-1 pb-24 lg:pb-12 print:pb-0">{children}</main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[#101010]/95 backdrop-blur lg:hidden print:hidden"
      >
        <ul className="grid grid-cols-5">
          {bottomTabs.map((item) => {
            const active = isActive(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-bold no-underline ${
                    active ? "text-brand" : "text-muted"
                  }`}
                >
                  <span className="relative">
                    <NavIcon name={item.icon} className="h-5 w-5" />
                    {item.badge ? (
                      <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-extrabold text-black">
                        {item.badge}
                      </span>
                    ) : item.warn ? (
                      <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-yellow-400" />
                    ) : null}
                  </span>
                  <span>{item.shortLabel}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex min-h-[58px] w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-bold text-muted"
            >
              <NavIcon name="more" className="h-5 w-5" />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Admin navigation">
          <button type="button" aria-label="Close navigation" className="flex-1 bg-black/70 backdrop-blur-xs" onClick={() => setDrawerOpen(false)} />
          <div className="flex h-full w-72 max-w-[85vw] flex-col border-l border-line bg-[#101010] shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
              <span className="font-display text-xl text-brand">FOOD HAUS <span className="text-text">ADMIN</span></span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-text"
              >
                <NavIcon name="close" className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setDrawerOpen(false))}
            <div className="border-t border-line p-3">
              <div className="rounded-xl bg-surface p-3">
                <p className="truncate text-xs font-bold text-text">{email}</p>
                <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-brand">{role}</p>
                <button
                  type="button"
                  onClick={signOut}
                  disabled={busy}
                  className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-bold text-text"
                >
                  <NavIcon name="logout" className="h-4 w-4" />
                  <span>{busy ? "Signing out…" : "Sign out"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
