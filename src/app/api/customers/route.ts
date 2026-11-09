import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { customerSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const [customers, purchaseStats] = await Promise.all([
      db.customer.findMany({
        where: { businessId: session.businessId, active: true, ...(search ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }, { email: { contains: search } }, { document: { contains: search } }] } : {}) },
        orderBy: { name: "asc" }, take: 500,
        include: { _count: { select: { appointments: { where: { businessId: session.businessId } } } } },
      }),
      db.sale.groupBy({ by: ["customerId"], where: { businessId: session.businessId, status: "COMPLETED", customerId: { not: null } }, _count: { _all: true }, _sum: { total: true }, _max: { soldAt: true } }),
    ]);
    const stats = new Map(purchaseStats.map((item) => [item.customerId, item]));
    return NextResponse.json(customers.map(({ _count, ...customer }) => { const stat = stats.get(customer.id); return { ...customer, appointmentCount: _count.appointments, purchaseCount: stat?._count._all ?? 0, totalPurchased: Number(stat?._sum.total ?? 0), lastPurchase: stat?._max.soldAt ?? null }; }));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const input = customerSchema.parse(await request.json());
    const customer = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
      const matches = [
        ...(input.document ? [{ document: input.document }] : []),
        ...(input.email ? [{ email: input.email }] : []),
        ...(input.phone ? [{ phone: input.phone, name: input.name }] : []),
      ];
      if (matches.length) {
        const duplicate = await tx.customer.findFirst({ where: { businessId: session.businessId, OR: matches } });
        if (duplicate) throw new AppError(`Ya existe el cliente ${duplicate.name} con estos datos${duplicate.active ? ". Búscalo y selecciónalo." : ". Está archivado; reactívalo desde Clientes."}`, 409, "CUSTOMER_EXISTS");
      }
      const created = await tx.customer.create({ data: { ...input, businessId: session.businessId } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "CUSTOMER", entityId: created.id, summary: `Creó el cliente ${created.name}` });
      return created;
    });
    return NextResponse.json({ ...customer, appointmentCount: 0, purchaseCount: 0, totalPurchased: 0, lastPurchase: null }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
