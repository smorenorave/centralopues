import { assertPermission, withAuthorization } from "@/lib/authorization";
import { saveServiceDocuments } from "@/lib/service-documents";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { serializeProduct } from "@/lib/serializers";
import { productSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";
import { allocateNextSku } from "@/lib/skus";
import { allowedSaleTypes } from "@/lib/business-preferences";

const productInclude = {
  promotionLinks: { include: { promotion: true } },
  recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } },
  productVariants: { where: { active: true }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } } }, orderBy: { createdAt: "asc" as const } },
} as const;

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { businessMode: true } });
    const allowed = [...allowedSaleTypes(business.businessMode), ...(business.businessMode !== "SERVICES" ? ["INPUT"] : [])];
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const type = request.nextUrl.searchParams.get("type");
    const sellable = request.nextUrl.searchParams.get("sellable") === "true";
    const catalog = request.nextUrl.searchParams.get("catalog") === "true";
    const includeInactive = request.nextUrl.searchParams.get("inactive") === "true";
    if (type && !["PRODUCT", "SERVICE", "INPUT"].includes(type)) throw new AppError("Tipo de referencia inválido.", 422);
    if (type && !allowed.includes(type)) return NextResponse.json([]);
    const products = await db.product.findMany({
      where: {
        businessId: session.businessId,
        ...(includeInactive ? {} : { active: true }),
        ...(type ? { type } : { type: { in: sellable ? allowedSaleTypes(business.businessMode) : allowed } }),
        ...(sellable ? { OR: [{ type: "SERVICE" as const }, { showInSales: true }] } : {}),
        ...(catalog ? { type: { in: allowedSaleTypes(business.businessMode) }, showInCatalog: true } : {}),
        ...(search ? { AND: [{ OR: [{ name: { contains: search } }, { sku: { contains: search } }, { barcode: { contains: search } }, { category: { contains: search } }, { brand: { contains: search } }, { productVariants: { some: { active: true, OR: [{ sku: { contains: search } }, { barcode: { contains: search } }, { name: { contains: search } }, { attributesJson: { contains: search } }] } } }] }] } : {}),
      },
      include: productInclude,
      orderBy: [{ active: "desc" }, { type: "asc" }, { name: "asc" }],
      take: 500,
    });
    const serialized = products.map(serializeProduct);
    // En ventas se devuelve el producto principal con sus variantes anidadas. Así la
    // interfaz puede mostrar una sola ficha y exigir que el vendedor elija la variante.
    if (!catalog) return NextResponse.json(serialized);
    const flattened: unknown[] = [];
    for (const product of serialized) flattened.push(...(product.type === "PRODUCT" && product.variants.length ? product.variants : [product]));
    return NextResponse.json(flattened);
  } catch (error) {
    return apiError(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const raw = await request.json();
    const input = productSchema.parse(raw);
    if(input.stock>0) assertPermission(session,"inventory.create");
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { businessMode: true } });
    if ((input.type === "SERVICE" && business.businessMode === "PRODUCTS") || (input.type !== "SERVICE" && business.businessMode === "SERVICES")) throw new AppError("Ese tipo de referencia está desactivado en la modalidad del negocio.", 422);
    const product = await db.$transaction(async (tx) => {
      if (raw.consentRequirements !== undefined) await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
      const sku = await allocateNextSku(tx, session.businessId);
      const inputIds = [...new Set(input.inputs.map((item) => item.inputId))];
      if (inputIds.length !== input.inputs.length) throw new AppError("Un insumo no puede repetirse en la receta.", 422);
      if (inputIds.length) {
        const validInputs = await tx.product.count({ where: { id: { in: inputIds }, businessId: session.businessId, active: true, type: "INPUT" } });
        if (validInputs !== inputIds.length) throw new AppError("Uno de los insumos no pertenece al negocio.", 422);
      }
      if (input.barcode && await tx.product.count({ where: { businessId: session.businessId, barcode: input.barcode } })) throw new AppError("El código de barras ya está asignado.", 409, "DUPLICATE_BARCODE");
      const isService = input.type === "SERVICE";
      const { inputs, ...data } = input;
      const created = await tx.product.create({
        data: {
          ...data,
          sku,
          businessId: session.businessId,
          trackStock: isService ? false : input.trackStock,
          stock: isService || !input.trackStock ? 0 : input.stock,
          minStock: isService || !input.trackStock ? 0 : input.minStock,
        },
      });
      if (inputs.length && input.type !== "INPUT") {
        await tx.productInput.createMany({ data: inputs.map((item) => ({ businessId: session.businessId, productId: created.id, inputId: item.inputId, quantity: item.quantity })) });
      }
      if (!isService && input.trackStock && input.stock > 0) {
        await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: created.id, userId: session.userId, type: "INITIAL", quantity: input.stock, stockBefore: 0, stockAfter: input.stock, unitCost: input.cost, note: "Inventario inicial" } });
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: input.type, entityId: created.id, summary: `Creó ${created.name}` });
      if (raw.consentRequirements !== undefined) await saveServiceDocuments(tx, session, created.id, raw.consentRequirements);
      return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: productInclude });
    });
    return NextResponse.json(serializeProduct(product), { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/products", "GET", handleGET);
export const POST = withAuthorization("/api/products", "POST", handlePOST);
