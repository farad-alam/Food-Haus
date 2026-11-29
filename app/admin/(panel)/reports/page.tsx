import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardView } from "@/components/admin/dashboard";
import { AdminSkeleton } from "@/components/loading-ui";
import { requireAdminPage } from "@/lib/admin/page-auth";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <Suspense fallback={<AdminSkeleton label="Loading sales reports…" />}>
      <Reports />
    </Suspense>
  );
}

async function Reports() {
  await requireAdminPage("reports.view"); // owner and manager only; kitchen gets a 404
  return <DashboardView />;
}
