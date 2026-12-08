import { requirePageAccess } from "@/lib/authorization";
import { LimitedCalendar } from "@/components/LimitedCalendar";
import { AppointmentsManager } from "@/components/AppointmentsManager";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
export const metadata = { title: "Citas" };
export default async function AppointmentsPage() { await requirePageAccess("/citas");
  const session = await requireSession();
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { appointmentsEnabled: true } });
  if (!business?.appointmentsEnabled) redirect("/sin-acceso");
  return session.role === "ADMIN" ? <AppointmentsManager/> : <LimitedCalendar/>;
}
