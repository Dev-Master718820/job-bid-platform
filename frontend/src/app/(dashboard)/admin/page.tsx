import { redirect } from "next/navigation";
import { AdminWorkspace } from "@/components/admin/admin-workspace";
import { requireAccount } from "@/lib/auth";

export default async function AdminPage() {
  if ((await requireAccount()).role !== "admin") redirect("/dashboard");
  return <AdminWorkspace />;
}
