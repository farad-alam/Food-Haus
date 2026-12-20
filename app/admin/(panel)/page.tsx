import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderBoard } from "@/components/admin/order-board";
import { AdminSkeleton } from "@/components/loading-ui";
import { requireAdminPage } from "@/lib/admin/page-auth";
import { can } from "@/lib/auth/rbac";
import { getSchedule } from "@/lib/schedule-public";

export const metadata: Metadata = { title: "Live orders" };

export default function BoardPage() {
  return (
    <Suspense fallback={<AdminSkeleton label="Loading live orders…" />}>
      <Board />
    </Suspense>
  );
}

async function Board() {
  const [user, schedule] = await Promise.all([
    requireAdminPage("orders.view"), // authorised here as well as in the layout and the API
    getSchedule().catch(() => ({ hours: [], closures: [] })),
  ]);
  return (
    <OrderBoard
      canReports={can(user.role, "reports.view")}
      canHistory={can(user.role, "orders.history")}
      schedule={{ hours: schedule.hours, closures: schedule.closures }}
    />
  );
}
