import { getPublicOffers } from "@/lib/offers-public";

export const dynamic = "force-dynamic";

// Public offers endpoint (showOnSite = true only, no PII).
// Reads from the 24-hour Cloudflare KV cache (cleared immediately on admin edits),
// so Neon stays asleep without serving stale edge-cached JSON after an update.
export async function GET() {
  try {
    const offers = await getPublicOffers();
    return Response.json(
      { ok: true, offers },
      {
        status: 200,
        headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
      },
    );
  } catch (e) {
    console.error("public offers load failed", e instanceof Error ? e.message : e);
    return Response.json({ ok: false, offers: [] }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
