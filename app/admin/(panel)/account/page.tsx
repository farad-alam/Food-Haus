import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountSecurity } from "@/components/admin/twofa";
import { LoadingSpinner } from "@/components/loading-ui";
import { adminStore } from "@/lib/admin/guard";
import { requireAdminPage } from "@/lib/admin/page-auth";
import { twoStepEnabled } from "@/lib/auth/config";
import { requiresTwoStep } from "@/lib/auth/rbac";

export const metadata: Metadata = { title: "My account", robots: { index: false } };

export default function AccountPage({ searchParams }: { searchParams: Promise<{ recovery?: string }> }) {
  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <div className="border-b border-line pb-4">
        <h1 className="font-display text-3xl leading-none tracking-wide sm:text-4xl">My Account</h1>
        <p className="mt-1.5 text-sm text-muted">Your admin sign-in details and security settings.</p>
      </div>
      <Suspense fallback={<LoadingSpinner label="Loading account…" />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Account({ searchParams }: { searchParams: Promise<{ recovery?: string }> }) {
  const user = await requireAdminPage("orders.view");
  const store = adminStore();
  const twoStep = twoStepEnabled();
  const [rec, left] = twoStep ? [await store.findUserById(user.id), await store.countRecoveryCodes(user.id)] : [null, 0];
  const q = (await searchParams).recovery;
  const used = q !== undefined && /^\d{1,2}$/.test(q) ? Number(q) : null;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Signed in as</p>
        <p className="mt-1 text-lg font-bold text-text">{user.email}</p>
        <span className="mt-2 inline-block rounded-full bg-brand/15 px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-brand">
          {user.role}
        </span>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-2xl">Sign-in security</h2>
        <div className="mt-3">
          {twoStep ? (
            <AccountSecurity applicable={requiresTwoStep(user.role)} enrolled={!!rec?.totpSecret} recoveryLeft={left} usedRecovery={used} />
          ) : (
            <p className="text-sm text-muted">You sign in with your email and password. Two-step verification is currently disabled for this deployment.</p>
          )}
        </div>
      </div>
    </div>
  );
}
