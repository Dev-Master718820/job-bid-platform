import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/shell";
import { requireAccount } from "@/lib/auth";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <AppShell account={await requireAccount()}>{children}</AppShell>;
}
