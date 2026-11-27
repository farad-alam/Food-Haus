import type { MetadataRoute } from "next";
import { isIndexableSite, SITE_URL } from "@/lib/shop";

// R11.4 / R11.13. robots.txt only steers crawlers — it is NOT access control;
// the real protection is the admin login (R9.1) and order tokens (R13.15).
export default function robots(): MetadataRoute.Robots {
  if (!isIndexableSite()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/checkout", "/order/", "/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
