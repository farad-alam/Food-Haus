import type { MetadataRoute } from "next";
import { readinessFromMenu } from "@/lib/allergen-readiness";
import { LEGAL_APPROVED } from "@/lib/legal";
import { getMenu } from "@/lib/menu";
import { SITE_URL } from "@/lib/shop";
import { areaIsIndexable, areaSlug } from "@/lib/areas";
import { getLiveZones } from "@/lib/zones-public";
import { getSanityConfig, listPosts } from "@/lib/sanity";

export const revalidate = 86400;

// Area pages (/areas/[slug]) and blog articles join the sitemap only once
// their content is real (R11.6) — nothing templated-and-empty is listed.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date();
  // The unapproved privacy, cookie and terms drafts are noindex, so they stay out of the sitemap until approved.
  // The allergen page is listed only when the wording is approved AND every item and option has its allergen data.
  let ready = false;
  try {
    ready = readinessFromMenu(await getMenu()).ready;
  } catch {
    /* cannot tell: not listed */
  }
  const allergens = LEGAL_APPROVED && ready ? ["/allergens"] : [];
  const legal = LEGAL_APPROVED ? ["/privacy", "/cookies", "/terms"] : [];
  // Area pages join only once the SEO lead has added real local copy for that district (R11.6).
  let areas: string[] = [];
  try {
    areas = (await getLiveZones()).map((z) => areaSlug(z.district)).filter((s) => areaIsIndexable(s)).map((s) => `/areas/${s}`);
  } catch {
    /* cannot tell: not listed */
  }
  // The blog and its articles are listed only when Sanity is set up and reachable (R5.9).
  let blog: string[] = [];
  const sanity = getSanityConfig();
  if (sanity) {
    try {
      blog = ["/blog", ...(await listPosts(sanity)).map((p) => `/blog/${p.slug}`)];
    } catch {
      blog = ["/blog"];
    }
  }

  const entry = (path: string, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"], priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE_URL}${path}`,
    lastModified,
    changeFrequency,
    priority,
  });

  return [
    entry("", "daily", 1.0),
    entry("/menu", "daily", 0.9),
    entry("/offers", "daily", 0.8),
    entry("/about", "monthly", 0.7),
    entry("/contact", "monthly", 0.7),
    ...allergens.map((p) => entry(p, "weekly", 0.6)),
    ...areas.map((p) => entry(p, "weekly", 0.8)),
    ...blog.map((p) => entry(p, "weekly", 0.7)),
    ...legal.map((p) => entry(p, "yearly", 0.3)),
  ];
}
