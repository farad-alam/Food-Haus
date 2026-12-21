import { z } from "zod";
import { adminStore, jsonResponse } from "@/lib/admin/guard";
import { clientIp, MESSAGES, readJson, SERVER_ERROR, twoStepOffResponse } from "@/lib/admin/twofa-http";
import { checkSetupCredentials, confirmEnrolment } from "@/lib/auth/enrolment";
import { runtimePasswordHasher } from "@/lib/auth/password";
import { hashToken } from "@/lib/auth/service";
import { verifyTurnstile } from "@/lib/turnstile";

// POST /api/admin/2fa/setup/confirm: link + password again, plus a code from the new
// authenticator. Only then is 2FA switched on and the recovery codes shown (once).
const body = z.strictObject({
  token: z.string().min(10).max(200),
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
  code: z.string().trim().min(1).max(20),
  turnstileToken: z.string().max(2048).optional(),
});

export async function POST(request: Request) {
  const off = twoStepOffResponse();
  if (off) return off;
  const r = await readJson(request, body);
  if ("response" in r) return r.response;
  const ip = clientIp(request);
  const tsSecret = process.env.TURNSTILE_SECRET_KEY;
  if (tsSecret && !(await verifyTurnstile(r.data.turnstileToken, tsSecret, ip === "unknown" ? null : ip))) {
    return jsonResponse(403, { ok: false, code: "BOT_CHECK_FAILED", message: "We could not verify you are human. Please try again." });
  }
  try {
    const store = adminStore();
    const now = new Date();
    const chk = await checkSetupCredentials(store, r.data, ip, now, runtimePasswordHasher());
    if (!chk.ok) return jsonResponse(chk.reason === "locked" ? 429 : 403, { ok: false, code: chk.reason.toUpperCase(), message: chk.reason === "locked" ? MESSAGES.locked : MESSAGES.setup_invalid });
    const out = await confirmEnrolment(store, chk.user, r.data.code, now, { setupTokenHash: await hashToken(r.data.token) });
    if (!out.ok) return jsonResponse(out.reason === "invalid_code" ? 422 : 409, { ok: false, code: out.reason.toUpperCase(), message: MESSAGES[out.reason] });
    return jsonResponse(200, { ok: true, recoveryCodes: out.recoveryCodes });
  } catch (e) {
    console.error("2fa setup confirm failed", e instanceof Error ? e.message : e);
    return SERVER_ERROR();
  }
}
