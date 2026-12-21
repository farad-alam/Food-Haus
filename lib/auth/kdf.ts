// Domain-separated subkey derivation using Web Crypto HKDF-SHA256.
// Prevents reusing a single root secret (SECRET_BOX_KEY) directly across
// different cryptographic primitives (AES-GCM, IP HMAC, password peppering).

const enc = new TextEncoder();
const SALT = enc.encode("food-haus:hkdf-salt:v1");

function masterBytes(secret: string): Uint8Array<ArrayBuffer> {
  const trimmed = secret.trim();
  // Prefer decoded 32-byte key when given a standard base64 SECRET_BOX_KEY,
  // falling back to raw UTF-8 bytes for non-base64 test/custom secrets.
  if (/^[A-Za-z0-9+/_-]{42,44}={0,2}$/.test(trimmed)) {
    try {
      const bin = atob(trimmed.replace(/-/g, "+").replace(/_/g, "/"));
      if (bin.length === 32) {
        const out = new Uint8Array(new ArrayBuffer(32));
        for (let i = 0; i < 32; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
    } catch {
      /* fall through to UTF-8 encoding */
    }
  }
  const bytes = enc.encode(trimmed);
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

export async function deriveSubkey(masterSecret: string, info: string): Promise<Uint8Array<ArrayBuffer>> {
  const ikm = await crypto.subtle.importKey("raw", masterBytes(masterSecret), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: SALT, info: enc.encode(info) },
    ikm,
    256,
  );
  return new Uint8Array(bits);
}
