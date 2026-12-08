import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { supplierSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(); const search = request.nextUrl.searchParams.get("search")?.trim();
    const [suppliers, supplyStats] = await Promise.all([
      db.supplier.findMany({
        where: { businessId: session.businessId, active: true, ...(search ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }, { email: { contains: search } }] } : {}) },
        include: { products: { include: { product: { select: { id: true, name: true, sku: true } } } } },
        orderBy: { name: "asc" }, take: 500,
      }),
      db.inventoryMovement.groupBy({ by: ["supplierId"], where: { businessId: session.businessId, type: "IN", supplierId: { not: null } }, _count: { _all: true }, _max: { createdAt: true } }),
    ]);
    const stats = new Map(supplyStats.map((item) => [item.supplierId, item]));
    return NextResponse.json(suppliers.map(({ products, ...supplier }) => { const stat = stats.get(supplier.id); return { ...supplier, products: products.map((link) => link.product), supplyCount: stat?._count._all ?? 0, lastSupply: stat?._max.createdAt ?? null }; }));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession(); const input = supplierSchema.parse(await request.json());
    const validCount = await db.product.count({ where: { businessId: session.businessId, id: { in: input.productIds }, active: true } });
    if (validCount !== input.productIds.length) return NextResponse.json({ error: "Uno de los productos no pertenece al negocio." }, { status: 422 });
    const supplier = await db.$transaction(async (tx) => {
      const created = await tx.supplier.create({ data: { businessId: session.businessId, name: input.name, phone: input.phone, email: input.email, notes: input.notes, products: { create: input.productIds.map((productId) => ({ businessId: session.businessId, productId })) } }, include: { products: { include: { product: true } } } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "SUPPLIER", entityId: created.id, summary: `Creó el proveedor ${created.name}` });
      return created;
    });
    return NextResponse.json({ ...supplier, products: supplier.products.map((link) => link.product), supplyCount: 0, lastSupply: null }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/suppliers", "GET", handleGET);
export const POST = withAuthorization("/api/suppliers", "POST", handlePOST);
