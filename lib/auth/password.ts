// Password hashing and policy (R13.3).
//
// Two supported versioned formats:
//  1. `pbkdf2-sha256$<iterations>$<salt>$<dk>`: legacy / standalone PBKDF2-HMAC-SHA256
//     (600,000 iterations by default, using native Web Crypto where supported and
//     audited pure-JS @noble/hashes fallback on Workers above 100,000 iterations).
//  2. `pbkdf2-sha256-p1$<iterations>$<salt>$<dk>`: Workers-native peppered PBKDF2-HMAC-SHA256
//     at 100,000 iterations (native C++ Web Crypto on Cloudflare Workers, ~5 ms non-blocking).
//     Pre-hashes `HMAC-SHA256(pepper, NFKC(password))` using an HKDF-derived server pepper
//     so an offline database dump without the runtime secret cannot be brute-forced, while
//     eliminating the ~2-5 s synchronous JS isolate freeze on Cloudflare Workers.
//
// Legacy hashes verify seamlessly and upgrade transparently on the user's next sign-in.

import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { deriveSubkey } from "./kdf";

const PREFIX = "pbkdf2-sha256";
const PEPPERED_PREFIX = "pbkdf2-sha256-p1";
export const DEFAULT_ITERATIONS = 600_000;
export const WORKERS_PEPPERED_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;

const DUMMY_SALT_B64 = "AAAAAAAAAAAAAAAAAAAAAA"; // 16 zero bytes (base64url)
const DUMMY_DK_B64 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // 32 zero bytes (base64url)

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Cloudflare Workers' Web Crypto caps PBKDF2 at this many iterations; anything higher needs the JS fallback. */
export const WEBCRYPTO_MAX_ITERATIONS_WORKERS = 100_000;

/** The same PBKDF2-HMAC-SHA256 in pure JavaScript (slower, runs anywhere). Exported so tests can compare it with the native one. */
export function deriveJs(password: string, salt: Uint8Array, iterations: number): Uint8Array {
  return pbkdf2(sha256, new TextEncoder().encode(password.normalize("NFKC")), salt, { c: iterations, dkLen: KEY_BITS / 8 });
}

async function deriveBytes(input: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  try {
    const key = await crypto.subtle.importKey("raw", input, "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, KEY_BITS);
    return new Uint8Array(bits);
  } catch (e) {
    // Only the known limit is handled: "iteration counts above 100000 are not supported" on Workers. Any other
    // failure is a real error and is thrown, never silently retried.
    if (iterations > WEBCRYPTO_MAX_ITERATIONS_WORKERS && /iteration|not supported|NotSupported/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e))) {
      return pbkdf2(sha256, input, salt, { c: iterations, dkLen: KEY_BITS / 8 });
    }
    throw e;
  }
}

function encodePassword(password: string): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(password.normalize("NFKC"));
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

async function pepperedInput(password: string, masterSecret: string): Promise<Uint8Array<ArrayBuffer>> {
  const subkey = await deriveSubkey(masterSecret, "food-haus:password-pepper:v1");
  const hmacKey = await crypto.subtle.importKey("raw", subkey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", hmacKey, encodePassword(password));
  return new Uint8Array(mac);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export type PasswordHasher = {
  hash(password: string): Promise<string>;
  verify(password: string, stored: string): Promise<boolean>;
  needsRehash(stored: string): boolean;
  /** Precomputed valid dummy hash string for constant-time unknown-user checks (zero cold-start CPU). */
  readonly dummyHash?: string;
};

export function createPasswordHasher(iterations: number = DEFAULT_ITERATIONS): PasswordHasher {
  return {
    dummyHash: `${PREFIX}$${iterations}$${DUMMY_SALT_B64}$${DUMMY_DK_B64}`,
    async hash(password) {
      const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
      crypto.getRandomValues(salt);
      const dk = await deriveBytes(encodePassword(password), salt, iterations);
      return `${PREFIX}$${iterations}$${toB64(salt)}$${toB64(dk)}`;
    },
    async verify(password, stored) {
      const parts = stored.split("$");
      if (parts.length !== 4 || parts[0] !== PREFIX) return false;
      const iter = Number(parts[1]);
      const salt = fromB64(parts[2]);
      const expected = fromB64(parts[3]);
      if (!Number.isInteger(iter) || iter < 1 || iter > 10_000_000 || !salt || !expected) return false;
      return constantTimeEqual(await deriveBytes(encodePassword(password), salt, iter), expected);
    },
    needsRehash(stored) {
      const parts = stored.split("$");
      return parts.length !== 4 || parts[0] !== PREFIX || Number(parts[1]) < iterations;
    },
  };
}

/**
 * Workers-native peppered PBKDF2-HMAC-SHA256 hasher:
 *  - New hashes run natively in Web Crypto at 100k iterations (~5ms, non-blocking) with an HKDF server pepper.
 *  - Existing unpeppered 600k hashes still verify and report `needsRehash(stored) === true` so they upgrade seamlessly.
 */
export function createPepperedPasswordHasher(
  masterSecret: string,
  iterations: number = WORKERS_PEPPERED_ITERATIONS,
): PasswordHasher {
  return {
    dummyHash: `${PEPPERED_PREFIX}$${iterations}$${DUMMY_SALT_B64}$${DUMMY_DK_B64}`,
    async hash(password) {
      const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
      crypto.getRandomValues(salt);
      const dk = await deriveBytes(await pepperedInput(password, masterSecret), salt, iterations);
      return `${PEPPERED_PREFIX}$${iterations}$${toB64(salt)}$${toB64(dk)}`;
    },
    async verify(password, stored) {
      const parts = stored.split("$");
      if (parts.length !== 4) return false;
      const [prefix, iterRaw, saltRaw, expectedRaw] = parts;
      const iter = Number(iterRaw);
      const salt = fromB64(saltRaw);
      const expected = fromB64(expectedRaw);
      if (!Number.isInteger(iter) || iter < 1 || iter > 10_000_000 || !salt || !expected) return false;
      if (prefix === PEPPERED_PREFIX) {
        return constantTimeEqual(await deriveBytes(await pepperedInput(password, masterSecret), salt, iter), expected);
      }
      if (prefix === PREFIX) {
        return constantTimeEqual(await deriveBytes(encodePassword(password), salt, iter), expected);
      }
      return false;
    },
    needsRehash(stored) {
      const parts = stored.split("$");
      return parts.length !== 4 || parts[0] !== PEPPERED_PREFIX || Number(parts[1]) < iterations;
    },
  };
}

export const passwordHasher = createPasswordHasher();

/** Runtime hasher for API routes: uses fast Workers-native peppered PBKDF2 when a secret is configured. */
export function runtimePasswordHasher(): PasswordHasher {
  const secret = process.env.PASSWORD_PEPPER?.trim() || process.env.SECRET_BOX_KEY?.trim();
  return secret ? createPepperedPasswordHasher(secret) : passwordHasher;
}

// ---- policy ---------------------------------------------------------------

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// A deliberately small blocklist of the passwords that actually get used in
// shops. Length does most of the work; this stops the obvious ones.
const COMMON = new Set([
  "password1234", "password12345", "123456789012", "qwertyuiop12", "letmein12345",
  "foodhaus12345", "foodhaus1234", "burgerburger", "welcome12345", "admin1234567",
]);

export function validatePasswordPolicy(password: string, context: { email?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return "That password is too common.";
  if (/^(.)\1+$/.test(password)) return "That password is too repetitive.";
  const local = context.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "Don’t include your email name in your password.";
  return null;
}
