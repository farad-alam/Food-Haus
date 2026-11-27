import { guard, jsonResponse } from "@/lib/admin/guard";
import { idFromParam, statusFor } from "@/lib/admin/http";
import { MAX_LOCAL_PHOTO_BYTES, removeLocalItemPhoto, setLocalItemPhoto } from "@/lib/admin/local-photos";
import { getDb } from "@/lib/db/client";
import { refreshMenuCache } from "@/lib/menu-cache";
import { MAX_ALT_LENGTH } from "@/lib/photos/types";

// Built-in menu item photo upload & removal when Cloudinary is not configured.
// POST   multipart: `file` (JPEG, PNG or WebP) and optional `alt`
// DELETE remove the custom photo

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const g = await guard(request, "menu.edit");
  if ("response" in g) return g.response;
  const id = idFromParam((await ctx.params).id);
  if (id === null) return jsonResponse(404, { ok: false, code: "NOT_FOUND" });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    return jsonResponse(415, { ok: false, code: "BAD_CONTENT_TYPE", message: "Choose a photo to upload." });
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_LOCAL_PHOTO_BYTES + 100_000) {
    return jsonResponse(413, { ok: false, code: "TOO_LARGE", message: "That file is too big. Photos must be under 2 MB." });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Choose a photo to upload." });
  }
  const file = form.get("file");
  const alt = form.get("alt");
  if (!(file instanceof File) || file.size === 0) {
    return jsonResponse(400, { ok: false, code: "VALIDATION", message: "Choose a photo to upload." });
  }
  if (alt !== null && (typeof alt !== "string" || alt.length > MAX_ALT_LENGTH * 2)) {
    return jsonResponse(400, { ok: false, code: "VALIDATION", message: "The description is too long." });
  }
  try {
    const r = await setLocalItemPhoto(
      getDb(),
      { userId: g.user.id, now: new Date() },
      id,
      new Uint8Array(await file.arrayBuffer()),
      alt === null ? undefined : alt,
    );
    if (!r.ok) return jsonResponse(statusFor(r.code), r);
    refreshMenuCache();
    return jsonResponse(200, r);
  } catch (e) {
    console.error("local photo upload failed", e instanceof Error ? e.message : e);
    return jsonResponse(500, { ok: false, code: "SERVER_ERROR", message: "Something went wrong. Please try again." });
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const g = await guard(request, "menu.edit");
  if ("response" in g) return g.response;
  const id = idFromParam((await ctx.params).id);
  if (id === null) return jsonResponse(404, { ok: false, code: "NOT_FOUND" });
  try {
    const r = await removeLocalItemPhoto(getDb(), { userId: g.user.id, now: new Date() }, id);
    if (!r.ok) return jsonResponse(statusFor(r.code), r);
    refreshMenuCache();
    return jsonResponse(200, r);
  } catch (e) {
    console.error("local photo remove failed", e instanceof Error ? e.message : e);
    return jsonResponse(500, { ok: false, code: "SERVER_ERROR", message: "Something went wrong. Please try again." });
  }
}
