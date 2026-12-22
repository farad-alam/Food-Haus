import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { PageSkeleton } from "@/components/loading-ui";
import { fullAddress, phoneDisplay, telHref } from "@/lib/contact-format";
import { getContact } from "@/lib/contact-public";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Allergen Information",
  description:
    "Allergen information for Food Haus in Luton covering the 14 UK major allergens and how to let our kitchen know about food allergies when ordering.",
  path: "/allergens",
});

export const revalidate = 86400;

const POSTER_ALLERGENS: { num: string; name: string; examples: string }[] = [
  {
    num: "01",
    name: "Cereals containing gluten",
    examples: "Burger buns, wraps, fried chicken coatings, crispy tenders, onion rings, loaded fries toppings, and some sauces.",
  },
  {
    num: "02",
    name: "Milk (Dairy)",
    examples: "Cheese slices, melted cheese sauce, creamy dips, mayonnaise-based sauces, buttered buns, and milkshakes.",
  },
  {
    num: "03",
    name: "Eggs",
    examples: "Mayonnaise, burger sauces, dips, brioche buns, batters, and coatings.",
  },
  {
    num: "04",
    name: "Soya",
    examples: "Cooking oils, glazes and marinades (such as BBQ or Korean sauces), coatings, and seasonings.",
  },
  {
    num: "05",
    name: "Sesame",
    examples: "Sesame-seeded burger buns, glazes, and Asian-style sauces.",
  },
  {
    num: "06",
    name: "Mustard",
    examples: "Burger sauces, relishes, marinades, spice blends, and dressings.",
  },
  {
    num: "07",
    name: "Celery",
    examples: "Seasonings, spice mixes, stocks, and savoury marinades.",
  },
  {
    num: "08",
    name: "Peanuts",
    examples: "May be present in supplier ingredients or our kitchen environment.",
  },
  {
    num: "09",
    name: "Tree nuts",
    examples: "Almonds, hazelnuts, walnuts, cashews and other nuts may be present in desserts, sauces, or supplier ingredients.",
  },
  {
    num: "10",
    name: "Sulphur dioxide (Sulphites)",
    examples: "Pickles, gherkins, vinegars, bottled sauces, and certain soft drinks.",
  },
  {
    num: "11",
    name: "Fish",
    examples: "Found in some savoury sauces and flavourings (such as Worcestershire-style sauces).",
  },
  {
    num: "12",
    name: "Crustaceans",
    examples: "Prawns, crab and lobster are listed under the 14 UK major allergens; ask our team if you need supplier checks.",
  },
  {
    num: "13",
    name: "Molluscs",
    examples: "Mussels, squid and oyster sauce are listed under the 14 UK major allergens; ask our team if you need supplier checks.",
  },
  {
    num: "14",
    name: "Lupin",
    examples: "Occasionally used in certain bakery flours and pastry mixes.",
  },
];

export default function Page() {
  return (
    <>
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Allergens", path: "/allergens" }]} />
      <Suspense fallback={<PageSkeleton label="Loading allergen information…" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const contact = await getContact();
  const phone = phoneDisplay(contact.phone);
  const tel = telHref(contact.phone);
  const address = fullAddress(contact);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:py-10">
      <header className="rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-amber">
          Food Safety · UK 14 Allergens
        </p>
        <h1 className="mt-2 font-display text-4xl uppercase leading-none text-white sm:text-5xl">
          Allergen Information
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-neutral-300 sm:text-base">
          Food allergies and intolerances affect everyone differently. Rather than labelling individual menu items
          separately, this page lists all 14 UK major allergens that may be present across our menu and kitchen so
          you can let us know exactly what you need to avoid when you order.
        </p>
      </header>

      <section
        aria-labelledby="how-to-order-allergens"
        className="rounded-3xl border border-brand/50 bg-brand/10 p-5 sm:p-6"
      >
        <h2 id="how-to-order-allergens" className="font-display text-2xl uppercase text-white sm:text-3xl">
          Have an allergy? Let us know when you order
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-ink/70 p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber">Step 1 · Checkout note</p>
            <h3 className="mt-1 text-base font-extrabold text-white">Add an allergen note at checkout</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
              Write the item and ingredient you are allergic to in the{" "}
              <strong className="text-white">“Note for the kitchen”</strong> box (for example:{" "}
              <em className="text-neutral-200">“Dairy allergy — no cheese on Classic Burger”</em>). Your note appears
              highlighted on our kitchen order screen and our team will handle the rest.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-ink/70 p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber">Step 2 · Severe allergies</p>
            <h3 className="mt-1 text-base font-extrabold text-white">Call us before ordering</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
              If you have a severe allergy or want to double-check a specific ingredient before cooking, please call
              our team on{" "}
              <a href={tel} className="font-extrabold text-brand underline underline-offset-2">
                {phone}
              </a>{" "}
              so we can advise you straight away.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="fourteen-allergens">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="fourteen-allergens" className="font-display text-3xl uppercase leading-none text-white sm:text-4xl">
            The 14 UK Major Allergens
          </h2>
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            Common takeaway sources
          </p>
        </div>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {POSTER_ALLERGENS.map((a) => (
            <li
              key={a.num}
              className="flex gap-3.5 rounded-2xl border border-line bg-surface p-4"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 font-display text-base text-brand"
              >
                {a.num}
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold leading-snug text-white">{a.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-neutral-300">{a.examples}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="kitchen-notice"
        className="space-y-2 rounded-2xl border border-line bg-surface-2 p-5 text-sm leading-relaxed text-neutral-300"
      >
        <h2 id="kitchen-notice" className="font-display text-2xl uppercase text-white">
          Our Kitchen &amp; Cross-Contamination
        </h2>
        <p>
          All food at <strong className="text-white">Food Haus</strong> ({address}) is prepared in a kitchen that
          handles the 14 major allergens using shared fryers, grills, and work surfaces. While our team takes care
          whenever you add an allergy note, traces of allergens may still be present.
        </p>
        <p>
          Recipes and supplier ingredients may change occasionally, so please check this page or call{" "}
          <a href={tel} className="font-bold text-brand underline underline-offset-2">
            {phone}
          </a>{" "}
          before ordering if you are unsure.
        </p>
      </section>

      <div className="flex flex-wrap gap-3 pt-1">
        <a href={tel} className="btn btn-primary !rounded-full !px-6">
          Call {phone}
        </a>
        <Link href="/menu" className="btn btn-ghost !rounded-full !px-6">
          Back to the menu
        </Link>
      </div>
    </main>
  );
}
