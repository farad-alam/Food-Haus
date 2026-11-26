import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, max } from "drizzle-orm";
import { category, deliveryZone, item, openingHours, option, settings } from "../db/schema";

// STARTER DATA for a preview whose owner has not entered it yet (runs once in the Cloudflare build, after the
// seed). It fills in only what is EMPTY and then records that it has run (settings.starters_applied_at), so a
// later build can never put back anything the owner has since changed or removed. The owner edits all of it in
// the admin: Settings (hours, delivery zones) and Menu (drinks).
//
//  - Opening hours: 3pm to 11pm every day (confirmed by the owner).
//  - Delivery zones: PLACEHOLDERS, LU1 to LU6, fee 2.50, minimum order 10.00, 40 minutes. The owner has not
//    confirmed the districts, fee, minimum or time: replace them before real orders. Customers are charged these.
//  - Drinks: PLACEHOLDERS, "Soft drink" 1.70 and "Red Bull" 1.99 (the owner's prices; the real drink names are
//    still to come). Allergens are left unentered on purpose (never guessed), so the allergen warning stays up.
//  - The "Make it a Meal" option name is replaced by the confirmed contents (price unchanged).
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const db = drizzle(neon(url));

const [row] = await db.select({ at: settings.startersAppliedAt }).from(settings).where(eq(settings.id, 1));
if (row?.at) {
  console.log("Starter data already applied; nothing to do.");
  process.exit(0);
}
if (!row) await db.insert(settings).values({ id: 1 });

const done: string[] = [];

if ((await db.select({ id: openingHours.id }).from(openingHours).limit(1)).length === 0) {
  await db.insert(openingHours).values([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: "15:00", closesAt: "23:00" })));
  done.push("opening hours 3pm-11pm daily");
}

if ((await db.select({ id: deliveryZone.id }).from(deliveryZone).limit(1)).length === 0) {
  await db.insert(deliveryZone).values(["LU1", "LU2", "LU3", "LU4", "LU5", "LU6"].map((district) => ({ district, fee: 250, minOrder: 1000, estimatedMinutes: 40, active: true })));
  done.push("PLACEHOLDER delivery zones LU1-LU6");
}

if ((await db.select({ id: category.id }).from(category).where(eq(category.slug, "drinks")).limit(1)).length === 0) {
  const [{ top }] = await db.select({ top: max(category.sortOrder) }).from(category);
  const [cat] = await db.insert(category).values({ name: "Drinks", slug: "drinks", sortOrder: (top ?? 0) + 1, visible: true }).returning({ id: category.id });
  await db.insert(item).values([
    { categoryId: cat.id, name: "Soft drink", slug: "soft-drink", description: "Choose from our drinks fridge.", price: 170, sortOrder: 1 },
    { categoryId: cat.id, name: "Red Bull", slug: "red-bull", description: "Energy drink.", price: 199, sortOrder: 2 },
  ]);
  done.push("PLACEHOLDER drinks");
}

const renamed = await db.update(option).set({ name: "Meal (regular chips + any drink)" }).where(eq(option.name, "Meal (fries + drink — contents TBC with owner)")).returning({ id: option.id });
if (renamed.length) done.push("meal option name");

await db.update(settings).set({ startersAppliedAt: new Date() }).where(eq(settings.id, 1));
console.log(done.length ? `Starter data applied: ${done.join(", ")}.` : "Starter data: everything was already filled in.");
