import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { calculateSale, fromCents, toCents } from "@/lib/money";
import { saleSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";
import type { Prisma } from "@/generated/prisma-client";
import { getPromotionalPrice, isScheduledActive } from "@/lib/promotions";
import { withTransactionRetry } from "@/lib/concurrency";
import { parseVariantAttributes, variantLabel } from "@/lib/product-variants";

function saleNumber(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: "year" | "month" | "day") => parts.find((part) => part.type === type)?.value ?? "00";
  const date = `${get("year")}${get("month")}${get("day")}`;
  return `V-${date}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

const saleInclude = {
  customer: { select: { id: true, name: true, phone: true } },
  user: { select: { name: true } },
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

export async function GET(request: NextRequest) {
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

export async function POST(request: Request) {
  let replay: { businessId: string; requestKey: string } | null = null;
  try {
    const session = await requireSession(); const input = saleSchema.parse(await request.json());
    const requestKey = request.headers.get("idempotency-key")?.trim() || null;
    if (requestKey && (requestKey.length < 8 || requestKey.length > 100 || !/^[a-zA-Z0-9:_-]+$/.test(requestKey))) {
      throw new AppError("La clave de la solicitud no es válida.", 422, "INVALID_IDEMPOTENCY_KEY");
    }
    if (requestKey) {
      replay = { businessId: session.businessId, requestKey };
      const existing = await db.sale.findFirst({ where: replay, include: saleInclude });
      if (existing) return NextResponse.json(serializeSale(existing), { status: 200, headers: { "x-idempotent-replay": "true" } });
    }
    const uniqueIds = [...new Set(input.items.flatMap((item) => item.productId ? [item.productId] : []))];
    const variantIds = [...new Set(input.items.flatMap((item) => item.variantId ? [item.variantId] : []))];
    const comboIds = [...new Set(input.items.flatMap((item) => item.comboId ? [item.comboId] : []))];
    const [products, combos, business] = await Promise.all([
      db.product.findMany({
        where: { id: { in: uniqueIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] }, OR: [{ type: "SERVICE" }, { showInSales: true }] },
        include: {
          promotionLinks: { include: { promotion: true } },
          recipeInputs: { include: { input: true } },
          productVariants: { where: { active: true }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: true } } } },
        },
      }),
      db.combo.findMany({
        where: { id: { in: comboIds }, businessId: session.businessId, active: true, deletedAt: null },
        include: { items: { include: { product: { include: { recipeInputs: { include: { input: true } } } }, variant: { include: { recipeInputs: { include: { input: true } } } } } } },
      }),
      db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { timezone: true } }),
    ]);
    if (products.length !== uniqueIds.length) throw new AppError("Uno de los productos no existe o está archivado.", 422);
    const loadedVariants = products.flatMap((product) => product.productVariants);
    if (loadedVariants.filter((variant) => variantIds.includes(variant.id)).length !== variantIds.length) throw new AppError("Una de las variantes no existe o está archivada.", 422);
    if (combos.length !== comboIds.length || combos.some((combo) => !isScheduledActive(combo) || combo.items.some((item) => !item.product.active || (item.variant && !item.variant.active) || !["PRODUCT", "SERVICE"].includes(item.product.type)))) throw new AppError("Uno de los combos no existe, no está vigente o contiene referencias archivadas.", 422);
    if (input.customerId) {
      const customer = await db.customer.findFirst({ where: { id: input.customerId, businessId: session.businessId, active: true }, select: { id: true } });
      if (!customer) throw new AppError("El cliente seleccionado no existe.", 422);
    }
    const productMap = new Map(products.map((product) => [product.id, product]));
    const variantMap = new Map(loadedVariants.map((variant) => [variant.id, variant]));
    const comboMap = new Map(combos.map((combo) => [combo.id, combo]));
    const pricedItems = input.items.map((item) => {
      if (item.freeSale) return { ...item, unitPrice: item.freeSale.value };
      if (item.comboId) return { ...item, productId: null, unitPrice: Number(comboMap.get(item.comboId)!.price) };
      const product = productMap.get(item.productId!)!;
      const variant = item.variantId ? variantMap.get(item.variantId)! : null;
      if (variant && variant.productId !== product.id) throw new AppError("La variante no pertenece al producto seleccionado.", 422, "VARIANT_PRODUCT_MISMATCH");
      if (product.productVariants.length && !variant) throw new AppError(`Selecciona una variante de ${product.name}.`, 422, "VARIANT_REQUIRED");
      const originalPrice = Number(variant?.price ?? product.price);
      const pricing = getPromotionalPrice(originalPrice, variant?.promotionLinks ?? product.promotionLinks, variant ? product.promotionLinks : []);
      return { ...item, comboId: null, unitPrice: pricing.promotion ? pricing.price : item.unitPrice ?? originalPrice };
    });
    const totals = calculateSale(pricedItems, input.discount);
    const cashReceived = input.paymentMethod === "CASH" ? input.cashReceived : null;
    if (input.paymentMethod === "CASH" && cashReceived == null) {
      throw new AppError("Indica el dinero recibido para completar el pago en efectivo.", 422, "CASH_RECEIVED_REQUIRED");
    }
    if (cashReceived != null && toCents(cashReceived) < toCents(totals.total)) {
      throw new AppError(`Faltan ${fromCents(toCents(totals.total) - toCents(cashReceived))} para completar el pago.`, 422, "INSUFFICIENT_CASH");
    }
    const changeDue = cashReceived == null ? null : fromCents(toCents(cashReceived) - toCents(totals.total));

    const saleId = await withTransactionRetry(() => db.$transaction(async (tx) => {
      const sale = await tx.sale.create({ data: { businessId: session.businessId, userId: session.userId, customerId: input.customerId || null, number: saleNumber(business.timezone), paymentMethod: input.paymentMethod, subtotal: totals.subtotal, discount: totals.globalDiscount + totals.itemDiscount, total: totals.total, cashReceived, changeDue, requestKey, notes: input.notes } });
      for (const item of pricedItems) {
        const lineTotal = fromCents(Math.round(toCents(item.unitPrice) * item.quantity) - toCents(item.discount));
        if (item.freeSale) {
          await tx.saleItem.create({ data: { businessId: session.businessId, saleId: sale.id, productName: item.freeSale.concept, sku: "VENTA-LIBRE", quantity: item.quantity, unitPrice: item.unitPrice, unitCost: 0, discount: item.discount, lineTotal } });
          continue;
        }
        const combo = item.comboId ? comboMap.get(item.comboId)! : null;
        const product = item.productId ? productMap.get(item.productId)! : null;
        const variant = item.variantId ? variantMap.get(item.variantId)! : null;
        const comboUnitCost = combo ? combo.items.reduce((sum, component) => sum + Number(component.variant?.cost ?? component.product.cost) * Number(component.quantity), 0) : 0;
        const variantName = variant ? variantLabel(parseVariantAttributes(variant.attributesJson), variant.name) : null;
        const saleItem = await tx.saleItem.create({ data: { businessId: session.businessId, saleId: sale.id, productId: product?.id ?? null, variantId: variant?.id ?? null, comboId: combo?.id ?? null, productName: combo?.name ?? (variantName ? `${product!.name} · ${variantName}` : product!.name), sku: combo ? `COMBO-${combo.id.slice(-6).toUpperCase()}` : variant?.sku ?? product!.sku, quantity: item.quantity, unitPrice: item.unitPrice, unitCost: combo ? comboUnitCost : variant?.cost ?? product!.cost, discount: item.discount, lineTotal } });
        const components = combo ? combo.items.map((component) => ({ product: component.product, variant: component.variant, quantity: Number(component.quantity) * item.quantity })) : [{ product: product!, variant, quantity: item.quantity }];
        for (const component of components) {
          const soldProduct = component.product;
          const soldVariant = component.variant;
          const soldQuantity = component.quantity;
          if (combo) {
            const soldVariantName = soldVariant ? variantLabel(parseVariantAttributes(soldVariant.attributesJson), soldVariant.name) : null;
            const componentCost = Number(soldVariant?.cost ?? soldProduct.cost);
            await tx.saleComboComponent.create({ data: { businessId: session.businessId, saleItemId: saleItem.id, productId: soldProduct.id, variantId: soldVariant?.id ?? null, productName: soldVariantName ? `${soldProduct.name} · ${soldVariantName}` : soldProduct.name, sku: soldVariant?.sku ?? soldProduct.sku, quantity: soldQuantity, unitCost: componentCost, totalCost: fromCents(Math.round(toCents(componentCost) * soldQuantity)) } });
          }
        if (soldProduct.type === "PRODUCT" && (soldVariant?.trackStock ?? soldProduct.trackStock)) {
          if (soldVariant) {
            const updated = await tx.productVariant.updateMany({ where: { id: soldVariant.id, productId: soldProduct.id, businessId: session.businessId, stock: { gte: soldQuantity } }, data: { stock: { decrement: soldQuantity } } });
            if (updated.count !== 1) throw new AppError(`No hay stock suficiente de ${soldProduct.name} · ${variantLabel(parseVariantAttributes(soldVariant.attributesJson), soldVariant.name)}.`, 409, "INSUFFICIENT_STOCK");
            const fresh = await tx.productVariant.findUniqueOrThrow({ where: { id: soldVariant.id } }); const after = Number(fresh.stock);
            await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: soldProduct.id, variantId: soldVariant.id, userId: session.userId, saleId: sale.id, type: combo ? "SALE_COMBO" : "SALE", quantity: -soldQuantity, stockBefore: after + soldQuantity, stockAfter: after, note: `${combo ? `${combo.name} · ` : ""}Venta ${sale.number}` } });
          } else {
            const updated = await tx.product.updateMany({ where: { id: soldProduct.id, businessId: session.businessId, stock: { gte: soldQuantity } }, data: { stock: { decrement: soldQuantity } } });
            if (updated.count !== 1) throw new AppError(`No hay stock suficiente de ${soldProduct.name}.`, 409, "INSUFFICIENT_STOCK");
            const fresh = await tx.product.findUniqueOrThrow({ where: { id: soldProduct.id } }); const after = Number(fresh.stock);
            await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: soldProduct.id, userId: session.userId, saleId: sale.id, type: combo ? "SALE_COMBO" : "SALE", quantity: -soldQuantity, stockBefore: after + soldQuantity, stockAfter: after, note: `${combo ? `${combo.name} · ` : ""}Venta ${sale.number}` } });
          }
        }
        const recipe = soldVariant && !soldVariant.inheritsRecipe ? soldVariant.recipeInputs : soldProduct.recipeInputs;
        for (const link of recipe) {
          const required = Number(link.quantity) * soldQuantity;
          const inputProduct = link.input;
          const claimed = await tx.product.updateMany({ where: { id: inputProduct.id, businessId: session.businessId, type: "INPUT", active: true, trackStock: true, stock: { gte: required } }, data: { stock: { decrement: required } } });
          if (claimed.count !== 1) throw new AppError(`No hay suficiente insumo: ${inputProduct.name}.`, 409, "INSUFFICIENT_INPUT_STOCK");
          const freshInput = await tx.product.findFirstOrThrow({ where: { id: inputProduct.id, businessId: session.businessId } });
          const after = Number(freshInput.stock);
          const totalCost = fromCents(Math.round(toCents(Number(inputProduct.cost)) * required));
          await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: inputProduct.id, userId: session.userId, saleId: sale.id, type: "SALE_INPUT", quantity: -required, stockBefore: after + required, stockAfter: after, unitCost: inputProduct.cost, note: `${soldProduct.name} · venta ${sale.number}` } });
          await tx.saleInputConsumption.create({ data: { businessId: session.businessId, saleItemId: saleItem.id, inputId: inputProduct.id, inputName: inputProduct.name, sku: inputProduct.sku, quantity: required, unitCost: inputProduct.cost, totalCost } });
        }
        }
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "SALE", entityId: sale.id, summary: `Registró la venta ${sale.number} por ${totals.total}`, data: { number: sale.number, itemCount: input.items.length, total: totals.total } });
      return sale.id;
    }, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
    return NextResponse.json(serializeSale(await getSale(saleId, session.businessId)), { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002" && replay) {
      const existing = await db.sale.findFirst({ where: replay, include: saleInclude });
      if (existing) return NextResponse.json(serializeSale(existing), { status: 200, headers: { "x-idempotent-replay": "true" } });
    }
    return apiError(error);
  }
}
