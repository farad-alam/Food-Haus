import type { Metadata } from "next";
import { Suspense } from "react";
import { MenuManager } from "@/components/admin/menu-manager";
import { AdminSkeleton } from "@/components/loading-ui";
import { requireAdminPage } from "@/lib/admin/page-auth";

export const metadata: Metadata = { title: "Menu" };

export default function MenuPage() {
  return (
    <Suspense fallback={<AdminSkeleton label="Loading menu manager…" />}>
      <Menu />
    </Suspense>
  );
}

async function Menu() {
  await requireAdminPage("menu.edit"); // owner and manager only; kitchen gets a 404
  return <MenuManager />;
}
