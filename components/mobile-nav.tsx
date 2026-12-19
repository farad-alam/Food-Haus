"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/menu", label: "Menu" },
  { href: "/offers", label: "Offers" },
  { href: "/about", label: "About us" },
  { href: "/contact", label: "Contact & Delivery Area" },
  { href: "/allergens", label: "Allergen Information" },
];

export function MobileNav({ phoneHref, phoneText }: { phoneHref: string; phoneText: string }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/15 bg-surface text-text transition hover:border-brand hover:text-brand sm:hidden"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex sm:hidden" role="dialog" aria-modal="true" aria-label="Site navigation">
            <button type="button" aria-label="Close navigation" onClick={() => setOpen(false)} className="fixed inset-0 bg-black/75 backdrop-blur-xs" />

            <div className="relative z-10 ml-auto flex h-dvh w-72 max-w-[85vw] flex-col border-l border-line bg-[#101010] text-text shadow-2xl">
              <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
                <Link href="/" onClick={() => setOpen(false)} className="flex items-center gap-2.5 font-display text-xl leading-none tracking-wider text-text no-underline">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 36 px static logo */}
                  <img src="/logo-104.webp" srcSet="/logo-52.webp 1x, /logo-104.webp 2x" alt="" width={36} height={36} className="h-9 w-9 rounded-full" />
                  <span>FOOD <span className="text-brand">HAUS</span></span>
                </Link>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-base font-bold text-text hover:border-brand"
                >
                  ✕
                </button>
              </div>

              <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-3 py-4">
                <ul className="space-y-1">
                  {LINKS.map((item) => {
                    const active = item.href === "/" ? path === "/" : path === item.href || path.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex min-h-[46px] items-center rounded-xl px-3.5 text-base font-bold no-underline transition ${
                            active ? "bg-brand text-black" : "text-neutral-200 hover:bg-surface-2 hover:text-white"
                          }`}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <div className="space-y-2.5 border-t border-line p-4">
                <Link
                  href="/menu"
                  onClick={() => setOpen(false)}
                  className="btn btn-primary w-full !rounded-full text-sm shadow-[0_6px_20px_rgba(244,123,32,0.28)]"
                >
                  Order now
                </Link>
                <a
                  href={phoneHref}
                  data-event="click_call"
                  className="btn btn-ghost w-full !rounded-full text-sm"
                >
                  Call {phoneText}
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
