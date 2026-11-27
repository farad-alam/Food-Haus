import Link from "next/link";
import { Suspense } from "react";
import { BasketProvider, CartDrawer, HeaderCartButton, StickyBasketBar } from "@/components/basket";
import { Analytics, CookieBanner, CookieSettingsButton } from "@/components/cookie-consent";
import { NoticeBar } from "@/components/notice-bar";
import { validGaId } from "@/lib/consent";
import { getSchedule } from "@/lib/schedule-public";
import { weekTimetable } from "@/lib/shop-status";
import { ContactProvider } from "@/components/contact-context";
import { getContact } from "@/lib/contact-public";
import { getSanityConfig } from "@/lib/sanity";
import { phoneDisplay, telHref } from "@/lib/contact-format";

// Public site chrome: header, basket, footer. The admin panel (app/admin) lives
// outside this group so it never inherits any of it.
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const contact = await getContact(); // from the database (Settings), cached; refreshes when the owner saves
  // R11.9: with no GA4 ID configured there is nothing to ask about, so no banner and no analytics code.
  const analyticsId = validGaId(process.env.NEXT_PUBLIC_GA_ID);
  return (
    <ContactProvider value={contact}>
    <BasketProvider>
          {/* First, on purpose: its effect must run before any page component's effect, so the gtag queue exists when a page sends its first event. */}
          <Analytics id={analyticsId} />
          <Suspense fallback={null}>
            <NoticeBar />
          </Suspense>
          <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/80 backdrop-blur-md">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
              <Link href="/" className="font-display text-2xl leading-none tracking-wider text-text no-underline sm:text-3xl" aria-label="Food Haus home">
                FOOD <span className="text-brand">HAUS</span>
              </Link>
              <nav aria-label="Main" className="hidden items-center gap-7 text-sm font-medium text-neutral-200 sm:flex">
                <Link href="/menu" prefetch={true} className="transition-colors hover:text-brand">Menu</Link>
                <Link href="/offers" prefetch={true} className="transition-colors hover:text-brand">Offers</Link>
                <Link href="/about" prefetch={true} className="transition-colors hover:text-brand">About</Link>
                <Link href="/contact" prefetch={true} className="transition-colors hover:text-brand">Contact</Link>
              </nav>
              {/* R2: one primary action visible on every public page + e-commerce cart trigger */}
              <div className="flex items-center gap-2">
                <HeaderCartButton />
                <Link href="/menu" prefetch={true} className="btn btn-primary !min-h-[44px] !rounded-full !px-4 !py-2 text-sm shadow-[0_6px_20px_rgba(244,123,32,0.28)] sm:!px-5">
                  Order now
                </Link>
              </div>
            </div>
          </header>

          {/* bottom padding reserves space for the sticky basket bar (R10.8) */}
          <div className="flex-1 pb-24">{children}</div>

          <CookieBanner analyticsId={analyticsId} />

          <Suspense fallback={null}>
            <CartDrawer />
            <StickyBasketBar />
          </Suspense>

          <footer className="border-t border-line bg-[#090909] text-[14.5px] text-muted">
            <div className="mx-auto max-w-6xl px-4 pb-28 pt-11">
              <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
                <div>
                  <Link href="/" className="flex items-center gap-3 font-display text-3xl uppercase leading-none tracking-wide text-text no-underline" aria-label="Food Haus home">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a 52 px static logo, already sized */}
                    <img src="/logo-104.webp" srcSet="/logo-52.webp 1x, /logo-104.webp 2x, /logo-156.webp 3x" alt="" width={52} height={52} loading="lazy" decoding="async" className="h-[52px] w-[52px] rounded-full" />
                    <span>Food <b className="font-normal text-brand">Haus</b></span>
                  </Link>
                  <address className="mt-4 not-italic leading-relaxed">
                    {contact.street}<br />
                    {contact.locality}, {contact.postcode}<br />
                    <a href={telHref(contact.phone)} data-event="click_call" className="hover:text-amber">{phoneDisplay(contact.phone)}</a><br />
                    {contact.email && <a href={`mailto:${contact.email}`} className="break-all hover:text-amber">{contact.email}</a>}
                  </address>
                  <span className="mt-3 inline-flex items-center rounded-full border border-[#1e9e5a] px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-[#6fe0a5]">100% Halal</span>
                </div>
                <Suspense fallback={null}>
                  <FooterHours />
                </Suspense>
                <nav aria-label="Explore">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-text">Explore</p>
                  <ul className="grid gap-2">
                    <li><Link href="/menu" className="hover:text-amber">Menu</Link></li>
                    <li><Link href="/offers" className="hover:text-amber">Offers</Link></li>
                    <li><Link href="/about" className="hover:text-amber">About us</Link></li>
                    <li><Link href="/contact" className="hover:text-amber">Contact</Link></li>
                    <li><Link href="/#faq" className="hover:text-amber">FAQ</Link></li>
                    {getSanityConfig() && <li><Link href="/blog" className="hover:text-amber">Blog</Link></li>}
                  </ul>
                </nav>
                <nav aria-label="Order and info">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-text">Order &amp; info</p>
                  <ul className="grid gap-2">
                    <li><Link href="/menu" className="hover:text-amber">Order online</Link></li>
                    <li><Link href="/allergens" className="hover:text-amber">Allergen information</Link></li>
                    <li><a href="https://ratings.food.gov.uk/" target="_blank" rel="noopener noreferrer" className="hover:text-amber">Food hygiene rating</a></li>
                    <li><Link href="/terms" className="hover:text-amber">Terms</Link></li>
                    {analyticsId && <li><CookieSettingsButton analyticsId={analyticsId} /></li>}
                  </ul>
                </nav>
              </div>
              {/* Company details only as far as the owner has entered them (never guessed): Settings → Contact. */}
              <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-line pt-4 text-[12.5px]">
                <p>
                  © {new Date().getFullYear()} {contact.legalName ?? "Food Haus"}.
                  {contact.companyNumber && <> Registered in England and Wales, company number {contact.companyNumber}.</>}
                  {contact.registeredOffice && <> Registered office: {contact.registeredOffice}.</>}
                  {contact.vatNumber && <> VAT no. {contact.vatNumber}.</>}
                </p>
                <p><Link href="/privacy" className="hover:text-amber">Privacy policy</Link> · <Link href="/cookies" className="hover:text-amber">Cookies</Link></p>
              </div>
            </div>
          </footer>
        </BasketProvider>
    </ContactProvider>
  );
}

/** Opening hours in the footer (R5.1, R11.5), from the admin settings. Nothing is shown until the owner has entered them. */
async function FooterHours() {
  let rows: { day: string; times: string }[] = [];
  try {
    rows = weekTimetable((await getSchedule()).hours);
  } catch {
    return null;
  }
  if (rows.length === 0) return null;
  const same = rows.every((r) => r.times === rows[0].times);
  return (
    <div>
      <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-text">Opening hours</p>
      {same ? (
        <ul className="grid gap-2">
          <li>Monday to Sunday</li>
          <li>{rows[0].times}</li>
        </ul>
      ) : (
        <dl className="space-y-0.5">
          {rows.map((r) => (
            <div key={r.day} className="flex justify-between gap-3">
              <dt>{r.day}</dt>
              <dd>{r.times}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
