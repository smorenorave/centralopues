import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdmin().catch(() => null);
  if (!admin) redirect("/admin/login");
  return <AdminShell adminName={admin.name}>{children}</AdminShell>;
}
