import { AppError } from "./app-error";

export type SaleRemovalAppointment = { id: string; status: string; activeSeconds: number; events: { action: string }[]; _count: { procedures: number } };

export function saleRemovalPlan(role: string, status: string, appointments: SaleRemovalAppointment[]) {
  if (role !== "ADMIN") throw new AppError("Solo un administrador puede eliminar ventas.", 403, "FORBIDDEN");
  if (status !== "COMPLETED") throw new AppError("La venta ya está eliminada o anulada.", 409, "ALREADY_VOIDED");
  if (appointments.some(a => !["CANCELLED", "NO_SHOW", "ARCHIVED"].includes(a.status) && !(a.status === "COMPLETED" && a.events.some(e => e.action === "HIDDEN_FROM_AGENDA")))) {
    throw new AppError("Primero elimina de la agenda las citas vinculadas a esta venta y las sesiones de sus bonos. Después podrás eliminar la venta.", 409, "APPOINTMENTS_PENDING_REMOVAL");
  }
  const attended = appointments.some(a => a.status === "COMPLETED" || a.activeSeconds > 0 || a._count.procedures > 0 || a.events.some(e => ["IN_PROGRESS", "PAUSED", "COMPLETED"].includes(e.action)));
  return { restoreStock: !attended };
}

export function assertSaleNotReconciled(saleId: string, paymentIds: string[], matches: { paymentsJson: string }[]) {
  const keys = new Set([`sale:${saleId}`, ...paymentIds]);
  for (const match of matches) {
    let allocations: unknown;
    try { allocations = JSON.parse(match.paymentsJson); } catch { throw new AppError("Revisa las conciliaciones bancarias antes de eliminar esta venta.", 409, "INVALID_BANK_MATCH"); }
    if (!Array.isArray(allocations) || allocations.some(p => !p || typeof p !== "object" || typeof p.key !== "string")) throw new AppError("Revisa las conciliaciones bancarias antes de eliminar esta venta.", 409, "INVALID_BANK_MATCH");
    if (allocations.some(p => p.saleId === saleId || keys.has(p.key))) {
      throw new AppError("Esta venta tiene cobros conciliados. Desvincúlalos en Conciliación bancaria antes de eliminarla.", 409, "SALE_RECONCILED");
    }
  }
}
