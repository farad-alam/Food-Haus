import { getDb } from "@/lib/db/client";
import { loadPublicOffers } from "@/lib/offers-public";

export const dynamic = "force-dynamic";

// Live public offers endpoint (showOnSite = true only, no PII).
// Lets statically/ISR-cached pages immediately reflect offers created or edited in Admin.
export async function GET() {
  try {
    const offers = await loadPublicOffers(getDb());
    return Response.json(
      { ok: true, offers },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("public offers load failed", e instanceof Error ? e.message : e);
    return Response.json({ ok: false, offers: [] }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
