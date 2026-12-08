import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { registerSchema } from "@/lib/validators";
import { checkOrigin } from "@/lib/authorization";

function slugify(value: string) {
  const base = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 45);
  return `${base || "negocio"}-${crypto.randomUUID().slice(0, 6)}`;
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const input = registerSchema.parse(await request.json());
    const duplicate = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (duplicate) throw new AppError("Ya existe una cuenta con este correo.", 409, "EMAIL_IN_USE");
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await db.$transaction(async (tx) => {
      const business = await tx.business.create({ data: { name: input.businessName, slug: slugify(input.businessName), phone: input.phone } });
      const plan = await tx.plan.upsert({
        where: { code: "FREE" },
        update: {},
        create: { code: "FREE", name: "Inicial", description: "Plan de entrada para negocios nuevos", monthlyPrice: 0, featuresJson: JSON.stringify(["Ventas", "Inventario", "Catálogo"]) },
      });
      await tx.subscription.create({ data: { businessId: business.id, planId: plan.id, status: "TRIAL", endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } });
      return tx.user.create({ data: { businessId: business.id, name: input.ownerName, email: input.email, phone: input.phone, passwordHash, role: "ADMIN" }, include: { business: true } });
    });
    const token = await createSessionToken({ userId: user.id, businessId: user.businessId, name: user.name, role: user.role });
    const response = NextResponse.json({ user: { name: user.name, business: user.business.name } }, { status: 201 });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return response;
  } catch (error) {
    return apiError(error);
  }
}
