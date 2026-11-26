"use client";

import { useState } from "react";

// "Do you deliver to me?" on the home page. It checks the typed postcode's outward code (LU4, LU1 ...) against the
// shop's real active delivery zones, handed in by the server, and says what the delivery would cost. Nothing is
// sent anywhere and nothing is stored; the checkout does the real check again.
export type ZoneFact = { district: string; fee: string; minOrder: string; minutes: number };

const OUTWARD = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})?$/;

export function PostcodeCheck({ zones }: { zones: ZoneFact[] }) {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function check(e: React.FormEvent) {
    e.preventDefault();
    const m = value.toUpperCase().replace(/\s+/g, "").match(OUTWARD);
    if (!m) return setResult({ ok: false, text: "Enter a UK postcode, for example LU4 8NU." });
    const zone = zones.find((z) => z.district.toUpperCase() === m[1]);
    setResult(
      zone
        ? { ok: true, text: `We deliver to ${m[1]}: delivery ${zone.fee}, minimum order ${zone.minOrder}, about ${zone.minutes} minutes.` }
        : { ok: false, text: `Sorry, we do not deliver to ${m[1]} yet. Collection is available.` },
    );
  }

  return (
    <form onSubmit={check} noValidate>
      <label htmlFor="home-postcode" className="sr-only">Your postcode</label>
      <div className="mt-2 flex gap-2">
        <input
          id="home-postcode"
          type="text"
          autoComplete="postal-code"
          placeholder="Your postcode"
          maxLength={9}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line bg-ink px-3 uppercase text-text"
        />
        <button type="submit" className="btn btn-primary">Check</button>
      </div>
      <p role="status" className={`mt-2 min-h-[1.5rem] font-bold ${result ? (result.ok ? "text-ok" : "text-bad") : ""}`}>{result?.text}</p>
    </form>
  );
}
