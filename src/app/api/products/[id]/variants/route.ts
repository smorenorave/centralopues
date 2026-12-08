import { assertPermission, withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { normalizeVariantAttributes, serializeVariant, variantAttributeSignature } from "@/lib/product-variants";
import { allocateNextVariantSku } from "@/lib/skus";
import { productVariantSchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string }> };
const include = {
  promotionLinks: { include: { promotion: true } },
  recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } },
} as const;

async function handleGET(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const product = await db.product.findFirst({ where: { id, businessId: session.businessId, active: true, type: "PRODUCT" }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } }, productVariants: { include, orderBy: { createdAt: "asc" } } } });
    if (!product) throw new AppError("Producto no encontrado.", 404, "NOT_FOUND");
    return NextResponse.json(product.productVariants.map((variant) => serializeVariant(product, variant)));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = productVariantSchema.parse(await request.json());
    if (input.trackStock && input.stock > 0) assertPermission(session, "inventory.create");
    const variant = await db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id, businessId: session.businessId, active: true, type: "PRODUCT" }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } } } });
      if (!product) throw new AppError("Producto no encontrado.", 404, "NOT_FOUND");
      const attributes = normalizeVariantAttributes(input.attributes); const signature = variantAttributeSignature(attributes, input.name);
      if (attributes.length !== input.attributes.length) throw new AppError("Cada atributo necesita nombre y valor.", 422, "INVALID_ATTRIBUTES");
      if (await tx.productVariant.count({ where: { businessId: session.businessId, productId: id, attributeSignature: signature } })) throw new AppError("Ya existe una variante con esa combinación de atributos.", 409, "DUPLICATE_VARIANT");
      if (input.barcode && (await tx.product.count({ where: { businessId: session.businessId, barcode: input.barcode } }) || await tx.productVariant.count({ where: { businessId: session.businessId, barcode: input.barcode } }))) throw new AppError("El código de barras ya está asignado.", 409, "DUPLICATE_BARCODE");
      const recipeInputs = input.inheritInputs ? [] : input.inputs;
      const inputIds = [...new Set(recipeInputs.map((item) => item.inputId))];
      if (inputIds.length !== recipeInputs.length) throw new AppError("Un insumo no puede repetirse.", 422);
      if (inputIds.length && await tx.product.count({ where: { id: { in: inputIds }, businessId: session.businessId, active: true, type: "INPUT" } }) !== inputIds.length) throw new AppError("Uno de los insumos no pertenece al negocio.", 422);
      const sku = await allocateNextVariantSku(tx, session.businessId, id);
      const created = await tx.productVariant.create({ data: { businessId: session.businessId, productId: id, sku, name: input.name, barcode: input.barcode, attributesJson: JSON.stringify(attributes), attributeSignature: signature, description: input.description, cost: input.cost, price: input.price, taxRate: input.taxRate, weight: input.weight, stock: input.trackStock ? input.stock : 0, minStock: input.trackStock ? input.minStock : 0, trackStock: input.trackStock, inheritsRecipe: input.inheritInputs, active: input.active } });
      if (recipeInputs.length) await tx.productVariantInput.createMany({ data: recipeInputs.map((item) => ({ businessId: session.businessId, variantId: created.id, inputId: item.inputId, quantity: item.quantity })) });
      if (input.trackStock && input.stock > 0) await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: id, variantId: created.id, userId: session.userId, type: "INITIAL", quantity: input.stock, stockBefore: 0, stockAfter: input.stock, unitCost: input.cost ?? product.cost, note: "Inventario inicial de variante" } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "PRODUCT_VARIANT", entityId: created.id, summary: `Creó una variante de ${product.name}`, data: { productId: id, sku } });
      return { product, created: await tx.productVariant.findUniqueOrThrow({ where: { id: created.id }, include }) };
    });
    return NextResponse.json(serializeVariant(variant.product, variant.created), { status: 201 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/products/[id]/variants", "GET", handleGET);
export const POST = withAuthorization("/api/products/[id]/variants", "POST", handlePOST);
