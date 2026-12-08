import { requirePageAccess } from "@/lib/authorization";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { BankReconciliation } from "@/components/BankReconciliation";
export default async function ReconciliationPage() { await requirePageAccess("/conciliacion");
  const session = await requireSession();
  if (session.role !== "ADMIN") redirect("/dashboard");
  return <BankReconciliation/>;
}
