import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { AppShell } from "@/components/AppShell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession().catch(() => null);
  if (!session) redirect("/login");
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { name: true } });
  if (!business) redirect("/login");
  return <AppShell userName={session.name} businessName={business.name}>{children}</AppShell>;
}
