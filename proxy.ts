import { NextResponse, type NextRequest } from "next/server";

// Next.js 16 Proxy: issues per-request nonce-based strict CSP (NO 'unsafe-inline'
// in script-src) on security-sensitive dynamic routes (/checkout, /order/*, /admin/*)
// while leaving public catalog pages cacheable at the edge.

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function buildStrictCsp(pathname: string, nonce: string, isDev: boolean): string {
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isOrder = pathname.startsWith("/order/");
  const devEval = isDev ? " 'unsafe-eval'" : "";

  const scriptHosts = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    "https://challenges.cloudflare.com",
    // /checkout and /admin NEVER load analytics; /order/* may load GA4 (with token redacted) if configured.
    ...(isOrder ? ["https://www.googletagmanager.com"] : []),
  ].join(" ");

  const connectHosts = [
    "'self'",
    ...(isOrder ? ["https://www.google-analytics.com", "https://*.google-analytics.com", "https://*.analytics.google.com"] : []),
  ].join(" ");

  const imgHosts = [
    "'self'",
    "data:",
    "blob:",
    "https://res.cloudinary.com",
    ...(isOrder ? ["https://www.google-analytics.com"] : []),
  ].join(" ");

  const formAction = isAdmin ? "'self'" : "'self' https://checkout.stripe.com";

  return [
    "default-src 'self'",
    `script-src ${scriptHosts}${devEval}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgHosts}`,
    "font-src 'self'",
    `connect-src ${connectHosts}`,
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formAction}`,
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = randomNonce();
  const isDev = process.env.NODE_ENV === "development";
  const csp = buildStrictCsp(request.nextUrl.pathname, nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = {
  matcher: [
    {
      source: "/(checkout|order|admin)/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/(checkout|admin)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
