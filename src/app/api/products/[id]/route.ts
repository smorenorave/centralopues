import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { serializeProduct } from "@/lib/serializers";
import { productSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

type Context = { params: Promise<{ id: string }> };

const productInclude = {
  promotionLinks: { include: { promotion: true } },
  recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } },
  productVariants: { where: { active: true }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } } }, orderBy: { createdAt: "asc" as const } },
} as const;

export async function GET(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const product = await db.product.findFirst({ where: { id, businessId: session.businessId }, include: productInclude });
    if (!product) throw new AppError("Producto no encontrado.", 404, "NOT_FOUND");
    return NextResponse.json(serializeProduct(product));
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const input = productSchema.parse(await request.json());
    const existing = await db.product.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Referencia no encontrada.", 404, "NOT_FOUND");
    const product = await db.$transaction(async (tx) => {
      const inputIds = [...new Set(input.inputs.map((item) => item.inputId))];
      if (inputIds.includes(id)) throw new AppError("Un producto no puede consumirse a sí mismo.", 422);
      if (inputIds.length !== input.inputs.length) throw new AppError("Un insumo no puede repetirse en la receta.", 422);
      if (inputIds.length) {
        const validInputs = await tx.product.count({ where: { id: { in: inputIds }, businessId: session.businessId, active: true, type: "INPUT" } });
        if (validInputs !== inputIds.length) throw new AppError("Uno de los insumos no pertenece al negocio.", 422);
      }
      if (input.barcode && await tx.product.count({ where: { businessId: session.businessId, barcode: input.barcode, id: { not: id } } })) throw new AppError("El código de barras ya está asignado.", 409, "DUPLICATE_BARCODE");
      const isService = input.type === "SERVICE";
      const nextTrackStock = !isService && input.trackStock;
      const nextStock = nextTrackStock ? input.stock : 0;
      const beforeStock = Number(existing.stock);
      const { inputs, ...data } = input;
      await tx.productInput.deleteMany({ where: { businessId: session.businessId, productId: id } });
      const updated = await tx.product.update({
        where: { id },
        data: {
          ...data,
          trackStock: nextTrackStock,
          stock: nextStock,
          minStock: nextTrackStock ? input.minStock : 0,
        },
      });
      if (inputs.length && input.type !== "INPUT") {
        await tx.productInput.createMany({ data: inputs.map((item) => ({ businessId: session.businessId, productId: id, inputId: item.inputId, quantity: item.quantity })) });
      }
      if (beforeStock !== nextStock) {
        await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: id, userId: session.userId, type: "ADJUSTMENT", quantity: nextStock - beforeStock, stockBefore: beforeStock, stockAfter: nextStock, unitCost: input.cost, note: "Ajuste desde edición de referencia" } });
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: input.type, entityId: id, summary: `Actualizó ${updated.name}`, data: { stockBefore: beforeStock, stockAfter: nextStock } });
      return tx.product.findUniqueOrThrow({ where: { id }, include: productInclude });
    });
    return NextResponse.json(serializeProduct(product));
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_: Request, context: Context) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const existing = await db.product.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Referencia no encontrada.", 404, "NOT_FOUND");
    const recipeUses = await db.productInput.count({ where: { businessId: session.businessId, inputId: id, product: { active: true } } });
    if (recipeUses) throw new AppError("Este insumo está en recetas activas. Retíralo de esas recetas antes de archivarlo.", 409, "INPUT_IN_USE");
    await db.$transaction(async (tx) => {
      await tx.product.updateMany({ where: { id, businessId: session.businessId }, data: { active: false } });
      await tx.productVariant.updateMany({ where: { productId: id, businessId: session.businessId }, data: { active: false } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: existing.type, entityId: id, summary: `Archivó ${existing.name}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
