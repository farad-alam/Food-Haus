import Link from "next/link";
import { Suspense } from "react";
import { BasketProvider, StickyBasketBar } from "@/components/basket";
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
      <div className="theme-warm flex min-h-screen flex-1 flex-col">
          {/* First, on purpose: its effect must run before any page component's effect, so the gtag queue exists when a page sends its first event. */}
          <Analytics id={analyticsId} />
          <Suspense fallback={null}>
            <NoticeBar />
          </Suspense>
          <header className="sticky top-0 z-30 border-b-4 border-mustard bg-ketchup text-white shadow-md">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
              <Link href="/" className="font-display text-3xl leading-none text-mustard no-underline" aria-label="Food Haus home">
                FOOD HAUS
              </Link>
              <nav aria-label="Main" className="hidden items-center gap-5 text-sm sm:flex">
                <Link href="/menu">Menu</Link>
                <Link href="/offers">Offers</Link>
                <Link href="/about">About</Link>
                <Link href="/contact">Contact</Link>
              </nav>
              {/* R2: one primary action visible on every public page */}
              <Link href="/menu" className="btn !min-h-[44px] !bg-mustard !px-4 !py-2 text-sm !text-ink hover:!bg-butter">
                Order now
              </Link>
            </div>
          </header>

          {/* bottom padding reserves space for the sticky basket bar (R10.8) */}
          <div className="flex-1 pb-24">{children}</div>

          <CookieBanner analyticsId={analyticsId} />

          <Suspense fallback={null}>
            <StickyBasketBar />
          </Suspense>

          <footer className="border-t-4 border-mustard bg-cherry text-[14.5px] text-cream/85">
            <div className="mx-auto max-w-6xl px-4 pb-28 pt-11">
              <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
                <div>
                  <Link href="/" className="flex items-center gap-3 font-display text-3xl leading-none tracking-wide text-white no-underline" aria-label="Food Haus home">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a 52 px static logo, already sized */}
                    <img src="/logo-104.webp" srcSet="/logo-52.webp 1x, /logo-104.webp 2x, /logo-156.webp 3x" alt="" width={52} height={52} loading="lazy" decoding="async" className="h-[52px] w-[52px] rounded-full" />
                    <span>Food <b className="font-normal text-mustard">Haus</b></span>
                  </Link>
                  <address className="mt-4 not-italic leading-relaxed">
                    {contact.street}<br />
                    {contact.locality}, {contact.postcode}<br />
                    <a href={telHref(contact.phone)} data-event="click_call" className="hover:text-mustard">{phoneDisplay(contact.phone)}</a><br />
                    {contact.email && <a href={`mailto:${contact.email}`} className="break-all hover:text-mustard">{contact.email}</a>}
                  </address>
                  <span className="mt-3 inline-flex items-center rounded-full border border-[#1e9e5a] px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-[#6fe0a5]">100% Halal</span>
                </div>
                <Suspense fallback={null}>
                  <FooterHours />
                </Suspense>
                <nav aria-label="Explore">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-mustard">Explore</p>
                  <ul className="grid gap-2">
                    <li><Link href="/menu" className="hover:text-mustard">Menu</Link></li>
                    <li><Link href="/offers" className="hover:text-mustard">Offers</Link></li>
                    <li><Link href="/about" className="hover:text-mustard">About us</Link></li>
                    <li><Link href="/contact" className="hover:text-mustard">Contact</Link></li>
                    <li><Link href="/#faq" className="hover:text-mustard">FAQ</Link></li>
                    {getSanityConfig() && <li><Link href="/blog" className="hover:text-mustard">Blog</Link></li>}
                  </ul>
                </nav>
                <nav aria-label="Order and info">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-mustard">Order &amp; info</p>
                  <ul className="grid gap-2">
                    <li><Link href="/menu" className="hover:text-mustard">Order online</Link></li>
                    <li><Link href="/allergens" className="hover:text-mustard">Allergen information</Link></li>
                    <li><a href="https://ratings.food.gov.uk/" target="_blank" rel="noopener noreferrer" className="hover:text-mustard">Food hygiene rating</a></li>
                    <li><Link href="/terms" className="hover:text-mustard">Terms</Link></li>
                    {analyticsId && <li><CookieSettingsButton analyticsId={analyticsId} /></li>}
                  </ul>
                </nav>
              </div>
              {/* Company details only as far as the owner has entered them (never guessed): Settings → Contact. */}
              <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-cream/25 pt-4 text-[12.5px]">
                <p>
                  © {new Date().getFullYear()} {contact.legalName ?? "Food Haus"}.
                  {contact.companyNumber && <> Registered in England and Wales, company number {contact.companyNumber}.</>}
                  {contact.registeredOffice && <> Registered office: {contact.registeredOffice}.</>}
                  {contact.vatNumber && <> VAT no. {contact.vatNumber}.</>}
                </p>
                <p><Link href="/privacy" className="hover:text-mustard">Privacy policy</Link> · <Link href="/cookies" className="hover:text-mustard">Cookies</Link></p>
              </div>
            </div>
          </footer>
      </div>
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
      <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-mustard">Opening hours</p>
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
