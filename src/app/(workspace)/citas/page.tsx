import { AppointmentsManager } from "@/components/AppointmentsManager";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
export const metadata = { title: "Citas" };
export default async function AppointmentsPage() {
  const session = await requireSession();
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { appointmentsEnabled: true } });
  if (!business?.appointmentsEnabled) redirect("/dashboard");
  return <AppointmentsManager/>;
}
