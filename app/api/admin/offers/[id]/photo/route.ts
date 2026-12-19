import { eq } from "drizzle-orm";
import { offer } from "@/db/schema";
import { guard, jsonResponse } from "@/lib/admin/guard";
import { statusFor } from "@/lib/admin/http";
import { removeLocalOfferImage, removeOfferImage, setLocalOfferImage, setOfferImage } from "@/lib/admin/offers";
import { getDb } from "@/lib/db/client";
import { refreshOffersCache } from "@/lib/menu-cache";
import { getPhotoCloudName, PHOTO_SERVICE_MESSAGE, PHOTO_SETUP_MESSAGE, PhotoSetupError, requireCloudinary } from "@/lib/photos";
import { PhotoServiceError } from "@/lib/photos/cloudinary";
import { isLocalPhotoId } from "@/lib/photos/keys";
import { MAX_UPLOAD_BYTES } from "@/lib/photos/types";

type Ctx = { params: Promise<{ id: string }> };

const parseId = async (ctx: Ctx): Promise<number | null> => {
  const raw = (await ctx.params).id;
  if (!/^\d{1,9}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

const fail = (e: unknown, what: string) => {
  if (e instanceof PhotoSetupError) return jsonResponse(501, { ok: false, code: "PHOTOS_NOT_CONFIGURED", message: PHOTO_SETUP_MESSAGE });
  if (e instanceof PhotoServiceError) {
    console.error(`${what}: cloudinary unavailable`, e.status, e.message);
    return jsonResponse(502, { ok: false, code: "PHOTO_SERVICE_FAILED", message: PHOTO_SERVICE_MESSAGE });
  }
  console.error(`${what} failed`, e instanceof Error ? e.message : e);
  return jsonResponse(500, { ok: false, code: "SERVER_ERROR", message: "Something went wrong. Please try again." });
};

export async function POST(request: Request, ctx: Ctx) {
  const g = await guard(request, "offers.edit");
  if ("response" in g) return g.response;
  const id = await parseId(ctx);
  if (!id) return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Invalid offer id." });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    return jsonResponse(415, { ok: false, code: "BAD_CONTENT_TYPE", message: "Choose an image to upload." });
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES + 100_000) {
    return jsonResponse(413, { ok: false, code: "TOO_LARGE", message: `That file is too big. Photos can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Choose an image to upload." });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Choose an image to upload." });
  }

  try {
    const db = getDb();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = getPhotoCloudName()
      ? await setOfferImage(db, { userId: g.user.id, now: new Date() }, { cloudinary: requireCloudinary() }, id, bytes)
      : await setLocalOfferImage(db, { userId: g.user.id, now: new Date() }, id, bytes);
    if (!r.ok) return jsonResponse(statusFor(r.code), r);
    refreshOffersCache();
    return jsonResponse(200, r);
  } catch (e) {
    return fail(e, "offer image upload");
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const g = await guard(request, "offers.edit");
  if ("response" in g) return g.response;
  const id = await parseId(ctx);
  if (!id) return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Invalid offer id." });

  try {
    const db = getDb();
    const [row] = await db.select({ imageKey: offer.imageKey }).from(offer).where(eq(offer.id, id)).limit(1);
    const oldKey = row?.imageKey ?? null;
    const r = !oldKey || isLocalPhotoId(oldKey) || !getPhotoCloudName()
      ? await removeLocalOfferImage(db, { userId: g.user.id, now: new Date() }, id)
      : await removeOfferImage(db, { userId: g.user.id, now: new Date() }, { cloudinary: requireCloudinary() }, id);
    if (!r.ok) return jsonResponse(statusFor(r.code), r);
    refreshOffersCache();
    return jsonResponse(200, r);
  } catch (e) {
    return fail(e, "offer image remove");
  }
}
