import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { LoadingSpinner } from "@/components/loading-ui";
import { requireAdminPage } from "@/lib/admin/page-auth";
import { readinessFromMenu } from "@/lib/allergen-readiness";
import { can } from "@/lib/auth/rbac";
import { getMenu } from "@/lib/menu";
import { getSchedule } from "@/lib/schedule-public";
import { shopState } from "@/lib/shop-status";

// Everything under (panel) needs a signed-in user. Each PAGE also calls
// requireAdminPage with its own permission: a layout alone is not a control,
// because layouts do not re-render on client-side navigation.
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading Food Haus Admin…" />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage("orders.view");
  const canMenu = can(user.role, "menu.edit");
  const [readiness, schedule] = await Promise.all([
    canMenu ? getMenu().then(readinessFromMenu) : Promise.resolve(null),
    getSchedule().catch(() => null),
  ]);
  const state = schedule ? shopState(schedule, new Date()) : { open: false, reason: "no_hours" as const };
  return (
    <AdminShell
      email={user.email}
      role={user.role}
      canSettings={can(user.role, "settings.edit")}
      canMenu={canMenu}
      canOffers={can(user.role, "offers.edit")}
      canHistory={can(user.role, "orders.history")}
      canReports={can(user.role, "reports.view")}
      initialShop={{ open: state.open, reason: state.reason }}
      initialReadiness={readiness}
    >
      {children}
    </AdminShell>
  );
}
