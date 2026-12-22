import { z } from "zod";
import { MAX_LINES, MAX_QUANTITY } from "./pricing";

// R6.9, R6.14, R13.4: every checkout field is validated on the server against
// this schema. The object is STRICT: any key we don't define — including a
// `total`, `price` or `discount` a tampering client adds — is rejected, not
// silently ignored, so an attempt to inject prices is visible in the logs.

/**
 * Strips letters/invalid symbols and enforces exact UK mobile digit length
 * caps while typing or pasting (`11` digits for `07...`, `12` after `+` for
 * `+44...`, `14` for `0044...`).
 */
export function sanitiseUkPhoneInput(raw: string): string {
  const hasPlus = raw.trimStart().startsWith("+");
  const body = raw.replace(/[^\d\s]/g, "").replace(/\s+/g, " ").trimStart();
  const digits = body.replace(/\s/g, "");
  const maxDigits = hasPlus ? 12 : digits.startsWith("0044") ? 14 : 11;

  let count = 0;
  let out = hasPlus ? "+" : "";
  for (const ch of body) {
    if (ch >= "0" && ch <= "9") {
      if (count >= maxDigits) break;
      out += ch;
      count++;
    } else if (ch === " " && out.length > (hasPlus ? 1 : 0) && count < maxDigits) {
      out += ch;
    }
  }
  return out.trimEnd();
}

/**
 * Normalises UK mobile numbers to +447XXXXXXXXX, or null if not a real, valid
 * UK mobile number. Rejects letters/invalid symbols, wrong length, non-mobile
 * prefixes (070 personal / 076 pager), and obvious repeated dummy digits.
 */
export function normaliseUkMobile(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[^\d\s+().-]/.test(trimmed)) return null;
  if (trimmed.indexOf("+") > 0 || trimmed.indexOf("+") !== trimmed.lastIndexOf("+")) return null;
  let s = trimmed.replace(/[\s().-]/g, "");
  if (s.startsWith("0044")) s = `+${s.slice(2)}`;
  else if (s.startsWith("0")) s = `+44${s.slice(1)}`;
  if (!/^\+447[1-57-9]\d{8}$/.test(s)) return null;
  // Reject repeated identical trailing digits (e.g. 07111111111, 07999999999).
  if (/^\+447(\d)\1{8}$/.test(s)) return null;
  return s;
}

const ukMobile = z
  .string()
  .trim()
  .max(25)
  .transform((value, ctx) => {
    const n = normaliseUkMobile(value);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a UK mobile number, for example 07123 456789." });
      return z.NEVER;
    }
    return n;
  });

export const cartLine = z.strictObject({
  itemId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  optionIds: z.array(z.string().min(1).max(100)).max(10).default([]),
});

export const checkoutSchema = z
  .strictObject({
    // Generated in the browser per checkout attempt; makes a double tap or a
    // retry create exactly one order (R13.7).
    idempotencyKey: z.uuid(),
    items: z.array(cartLine).min(1).max(MAX_LINES),
    orderType: z.enum(["delivery", "collection"]),
    paymentMethod: z.enum(["card", "cash"]),
    name: z.string().trim().min(1, "Enter your name.").max(80),
    phone: ukMobile,
    email: z.email().max(254).transform((e) => e.toLowerCase()),
    address: z.string().trim().max(200).optional(),
    postcode: z.string().trim().max(10).optional(),
    note: z.string().trim().max(200).optional(), // R6.4: up to 200 characters
    promoCode: z.string().trim().max(40).optional(),
    // Cloudflare Turnstile token (R13.13); verified server-side before use.
    turnstileToken: z.string().max(2048).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.orderType === "delivery") {
      if (!v.address || v.address.length < 5) {
        ctx.addIssue({ code: "custom", path: ["address"], message: "Enter your delivery address." });
      }
      if (!v.postcode) {
        ctx.addIssue({ code: "custom", path: ["postcode"], message: "Enter your postcode." });
      }
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;

// Input for POST /api/quote: what the form needs priced. Same strictness and
// limits as checkout; no personal details, so nothing sensitive is sent just
// to preview a total.
export const quoteSchema = z.strictObject({
  items: z.array(cartLine).min(1).max(MAX_LINES),
  orderType: z.enum(["delivery", "collection"]),
  paymentMethod: z.enum(["card", "cash"]),
  postcode: z.string().trim().max(10).optional(),
  promoCode: z.string().trim().max(40).optional(),
});
export type QuoteInput = z.infer<typeof quoteSchema>;
