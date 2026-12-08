import { customerWhere } from "@/lib/record-ownership";
import { withAuthorization } from "@/lib/authorization";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { customerSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const search = request.nextUrl.searchParams.get("search")?.trim();
    if(session.role!=="ADMIN") return NextResponse.json(await db.customer.findMany({where:{...customerWhere(session),active:true,...(search?{OR:[{name:{contains:search}},{phone:{contains:search}},{email:{contains:search}}]}:{})},select:{id:true,name:true,phone:true,email:true,document:true},orderBy:{name:"asc"},take:500}));
    const [customers, purchaseStats] = await Promise.all([
      db.customer.findMany({
        where: { businessId: session.businessId, active: true, ...(search ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }, { email: { contains: search } }, { document: { contains: search } }] } : {}) },
        orderBy: { name: "asc" }, take: request.nextUrl.searchParams.get("directory") === "all" ? undefined : 500,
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

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const raw=await request.json();
    const input = session.role==="ADMIN"?customerSchema.parse(raw):customerSchema.omit({notes:true}).strict().parse(raw);
    const customer = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
      const matches = [
        ...(input.document ? [{ document: input.document }] : []),
        ...(input.email ? [{ email: input.email }] : []),
        ...(input.phone ? [{ phone: input.phone, name: input.name }] : []),
      ];
      if (matches.length) {
        const duplicate = await tx.customer.findFirst({ where: { ...customerWhere(session), OR: matches } });
        if (duplicate) throw new AppError(`Ya existe el cliente ${duplicate.name} con estos datos${duplicate.active ? ". Búscalo y selecciónalo." : ". Está archivado; reactívalo desde Clientes."}`, 409, "CUSTOMER_EXISTS");
      }
      const created = await tx.customer.create({ data: { ...input, businessId: session.businessId, createdById: session.userId } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "CUSTOMER", entityId: created.id, summary: `Creó el cliente ${created.name}` });
      return created;
    });
    return NextResponse.json(session.role==="ADMIN"?{ ...customer, appointmentCount: 0, purchaseCount: 0, totalPurchased: 0, lastPurchase: null }:{id:customer.id,name:customer.name,phone:customer.phone,email:customer.email,document:customer.document}, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

async function handleDELETE(request: Request) {
  try {
    const session = await requireSession();
    const { ids } = z.object({ ids: z.array(z.string().min(1).max(64)).min(1) }).parse(await request.json());
    const uniqueIds = [...new Set(ids)].sort();
    const count = await db.$transaction(async (tx) => {
      let archived = 0;
      for (let start = 0; start < uniqueIds.length; start += 500) {
        const batch = uniqueIds.slice(start, start + 500);
        const result = await tx.customer.updateMany({
          where: { ...customerWhere(session), active: true, id: { in: batch } },
          data: { active: false },
        });
        archived += result.count;
        if (result.count) await writeAudit(tx, {
          businessId: session.businessId, userId: session.userId, action: "ARCHIVE",
          entity: "CUSTOMER", entityId: session.businessId,
          summary: `Archivó ${result.count} clientes`, data: { selectedIds: batch },
        });
      }
      return archived;
    }, { timeout: 60_000 });
    return NextResponse.json({ count });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/customers", "GET", handleGET);
export const POST = withAuthorization("/api/customers", "POST", handlePOST);
export const DELETE = withAuthorization("/api/customers", "DELETE", handleDELETE);
