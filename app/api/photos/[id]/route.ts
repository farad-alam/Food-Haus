import { eq } from "drizzle-orm";
import { menuPhoto } from "@/db/schema";
import { getDb } from "@/lib/db/client";

type Ctx = { params: Promise<{ id: string }> };

const HEX_16 = /^[0-9a-f]{16}$/;

export async function GET(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!HEX_16.test(id)) return new Response("Not found", { status: 404 });

  const [row] = await getDb()
    .select({ mime: menuPhoto.mime, dataBase64: menuPhoto.dataBase64 })
    .from(menuPhoto)
    .where(eq(menuPhoto.id, id))
    .limit(1);

  if (!row) return new Response("Not found", { status: 404 });

  const bin = atob(row.dataBase64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": row.mime,
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
