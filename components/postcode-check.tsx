"use client";

import { useState } from "react";
import { formatDeliverySplit } from "@/lib/delivery-time";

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
        ? {
            ok: true,
            text: `We deliver to ${m[1]}: delivery ${zone.fee}, minimum order ${zone.minOrder}, about ${zone.minutes} minutes${zone.minutes > 20 ? ` (${formatDeliverySplit(zone.minutes)})` : ""}.`,
          }
        : { ok: false, text: `Sorry, we do not deliver to ${m[1]} yet. Collection is available.` },
    );
  }

  return (
    <form onSubmit={check} noValidate>
      <label htmlFor="home-postcode" className="sr-only">Your postcode</label>
      <div className="mt-3 flex flex-wrap gap-2 sm:flex-nowrap">
        <input
          id="home-postcode"
          type="text"
          autoComplete="postal-code"
          placeholder="Your postcode"
          maxLength={9}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="min-h-[44px] min-w-0 flex-1 rounded-full border border-ink/20 bg-white px-4 uppercase text-ink placeholder:text-neutral-500"
        />
        <button type="submit" className="btn !rounded-full border-ink bg-ink !px-6 text-white hover:bg-black">Check</button>
      </div>
      <p
        role="status"
        className={`mt-2.5 min-h-[1.75rem] font-bold ${
          result
            ? `inline-block rounded-lg px-3 py-1 text-sm ${result.ok ? "bg-ink text-[#6fe0a5]" : "bg-ink text-[#ff9b92]"}`
            : ""
        }`}
      >
        {result?.text}
      </p>
    </form>
  );
}
