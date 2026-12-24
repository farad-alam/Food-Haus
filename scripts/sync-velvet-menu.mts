import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, max } from "drizzle-orm";
import { auditLog, category, item, option, optionGroup, settings } from "../db/schema";
import { slugify } from "../lib/menu-model";
import { VELVET_CAKES, VELVET_MILKSHAKES } from "../lib/velvet-menu";

// One-time idempotent import for Velvet Desserts Menu V2:
// - Adds 9 Cake items into the Desserts category (£4.49 each)
// - Adds 42 individual Milkshakes into the Drinks category with item-level Size options
//   (Regular at base price / Large +£1.00; House Special Shakes corrected to £6.99 / £7.99)
// Guarded by an audit_log marker so subsequent deploys never overwrite or re-add items
// that the shop owner edits or deletes later in Admin -> Menu.

const MARKER_ACTION = "menu.import.velvet_v2";
const DEAD_DESSERT_PHOTO_KEY = "food-haus/menu/b926bdc6df5b7d92";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const db = drizzle(neon(url));

// Remove dead Cloudinary override for the Desserts category tile (returns 404)
// so the home page renders the built-in /home/cat-desserts-{128,256}.{avif,webp} photo.
const [settingsRow] = await db
  .select({ homeImages: settings.homeImages })
  .from(settings)
  .where(eq(settings.id, 1))
  .limit(1);

if (settingsRow?.homeImages && typeof settingsRow.homeImages === "object" && !Array.isArray(settingsRow.homeImages)) {
  const current = settingsRow.homeImages as Record<string, unknown>;
  const cats = current.categories;
  if (cats && typeof cats === "object" && !Array.isArray(cats) && (cats as Record<string, unknown>).desserts === DEAD_DESSERT_PHOTO_KEY) {
    const updatedCats = { ...(cats as Record<string, unknown>) };
    delete updatedCats.desserts;
    await db
      .update(settings)
      .set({ homeImages: { ...current, categories: updatedCats } })
      .where(eq(settings.id, 1));
    console.log("Removed broken Desserts category photo override (reverted to built-in tile).");
  }
}

const existingMarker = await db
  .select({ id: auditLog.id })
  .from(auditLog)
  .where(eq(auditLog.action, MARKER_ACTION))
  .limit(1);

if (existingMarker.length > 0) {
  console.log("Velvet Desserts & Milkshakes already imported; nothing to do.");
  process.exit(0);
}

async function ensureCategory(name: string, slug: string): Promise<number> {
  const [found] = await db.select({ id: category.id }).from(category).where(eq(category.slug, slug)).limit(1);
  if (found) return found.id;
  const [{ top }] = await db.select({ top: max(category.sortOrder) }).from(category);
  const [created] = await db
    .insert(category)
    .values({ name, slug, sortOrder: (top ?? 0) + 1, visible: true })
    .returning({ id: category.id });
  return created.id;
}

const dessertsCatId = await ensureCategory("Desserts", "desserts");
const drinksCatId = await ensureCategory("Drinks", "drinks");

const existingItems = await db.select({ slug: item.slug }).from(item);
const existingSlugs = new Set(existingItems.map((i) => i.slug));

const [{ topDessertSort }] = await db
  .select({ topDessertSort: max(item.sortOrder) })
  .from(item)
  .where(eq(item.categoryId, dessertsCatId));
let nextDessertSort = (topDessertSort ?? 0) + 1;

let cakesAdded = 0;
for (const c of VELVET_CAKES) {
  const slug = slugify(c.name);
  if (existingSlugs.has(slug)) continue;
  await db.insert(item).values({
    categoryId: dessertsCatId,
    name: c.name,
    slug,
    description: c.description,
    price: c.price,
    sortOrder: nextDessertSort++,
    visible: true,
    soldOut: false,
  });
  existingSlugs.add(slug);
  cakesAdded++;
}

const [{ topDrinkSort }] = await db
  .select({ topDrinkSort: max(item.sortOrder) })
  .from(item)
  .where(eq(item.categoryId, drinksCatId));
let nextDrinkSort = (topDrinkSort ?? 0) + 1;

let milkshakesAdded = 0;
for (const s of VELVET_MILKSHAKES) {
  const slug = slugify(s.name);
  if (existingSlugs.has(slug)) continue;
  const [inserted] = await db
    .insert(item)
    .values({
      categoryId: drinksCatId,
      name: s.name,
      slug,
      description: s.description,
      price: s.price,
      sortOrder: nextDrinkSort++,
      visible: true,
      soldOut: false,
    })
    .returning({ id: item.id });

  const [grp] = await db
    .insert(optionGroup)
    .values({
      itemId: inserted.id,
      categoryId: null,
      name: "Size",
      required: true,
      minPicks: 1,
      maxPicks: 1,
    })
    .returning({ id: optionGroup.id });

  await db.insert(option).values([
    { groupId: grp.id, name: "Regular", priceChange: 0, sortOrder: 0 },
    { groupId: grp.id, name: "Large", priceChange: s.largeExtra, sortOrder: 1 },
  ]);

  existingSlugs.add(slug);
  milkshakesAdded++;
}

await db.insert(auditLog).values({
  userId: null,
  action: MARKER_ACTION,
  entity: "menu",
  before: null,
  after: { cakesAdded, milkshakesAdded },
});

console.log(`Velvet Desserts import complete: ${cakesAdded} cakes added, ${milkshakesAdded} milkshakes added.`);
