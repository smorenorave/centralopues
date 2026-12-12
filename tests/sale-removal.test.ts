import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "../src/generated/prisma-client";
import { AppError } from "../src/lib/app-error";
import { assertSaleNotReconciled, saleRemovalPlan, type SaleRemovalAppointment } from "../src/lib/sale-removal-rules";
import { voidSaleInTransaction } from "../src/lib/sale-removal";
import { validateTransactionAccess } from "../src/lib/request-access-context";

const appointment = (status: string, actions: string[] = [], procedures = 0): SaleRemovalAppointment => ({
  id: "appointment", status, activeSeconds: 0, events: actions.map(action => ({ action })), _count: { procedures },
});
const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

test("solo administración elimina ventas vigentes", () => {
  assert.throws(() => saleRemovalPlan("STAFF", "COMPLETED", []), code("FORBIDDEN"));
  assert.throws(() => saleRemovalPlan("ADMIN", "VOIDED", []), code("ALREADY_VOIDED"));
  assert.deepEqual(saleRemovalPlan("ADMIN", "COMPLETED", []), { restoreStock: true });
});

test("una degradación de administrador se revalida antes de eliminar aunque conserve sales.delete", async () => {
  const tx={
    $queryRaw:async()=>[],
    user:{findFirst:async()=>({role:"STAFF",appointmentScope:"ALL",accessRoles:[{role:{permissionsJson:JSON.stringify(["sales.read","sales.delete"])}}],accessOverrides:"{}"})},
    userSession:{findFirst:async()=>({id:"session"})},
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(validateTransactionAccess(tx,{businessId:"business",userId:"admin",sessionId:"session",permissions:["ADMIN","sales.read","sales.delete"],write:true}),code("FORBIDDEN"));
});

test("las reservas y atenciones visibles impiden eliminar la venta o su bono", () => {
  for (const status of ["SCHEDULED", "IN_PROGRESS", "PAUSED", "COMPLETED"]) {
    assert.throws(() => saleRemovalPlan("ADMIN", "COMPLETED", [appointment(status)]), code("APPOINTMENTS_PENDING_REMOVAL"));
  }
  assert.throws(() => saleRemovalPlan("ADMIN", "COMPLETED", [appointment("ARCHIVED"), appointment("SCHEDULED")]), code("APPOINTMENTS_PENDING_REMOVAL"));
});

test("eliminar atenciones retiradas conserva inventario consumido y sesiones completadas", () => {
  for (const item of [appointment("COMPLETED", ["HIDDEN_FROM_AGENDA"]), appointment("ARCHIVED", [], 1), appointment("ARCHIVED", ["IN_PROGRESS"]), { ...appointment("ARCHIVED"), activeSeconds: 12 }]) {
    assert.equal(saleRemovalPlan("ADMIN", "COMPLETED", [item]).restoreStock, false);
    assert.equal(item.status === "COMPLETED" || item.status === "ARCHIVED", true);
  }
  for (const status of ["CANCELLED", "NO_SHOW", "ARCHIVED"]) assert.equal(saleRemovalPlan("ADMIN", "COMPLETED", [appointment(status)]).restoreStock, true);
});

test("bloquea conciliaciones por venta, cobro o clave histórica y exige datos válidos", () => {
  for (const allocation of [{ key: "payment", saleId: "sale" }, { key: "payment" }, { key: "sale:sale" }]) {
    assert.throws(() => assertSaleNotReconciled("sale", ["payment"], [{ paymentsJson: JSON.stringify([allocation]) }]), code("SALE_RECONCILED"));
  }
  assert.doesNotThrow(() => assertSaleNotReconciled("sale", ["payment"], [{ paymentsJson: JSON.stringify([{ key: "other", saleId: "other-sale" }]) }]));
  for (const paymentsJson of ["broken", "{}", "[null]"]) assert.throws(() => assertSaleNotReconciled("sale", [], [{ paymentsJson }]), code("INVALID_BANK_MATCH"));
});

const session = { businessId: "business", userId: "admin", role: "ADMIN", name: "Administrador" };

// In-memory transaction: no database connection or production records are used.
function fixture(appointments: SaleRemovalAppointment[] = [], matches: { paymentsJson: string }[] = []) {
  let status = "COMPLETED", stock = 3;
  const audit: { dataJson: string }[] = [], movements: { quantity: number }[] = [];
  const scoped = (query: { where: { businessId?: string } }) => assert.equal(query.where.businessId, session.businessId);
  const tx = {
    $queryRaw: async () => [],
    sale: {
      findFirst: async (query: { where: { businessId: string } }) => {
        scoped(query);
        return { id: "sale", status, number: "V-TEST", notes: null, payments: [{ id: "payment" }], items: [{ quantity: 2, product: { id: "product", type: "PRODUCT", trackStock: true }, variant: null, comboComponents: [], inputConsumptions: [] }] };
      },
      updateMany: async (query: { where: { businessId: string; status: string }; data: { status: string } }) => {
        scoped(query); assert.equal(query.where.status, "COMPLETED");
        if (status !== "COMPLETED") return { count: 0 };
        status = query.data.status; return { count: 1 };
      },
      findUniqueOrThrow: async () => ({ id: "sale", status }),
    },
    appointment: { findMany: async (query: { where: { businessId: string } }) => { scoped(query); return appointments; } },
    bankMatch: { findMany: async (query: { where: { businessId: string; status: string } }) => { scoped(query); assert.equal(query.where.status, "CONFIRMED"); return matches; } },
    product: {
      updateMany: async (query: { where: { businessId: string }; data: { stock: { increment: number } } }) => { scoped(query); stock += query.data.stock.increment; return { count: 1 }; },
      findFirstOrThrow: async () => ({ stock }),
    },
    inventoryMovement: { create: async ({ data }: { data: { quantity: number } }) => { movements.push(data); } },
    auditLog: { create: async ({ data }: { data: { dataJson: string } }) => { audit.push(data); } },
  } as unknown as Prisma.TransactionClient;
  return { tx, state: () => ({ status, stock, audit, movements }) };
}

test("la eliminación transaccional restituye stock una sola vez sin borrar ventas ni pagos", async () => {
  const f = fixture();
  await voidSaleInTransaction(f.tx, session, "sale", "Registro duplicado");
  assert.equal(f.state().status, "VOIDED"); assert.equal(f.state().stock, 5); assert.equal(f.state().movements.length, 1);
  assert.equal(JSON.parse(f.state().audit[0].dataJson).stockRestored, true);
  assert.equal(JSON.parse(f.state().audit[0].dataJson).paymentsPreserved, true);
  await assert.rejects(voidSaleInTransaction(f.tx, session, "sale", "Reintento duplicado"), code("ALREADY_VOIDED"));
  assert.equal(f.state().stock, 5); assert.equal(f.state().movements.length, 1);
});

test("la eliminación de una atención retirada conserva el inventario y registra la decisión", async () => {
  const f = fixture([appointment("COMPLETED", ["HIDDEN_FROM_AGENDA"], 1)]);
  await voidSaleInTransaction(f.tx, session, "sale", "Limpieza de pruebas");
  assert.equal(f.state().status, "VOIDED"); assert.equal(f.state().stock, 3); assert.equal(f.state().movements.length, 0);
  assert.equal(JSON.parse(f.state().audit[0].dataJson).stockRestored, false);
  assert.deepEqual(JSON.parse(f.state().audit[0].dataJson).appointmentIds, ["appointment"]);
});

test("permisos, reservas y conciliaciones se comprueban antes de cualquier modificación", async () => {
  for (const [f, actor, expected] of [
    [fixture(), { ...session, role: "STAFF" }, "FORBIDDEN"],
    [fixture([appointment("SCHEDULED")]), session, "APPOINTMENTS_PENDING_REMOVAL"],
    [fixture([], [{ paymentsJson: JSON.stringify([{ key: "payment" }]) }]), session, "SALE_RECONCILED"],
  ] as const) {
    await assert.rejects(voidSaleInTransaction(f.tx, actor, "sale", "Registro duplicado"), code(expected));
    assert.equal(f.state().status, "COMPLETED"); assert.equal(f.state().stock, 3); assert.equal(f.state().audit.length, 0);
  }
});
