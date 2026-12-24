import { revalidatePath, revalidateTag } from "next/cache";
import { clearLocalCache, deleteKvCacheKeys } from "./local-cache";
import { runAfter } from "./run-after";

function purgeKv(keys: readonly string[]): void {
  const pending = deleteKvCacheKeys(keys);
  runAfter(() => pending);
}

/**
 * Called after every admin write to categories, items, prices, sold-out flags
 * or options (R6.3, R10.3). Clears local memory and Cloudflare KV immediately
 * so the next page view rebuilds from the database and refreshes KV for 24 h.
 * Ordering itself never uses this cache; checkout reads the database directly.
 */
export function refreshMenuCache(): void {
  clearLocalCache("menu");
  clearLocalCache("offers"); // offers show category names
  purgeKv(["menu", "offers:public"]);
  try {
    revalidateTag("menu", { expire: 0 });
    revalidateTag("offers", { expire: 0 }); // offers show category names, so a category change must refresh them too
    revalidatePath("/");
    revalidatePath("/menu");
    revalidatePath("/offers");
    revalidatePath("/allergens");
    revalidatePath("/areas/[slug]", "page");
    revalidatePath("/sitemap.xml");
  } catch (e) {
    // Outside a Next request (unit tests) there is nothing to refresh. In
    // production a failure is loud, but must not fail the admin's save: the
    // cache also expires by itself within 24 hours.
    if (!process.env.VITEST) console.error("menu cache refresh failed", e instanceof Error ? e.message : e);
  }
}

/** After an offer is created, edited or deleted: the public offers pages rebuild on their next view. */
export function refreshOffersCache(): void {
  clearLocalCache("offers");
  purgeKv(["offers:public"]);
  try {
    revalidateTag("offers", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/menu");
    revalidatePath("/offers");
  } catch (e) {
    if (!process.env.VITEST) console.error("offers cache refresh failed", e instanceof Error ? e.message : e);
  }
}

/** After opening hours, closed days, zones, contact, images, notice or the pause switch change: public pages show the new state on their next view. */
export function refreshSettingsCache(): void {
  clearLocalCache("settings");
  purgeKv(["settings:schedule", "settings:notice", "settings:contact", "settings:home-images", "settings:zones"]);
  try {
    revalidateTag("settings", { expire: 0 });
    revalidatePath("/", "layout");
    revalidatePath("/sitemap.xml");
  } catch (e) {
    if (!process.env.VITEST) console.error("settings cache refresh failed", e instanceof Error ? e.message : e);
  }
}
