import { runAfter } from "@/lib/run-after";
import { getDb } from "@/lib/db/client";
import { emailSenderFromEnv } from "@/lib/email";
import { sendOrderEmails, sendOwnerPaymentAlert } from "@/lib/order-email";
import { SITE_URL } from "@/lib/shop";
import { stripeKeyLivemode } from "@/lib/stripe";
import { processStripeEvent, type StripeEvent } from "@/lib/stripe-webhook";
import { verifyStripeSignature } from "@/lib/stripe-signature";

// POST /api/stripe/webhook (R8.3-R8.5). The signature is checked against the
// RAW body before anything is parsed. Body size is strictly bounded so
// unauthenticated callers cannot exhaust Worker memory/CPU. Returns 2xx fast;
// a 5xx makes Stripe retry.
export const MAX_WEBHOOK_BYTES = 128_000;

async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook not configured", { status: 503 });

  const raw = await readBoundedText(request, MAX_WEBHOOK_BYTES);
  if (raw === null) return new Response("payload too large", { status: 413 });

  const sig = await verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret);
  if (!sig.ok) return new Response("invalid signature", { status: 400 });

  let event: StripeEvent;
  try {
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.id !== "string" ||
      typeof parsed?.type !== "string" ||
      typeof parsed?.data?.object !== "object" ||
      parsed.data.object === null
    ) {
      throw new Error("shape");
    }
    event = parsed as StripeEvent;
  } catch {
    return new Response("bad payload", { status: 400 });
  }

  const expectedLivemode =
    stripeKeyLivemode(process.env.STRIPE_SECRET_KEY) ?? (process.env.APP_ENV === "production" ? true : undefined);

  try {
    const db = getDb();
    const sender = emailSenderFromEnv();
    const shopTo = process.env.ORDER_NOTIFY_EMAIL || undefined;
    const result = await processStripeEvent(db, event, new Date(), {
      expectedLivemode,
      onPaid: (id) =>
        runAfter(() =>
          sendOrderEmails({ db, sender, siteUrl: SITE_URL, shopTo }, id),
        ),
      onAlert: (alert) =>
        runAfter(() =>
          sendOwnerPaymentAlert({ db, sender, fallbackTo: shopTo }, alert),
        ),
    });
    if (result === "livemode_mismatch") return new Response("livemode mismatch", { status: 400 });
    return Response.json({ received: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("stripe webhook failed", event.id, e instanceof Error ? e.message : e);
    return new Response("processing error", { status: 500 }); // Stripe will retry
  }
}
