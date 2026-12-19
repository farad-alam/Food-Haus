import { eq } from "drizzle-orm";
import { item, menuPhoto, offer, settings } from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { parseHomeImages } from "@/lib/home-images";
import { imageDimensions } from "@/lib/photos/dimensions";
import { isLocalPhotoId } from "@/lib/photos/keys";
import { sniffImage } from "@/lib/photos/sniff";
import { MAX_ALT_LENGTH, MAX_SOURCE_PIXELS } from "@/lib/photos/types";
import { auditInsert, type Actor } from "./audit";
import type { Result } from "./settings";

// Built-in Postgres photo storage for menu items (used when Cloudinary is not configured).
// Validates actual image magic bytes + pixel dimensions before persisting, and caps at 2 MB
// (client canvas downscales uploads to ~50 KB 800x600 WebP before sending).

export const MAX_LOCAL_PHOTO_BYTES = 2 * 1024 * 1024;
const MIN_LOCAL = { width: 200, height: 150 };
const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

const cleanAlt = (alt: string | null | undefined) => {
  const t = (alt ?? "").trim().replace(/\s+/g, " ");
  return t ? t.slice(0, MAX_ALT_LENGTH) : null;
};

async function hashId(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return [...d.slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function cleanupLocalPhotoIfUnused(db: Db, photoKey: string | null | undefined): Promise<void> {
  if (!isLocalPhotoId(photoKey)) return;
  const [usedItem, usedOffer, [homeRow]] = await Promise.all([
    db.select({ id: item.id }).from(item).where(eq(item.photo, photoKey)).limit(1),
    db.select({ id: offer.id }).from(offer).where(eq(offer.imageKey, photoKey)).limit(1),
    db.select({ h: settings.homeImages }).from(settings).where(eq(settings.id, 1)).limit(1),
  ]);
  if (usedItem.length > 0 || usedOffer.length > 0) return;
  const home = parseHomeImages(homeRow?.h);
  if (home.hero?.key === photoKey || home.banner === photoKey || Object.values(home.categories).includes(photoKey)) return;
  await db.delete(menuPhoto).where(eq(menuPhoto.id, photoKey.slice(6)));
}

/** Validate and persist image bytes into the built-in menu_photo table, returning its `local/<hash>` key. */
export async function storeLocalPhotoBytes(db: Db, bytes: Uint8Array): Promise<Result<{ key: string }>> {
  if (bytes.byteLength > MAX_LOCAL_PHOTO_BYTES) {
    return { ok: false, code: "INVALID", message: "That file is too big. Photos must be under 2 MB." };
  }
  const kind = sniffImage(bytes);
  if (!kind) {
    return { ok: false, code: "INVALID", message: "That is not a JPEG, PNG or WebP photo. Please choose one of those." };
  }
  const dims = imageDimensions(bytes, kind);
  if (!dims || dims.width * dims.height > MAX_SOURCE_PIXELS) {
    return { ok: false, code: "INVALID", message: "We could not read that image. It may be damaged. Try another photo." };
  }
  if (dims.width < MIN_LOCAL.width || dims.height < MIN_LOCAL.height) {
    return { ok: false, code: "INVALID", message: `That photo is too small (needs at least ${MIN_LOCAL.width} x ${MIN_LOCAL.height} pixels).` };
  }
  const id = await hashId(bytes);
  await db
    .insert(menuPhoto)
    .values({ id, mime: MIME[kind], dataBase64: bytesToBase64(bytes) })
    .onConflictDoNothing();
  return { ok: true, key: `local/${id}` };
}

export async function setLocalItemPhoto(
  db: Db,
  a: Actor,
  itemId: number,
  bytes: Uint8Array,
  alt?: string | null,
): Promise<Result<{ photo: string }>> {
  const [before] = await db.select({ photo: item.photo, photoAlt: item.photoAlt }).from(item).where(eq(item.id, itemId)).limit(1);
  if (!before) return { ok: false, code: "NOT_FOUND", message: "Item not found." };

  const stored = await storeLocalPhotoBytes(db, bytes);
  if (!stored.ok) return stored;
  const key = stored.key;
  const photoAlt = alt === undefined ? before.photoAlt : cleanAlt(alt);

  await db.batch([
    db.update(item).set({ photo: key, photoAlt }).where(eq(item.id, itemId)),
    auditInsert(db, a, "menu.item.photo", `item:${itemId}`, before, { photo: key, photoAlt }),
  ]);

  if (before.photo && before.photo !== key) {
    await cleanupLocalPhotoIfUnused(db, before.photo);
  }
  return { ok: true, photo: key };
}

export async function removeLocalItemPhoto(db: Db, a: Actor, itemId: number): Promise<Result> {
  const [before] = await db.select({ photo: item.photo, photoAlt: item.photoAlt }).from(item).where(eq(item.id, itemId)).limit(1);
  if (!before) return { ok: false, code: "NOT_FOUND", message: "Item not found." };
  if (!before.photo) return { ok: false, code: "NOT_FOUND", message: "This item has no custom photo." };
  await db.batch([
    db.update(item).set({ photo: null, photoAlt: null }).where(eq(item.id, itemId)),
    auditInsert(db, a, "menu.item.photo.remove", `item:${itemId}`, before, null),
  ]);
  await cleanupLocalPhotoIfUnused(db, before.photo);
  return { ok: true };
}
