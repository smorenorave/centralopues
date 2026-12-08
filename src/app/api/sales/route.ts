import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { createSale } from "@/lib/sale-create";
import { saleSchema } from "@/lib/validators";
import type { Prisma } from "@/generated/prisma-client";

const saleInclude = {
  customer: { select: { id: true, name: true, phone: true } },
  user: { select: { name: true } },
  payments: true,
  appointment: {select:{id:true,startsAt:true}},
  items: { include: { inputConsumptions: true, comboComponents: true } },
} satisfies Prisma.SaleInclude;

type SaleWithDetails = Prisma.SaleGetPayload<{ include: typeof saleInclude }>;

function serializeSale(sale: SaleWithDetails) {
  return {
    ...sale,
    subtotal: Number(sale.subtotal),
    discount: Number(sale.discount),
    total: Number(sale.total),
    cashReceived: sale.cashReceived == null ? null : Number(sale.cashReceived),
    changeDue: sale.changeDue == null ? null : Number(sale.changeDue),
    items: sale.items.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      unitCost: Number(item.unitCost),
      discount: Number(item.discount),
      lineTotal: Number(item.lineTotal),
      inputConsumptions: item.inputConsumptions.map((consumption) => ({ ...consumption, quantity: Number(consumption.quantity), unitCost: Number(consumption.unitCost), totalCost: Number(consumption.totalCost) })),
      comboComponents: item.comboComponents.map((component) => ({ ...component, quantity: Number(component.quantity), unitCost: Number(component.unitCost), totalCost: Number(component.totalCost) })),
    })),
  };
}

function getSale(id: string, businessId: string) {
  return db.sale.findFirstOrThrow({ where: { id, businessId }, include: saleInclude });
}

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(); const search = request.nextUrl.searchParams.get("search")?.trim(); const status = request.nextUrl.searchParams.get("status") ?? undefined;
    const sales = await db.sale.findMany({
      where: { businessId: session.businessId, ...(status ? { status } : {}), ...(search ? { OR: [{ number: { contains: search } }, { customer: { name: { contains: search } } }] } : {}) },
      include: saleInclude,
      orderBy: { soldAt: "desc" }, take: 300,
    });
    return NextResponse.json(sales.map(serializeSale));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request) {
  let replay: { businessId: string; requestKey: string } | null = null;
  try {
    const session = await requireSession(); const input = saleSchema.parse(await request.json());
    const requestKey = request.headers.get("idempotency-key")?.trim() || null;
    if (requestKey && (requestKey.length < 8 || requestKey.length > 100 || !/^[a-zA-Z0-9:_-]+$/.test(requestKey))) {
      throw new AppError("La clave de la solicitud no es válida.", 422, "INVALID_IDEMPOTENCY_KEY");
    }
    if(requestKey?.startsWith("appointment:")) throw new AppError("Clave reservada para facturación de citas.",422);
    if (requestKey) {
      replay = { businessId: session.businessId, requestKey };
      const existing = await db.sale.findFirst({ where: replay, include: saleInclude });
      if (existing) return NextResponse.json(serializeSale(existing), { status: 200, headers: { "x-idempotent-replay": "true" } });
    }
    const saleId = await createSale(session,input,requestKey);
    return NextResponse.json(serializeSale(await getSale(saleId, session.businessId)), { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002" && replay) {
      const existing = await db.sale.findFirst({ where: replay, include: saleInclude });
      if (existing) return NextResponse.json(serializeSale(existing), { status: 200, headers: { "x-idempotent-replay": "true" } });
    }
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/sales", "GET", handleGET);
export const POST = withAuthorization("/api/sales", "POST", handlePOST);
