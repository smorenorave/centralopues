import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma-client";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin();
    const params = request.nextUrl.searchParams;
    const search = params.get("search")?.trim();
    const status = params.get("status")?.trim();
    const plan = params.get("plan")?.trim();
    const fromValue = params.get("from")?.trim();
    const toValue = params.get("to")?.trim();
    const page = Math.max(1, Number(params.get("page")) || 1);
    const onlyDeleted = params.get("deleted") === "only";
    const perPage = Math.min(100, Math.max(10, Number(params.get("perPage")) || 25));
    const from = fromValue ? new Date(`${fromValue}T00:00:00.000Z`) : null;
    const to = toValue ? new Date(`${toValue}T23:59:59.999Z`) : null;
    const where: Prisma.BusinessWhereInput = {
      deletedAt: onlyDeleted ? { not: null } : null,
      ...(search ? { OR: [{ name: { contains: search } }, { slug: { contains: search } }, { taxId: { contains: search } }, { users: { some: { email: { contains: search } } } }] } : {}),
      ...(status && status !== "ALL" ? { status } : {}),
      ...(plan && plan !== "ALL" ? { subscription: { plan: { code: plan } } } : {}),
      ...((from || to) ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const [businesses, total, plans] = await Promise.all([
      db.business.findMany({
        where,
        select: { id: true, name: true, slug: true, phone: true, status: true, active: true, deletedAt: true, createdAt: true, updatedAt: true, subscription: { select: { status: true, endsAt: true, plan: { select: { code: true, name: true } } } }, _count: { select: { users: true, products: true, sales: true } } },
        orderBy: { createdAt: "desc" }, skip: (page - 1) * perPage, take: perPage,
      }),
      db.business.count({ where }),
      db.plan.findMany({ where: { active: true }, select: { code: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    return NextResponse.json({ businesses, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), plans });
  } catch (error) {
    return apiError(error);
  }
}
