import type { NextConfig } from "next";

// Indexable when APP_ENV is "production" OR when NEXT_PUBLIC_SITE_URL points to
// the live custom domain (not localhost / *.workers.dev). Local and workers.dev
// previews continue to send noindex.
function isIndexableBuild(): boolean {
  if (process.env.APP_ENV === "production") return true;
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return Boolean(host && host !== "localhost" && host !== "127.0.0.1" && !host.endsWith(".workers.dev") && !host.endsWith(".pages.dev"));
  } catch {
    return false;
  }
}
const isProduction = isIndexableBuild();

// R13.5: allow only our own files and the exact third-party hosts in use.
// NOTE: Security-sensitive dynamic routes (/checkout, /order/*, /admin/*) receive
// a stricter per-request nonce-based CSP (no 'unsafe-inline' in script-src) from proxy.ts.
// Public cacheable pages keep this policy without unused Stripe.js hosts.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://challenges.cloudflare.com https://maps.googleapis.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://res.cloudinary.com https://cdn.sanity.io https://www.google-analytics.com https://*.googleusercontent.com https://*.ggpht.com https://maps.gstatic.com https://maps.googleapis.com https://places.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://maps.googleapis.com https://places.googleapis.com",
  "frame-src https://www.google.com https://checkout.stripe.com https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // R13.1: HSTS (Cloudflare also enforces HTTPS at the edge).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
];

const nextConfig: NextConfig = {
  // PREVIEW BRANCH ONLY. On main this is `cacheComponents: true` + `partialPrefetching: true`.
  // With Cache Components on, EVERY page that has to be rendered (not served from the build-time cache) hangs
  // on Cloudflare Workers ("the Workers runtime canceled this request because it detected that your Worker's
  // code had hung", Error 1101), reproduced in Cloudflare's local runtime with the built worker: all pages hang,
  // route handlers work, and it makes no difference whether the cache, database or password code is involved.
  // Off, the same build renders every page correctly, including after the cache window. `use cache` (menu,
  // schedule, notice, contact, offers) stays on through experimental.useCache; pages are rendered per request
  // instead of being prerendered shells, so they are slower than main intends. See docs/preview-deploy.md.
  cacheComponents: false,
  experimental: { useCache: true },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const headers = [...securityHeaders];
    if (!isProduction) {
      headers.push({ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" });
    }
    return [
      { source: "/:path*", headers },
      // Long-lived edge & browser caching for static public image files only (never the /menu HTML route).
      {
        source: "/(menu|images|home)/:path+",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
      {
        source: "/(logo-52.webp|logo-104.webp|logo-156.webp|share.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
      // The admin panel and its API are never indexed or cached (R11.4).
      {
        source: "/(admin|api/admin)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // Customer order pages and checkout are never indexed (R11.4, R13.15).
      {
        source: "/(order|checkout)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
