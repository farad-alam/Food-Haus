// Stripe webhook signature verification (R8.4), on Web Crypto so it runs on
// Cloudflare Workers unchanged. Scheme per Stripe's docs: the `Stripe-Signature`
// header carries `t=<unix seconds>` and one or more `v1=<hex>` values, where
// v1 = HMAC-SHA256(endpoint secret, `${t}.${rawBody}`).
//
// Rules enforced here:
//  - the signature is checked against the RAW request body, exactly as received
//    (never a re-serialised JSON.parse result);
//  - the timestamp must be unique and within the tolerance (default 5 minutes) to block replays;
//  - header size and `v1` signature count are capped so an attacker cannot force repeated HMAC work;
//  - HMAC-SHA256 is computed ONCE and compared in constant time against each candidate.

const HEX64 = /^[0-9a-f]{64}$/;
export const MAX_SIGNATURE_HEADER_LENGTH = 2048;
export const MAX_V1_SIGNATURES = 5;

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export type SignatureResult = { ok: true; timestamp: number } | { ok: false; reason: string };

export async function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  options: { nowMs?: number; toleranceSeconds?: number } = {},
): Promise<SignatureResult> {
  if (!secret) return { ok: false, reason: "no_secret_configured" };
  if (!header) return { ok: false, reason: "missing_header" };
  if (header.length > MAX_SIGNATURE_HEADER_LENGTH) return { ok: false, reason: "header_too_large" };

  let timestamp: number | null = null;
  let seenTimestamp = false;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") {
      if (seenTimestamp) return { ok: false, reason: "duplicate_timestamp" };
      seenTimestamp = true;
      if (/^\d{1,12}$/.test(value)) timestamp = Number(value);
    } else if (key === "v1") {
      if (signatures.length >= MAX_V1_SIGNATURES) return { ok: false, reason: "too_many_signatures" };
      signatures.push(value.toLowerCase());
    }
  }
  if (timestamp === null) return { ok: false, reason: "bad_timestamp" };
  if (signatures.length === 0) return { ok: false, reason: "no_v1_signature" };

  const tolerance = options.toleranceSeconds ?? 300;
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - timestamp) > tolerance) return { ok: false, reason: "timestamp_outside_tolerance" };

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  // Compute the expected digest ONCE, then compare against each candidate in constant time.
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${rawBody}`)));

  let matched = false;
  for (const sig of signatures) {
    if (!HEX64.test(sig)) continue;
    if (constantTimeEqual(expected, hexToBytes(sig))) matched = true;
  }
  return matched ? { ok: true, timestamp } : { ok: false, reason: "signature_mismatch" };
}
