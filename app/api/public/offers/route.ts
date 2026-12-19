import { getDb } from "@/lib/db/client";
import { loadPublicOffers } from "@/lib/offers-public";

export const revalidate = 3600;

// Cached public offers endpoint (showOnSite = true only, no PII).
// Edge-cached so bots or external callers never wake the database on every request.
export async function GET() {
  try {
    const offers = await loadPublicOffers(getDb());
    return Response.json(
      { ok: true, offers },
      {
        status: 200,
        headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
      },
    );
  } catch (e) {
    console.error("public offers load failed", e instanceof Error ? e.message : e);
    return Response.json({ ok: false, offers: [] }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
