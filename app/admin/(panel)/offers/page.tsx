import type { Metadata } from "next";
import { Suspense } from "react";
import { OffersManager } from "@/components/admin/offers-manager";
import { AdminSkeleton } from "@/components/loading-ui";
import { requireAdminPage } from "@/lib/admin/page-auth";

export const metadata: Metadata = { title: "Offers" };

export default function OffersPage() {
  return (
    <Suspense fallback={<AdminSkeleton label="Loading offers…" />}>
      <Offers />
    </Suspense>
  );
}

async function Offers() {
  await requireAdminPage("offers.edit"); // owner and manager only; kitchen gets a 404
  return <OffersManager />;
}
