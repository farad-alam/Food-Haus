"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

function SearchIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function SlidersIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="9" cy="6" r="2" className="fill-surface" />
      <circle cx="15" cy="12" r="2" className="fill-surface" />
      <circle cx="10" cy="18" r="2" className="fill-surface" />
    </svg>
  );
}

export function NavbarSearch() {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");

  if (pathname === "/menu") return null;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/menu?q=${encodeURIComponent(trimmed)}` : "/menu");
  };

  return (
    <>
      <form
        role="search"
        onSubmit={onSubmit}
        className="relative hidden lg:flex lg:items-center"
      >
        <SearchIcon className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search menu…"
          aria-label="Search menu"
          className="h-10 w-44 rounded-full border border-white/15 bg-surface/90 pl-9 pr-3 text-sm text-text placeholder:text-muted transition focus:border-brand focus:outline-none xl:w-56"
        />
      </form>
      <Link
        href="/menu?focus=search"
        aria-label="Search menu"
        className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/15 bg-surface text-text no-underline transition hover:border-brand hover:text-brand md:inline-flex lg:hidden"
      >
        <SearchIcon className="h-4 w-4 text-brand" />
      </Link>
    </>
  );
}

export function MobileHomeSearchBar() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/menu?q=${encodeURIComponent(trimmed)}` : "/menu");
  };

  return (
    <div className="bg-[#070707] px-3 pb-2.5 pt-3 sm:hidden">
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <form role="search" onSubmit={onSubmit} className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search burgers, wings, fries…"
            aria-label="Search menu"
            className="h-11 w-full rounded-full border border-white/15 bg-surface pl-10 pr-4 text-sm text-text placeholder:text-muted transition focus:border-brand focus:outline-none"
          />
        </form>
        <Link
          href="/menu?filter=open"
          aria-label="Filter menu by price and category"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface text-brand no-underline transition hover:border-brand hover:bg-surface-2"
        >
          <SlidersIcon className="h-5 w-5" />
        </Link>
      </div>
    </div>
  );
}
