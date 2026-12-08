import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { readAppearance, type BusinessMode } from "@/lib/business-preferences";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession().catch(() => null);
  if (!session) redirect("/login");
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { name: true, currency: true, businessMode: true, appointmentsEnabled: true, appearanceJson: true, logoSize: true, logoPath: true, updatedAt: true, timezone: true } });
  if (!business) redirect("/login");
  return <AppShell userName={session.name} businessName={business.name} preferences={{ permissions:session.permissions, appointmentScope:session.appointmentScope, appointmentsEnabled: business.appointmentsEnabled, currency: business.currency, role: session.role, timezone: business.timezone, businessMode: business.businessMode as BusinessMode, appearance: readAppearance(business.appearanceJson), logoSize: business.logoSize, logoUrl: business.logoPath ? `/api/business/logo?v=${business.updatedAt.getTime()}` : null }}>{children}</AppShell>;
}
