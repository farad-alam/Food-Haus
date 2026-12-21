import { readFileSync } from "node:fs";

// Runs first in the Cloudflare build (npm run cf:ci-build). Stops the build with a plain message,
// BEFORE touching the database, if something the deploy needs is missing or unsafe. Prints no secret values.
//
// NOTE: Cloudflare Workers runtime secrets (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
// TURNSTILE_SECRET_KEY, CRON_SECRET) are NOT exposed to the Cloudflare Builds container
// unless explicitly duplicated into Build Variables. We validate them whenever present,
// and strictly validate all build-time variables here.
const problems: string[] = [];
const isProd = process.env.APP_ENV === "production";

for (const name of ["DATABASE_URL", "SECRET_BOX_KEY", "NEXT_PUBLIC_SITE_URL"]) {
  if (!process.env[name]) problems.push(`Build variable ${name} is not set (Settings, Builds, Variables and secrets).`);
}
const key = process.env.SECRET_BOX_KEY;
if (key && Buffer.from(key, "base64").length !== 32) problems.push("SECRET_BOX_KEY must be 32 random bytes, base64 encoded.");
const site = process.env.NEXT_PUBLIC_SITE_URL;
if (site && !/^https:\/\/[a-z0-9.-]+$/i.test(site)) problems.push("NEXT_PUBLIC_SITE_URL must look like https://www.yourdomain.co.uk (https, no trailing slash, no path).");

// Build-time Turnstile site key is required in production (runtime TURNSTILE_SECRET_KEY is enforced at runtime).
const tsSite = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
const tsSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
if (isProd && !tsSite) {
  problems.push("NEXT_PUBLIC_TURNSTILE_SITE_KEY is required in production build variables.");
}
if (tsSecret && !tsSite) {
  problems.push("TURNSTILE_SECRET_KEY is set without NEXT_PUBLIC_TURNSTILE_SITE_KEY.");
}

// Validate runtime secrets when present (e.g. local deploys or CI environments that supply them).
const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
if (stripeKey) {
  if (!isProd && /^(sk|rk)_live_/.test(stripeKey)) {
    problems.push("Live Stripe key (sk_live_/rk_live_) is NOT allowed outside production (APP_ENV !== 'production').");
  }
  if (isProd && /^sk_live_/.test(stripeKey) && process.env.ALLOW_UNRESTRICTED_STRIPE_KEY !== "true") {
    problems.push("Use a least-privilege Stripe Restricted Key (rk_live_..., scoped to Checkout Sessions: Write) in production instead of an unrestricted sk_live_ key.");
  }
  if (isProd && !stripeWebhookSecret) {
    problems.push("STRIPE_WEBHOOK_SECRET must be set whenever STRIPE_SECRET_KEY is provided in production.");
  }
}

const cronSecret = process.env.CRON_SECRET?.trim();
if (cronSecret && cronSecret.length < 32) {
  problems.push("CRON_SECRET must be at least 32 characters.");
}

if (isProd && process.env.BOOTSTRAP_OWNER_PASSWORD) {
  problems.push("Remove BOOTSTRAP_OWNER_PASSWORD from production CI variables once the owner account exists.");
}

// The two cache stores must be real: the deploy fills them BEFORE the Worker is uploaded.
const config = readFileSync("wrangler.jsonc", "utf8");
if (config.includes("local-placeholder-replace-before-deploy")) {
  problems.push("wrangler.jsonc still has placeholder ids for the KV namespace and/or D1 database. Create them in the Cloudflare dashboard and commit the real ids.");
}

if (problems.length) {
  console.error("\nBuild stopped before doing anything:\n" + problems.map((p) => `  - ${p}`).join("\n") + "\n");
  process.exit(1);
}
console.log("Preflight OK: variables present, security invariants satisfied, cache ids are real.");
