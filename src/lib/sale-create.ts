import {db} from './db';
import type {Prisma} from '@/generated/prisma-client';
import type {Session} from './session-token';
import {saleSchema} from './validators';
import {calculateSale,fromCents,toCents} from './money';
import {AppError} from './errors';
import {getPromotionalPrice,isScheduledActive} from './promotions';
import {allowedSaleTypes} from './business-preferences';
import {parseVariantAttributes,variantLabel} from './product-variants';
import {withTransactionRetry} from './concurrency';
import {writeAudit} from './audit';
function saleNumber(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: "year" | "month" | "day") => parts.find((part) => part.type === type)?.value ?? "00";
  const date = `${get("year")}${get("month")}${get("day")}`;
  return `V-${date}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

export async function createSale(session:Session, raw:unknown, requestKey:string|null, transaction?:Prisma.TransactionClient, agreedPrices=false) {
const input=saleSchema.parse(raw);
const client=transaction??db;
    const uniqueIds = [...new Set(input.items.flatMap((item) => item.productId ? [item.productId] : []))];
    const variantIds = [...new Set(input.items.flatMap((item) => item.variantId ? [item.variantId] : []))];
    const comboIds = [...new Set(input.items.flatMap((item) => item.comboId ? [item.comboId] : []))];
    const [products, combos, business] = await Promise.all([
      client.product.findMany({
        where: { id: { in: uniqueIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] }, OR: [{ type: "SERVICE" }, { showInSales: true }] },
        include: {
          promotionLinks: { include: { promotion: true } },
          recipeInputs: { include: { input: true } },
          productVariants: { where: { active: true }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: true } } } },
        },
      }),
      client.combo.findMany({
        where: { id: { in: comboIds }, businessId: session.businessId, active: true, deletedAt: null },
        include: { items: { include: { product: { include: { recipeInputs: { include: { input: true } } } }, variant: { include: { recipeInputs: { include: { input: true } } } } } } },
      }),
      client.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { timezone: true, businessMode: true } }),
    ]);
    if (products.length !== uniqueIds.length) throw new AppError("Uno de los productos no existe o está archivado.", 422);
    const allowed = allowedSaleTypes(business.businessMode);
    if (products.some((p) => !allowed.includes(p.type)) || combos.some((c) => c.items.some((i) => !allowed.includes(i.product.type))) || input.items.some((i) => i.freeSale?.type && !allowed.includes(i.freeSale.type))) throw new AppError("La venta contiene una categoría desactivada en la modalidad del negocio.", 422);
    const loadedVariants = products.flatMap((product) => product.productVariants);
    if (loadedVariants.filter((variant) => variantIds.includes(variant.id)).length !== variantIds.length) throw new AppError("Una de las variantes no existe o está archivada.", 422);
    if (combos.length !== comboIds.length || combos.some((combo) => !isScheduledActive(combo) || combo.items.some((item) => !item.product.active || (item.variant && !item.variant.active) || !["PRODUCT", "SERVICE"].includes(item.product.type)))) throw new AppError("Uno de los combos no existe, no está vigente o contiene referencias archivadas.", 422);
    if (combos.some(c => c.sessionPack) && !input.customerId) throw new AppError("Selecciona un cliente para vender un bono de sesiones.", 422);
    for (const item of input.items) { const c = item.comboId ? combos.find(c => c.id === item.comboId) : null; if (c?.sessionPack && (!Number.isInteger(item.quantity) || c.items.some(i => i.product.type === "SERVICE" && Number(i.quantity) * item.quantity > 1000000) || c.items.some(i => i.product.type === "SERVICE" && (!Number.isInteger(Number(i.quantity)) || !!i.variantId)))) throw new AppError("Las sesiones deben tener cantidades enteras y servicios sin variantes.", 422); }
    if (input.customerId) {
      const customer = await client.customer.findFirst({ where: { id: input.customerId, businessId: session.businessId, active: true }, select: { id: true } });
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
      return { ...item, comboId: null, unitPrice: agreedPrices ? item.unitPrice ?? originalPrice : pricing.promotion ? pricing.price : item.unitPrice ?? originalPrice };
    });
    const totals = calculateSale(pricedItems, input.discount);
    if (input.initialPayment) {
      if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede registrar anticipos.", 403);
      if (input.paymentMethod !== "CREDIT" || !input.customerId || toCents(input.initialPayment.amount) >= toCents(totals.total)) throw new AppError("El anticipo requiere una venta a crédito con cliente y debe ser menor al total.", 422);
    }
    const cashReceived = input.paymentMethod === "CASH" ? input.cashReceived : null;
    if (input.paymentMethod === "CASH" && cashReceived == null) {
      throw new AppError("Indica el dinero recibido para completar el pago en efectivo.", 422, "CASH_RECEIVED_REQUIRED");
    }
    if (cashReceived != null && toCents(cashReceived) < toCents(totals.total)) {
      throw new AppError(`Faltan ${fromCents(toCents(totals.total) - toCents(cashReceived))} para completar el pago.`, 422, "INSUFFICIENT_CASH");
    }
    const changeDue = cashReceived == null ? null : fromCents(toCents(cashReceived) - toCents(totals.total));

    const execute = async (tx: Prisma.TransactionClient) => {
      if (combos.some(c => c.sessionPack)) await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
      const sale = await tx.sale.create({ data: { businessId: session.businessId, userId: session.userId, customerId: input.customerId || null, number: saleNumber(business.timezone), paymentMethod: input.paymentMethod, subtotal: totals.subtotal, discount: totals.globalDiscount + totals.itemDiscount, total: totals.total, cashReceived, changeDue, requestKey, notes: input.notes } });
      if (input.paymentMethod !== "CREDIT") await tx.salePayment.create({ data: { businessId: session.businessId, saleId: sale.id, userId: session.userId, amount: totals.total, paymentMethod: input.paymentMethod, reference: input.paymentReference ?? null, paidAt: sale.soldAt } });
      if (input.initialPayment) await tx.salePayment.create({ data: { businessId: session.businessId, saleId: sale.id, userId: session.userId, ...input.initialPayment, reference: input.paymentReference ?? null, paidAt: sale.soldAt } });
      for (const item of pricedItems) {
        const lineTotal = fromCents(Math.round(toCents(item.unitPrice) * item.quantity) - toCents(item.discount));
        if (item.freeSale) {
          await tx.saleItem.create({ data: { businessId: session.businessId, saleId: sale.id, itemType: item.freeSale.type ?? (allowed.length === 1 ? allowed[0] : "UNKNOWN"), productName: item.freeSale.concept, sku: "VENTA-LIBRE", quantity: item.quantity, unitPrice: item.unitPrice, unitCost: 0, discount: item.discount, lineTotal } });
          continue;
        }
        const combo = item.comboId ? comboMap.get(item.comboId)! : null;
        const product = item.productId ? productMap.get(item.productId)! : null;
        const variant = item.variantId ? variantMap.get(item.variantId)! : null;
        const comboUnitCost = combo ? combo.items.reduce((sum, component) => sum + Number(component.variant?.cost ?? component.product.cost) * Number(component.quantity), 0) : 0;
        const variantName = variant ? variantLabel(parseVariantAttributes(variant.attributesJson), variant.name) : null;
        const saleItem = await tx.saleItem.create({ data: { businessId: session.businessId, saleId: sale.id, productId: product?.id ?? null, variantId: variant?.id ?? null, comboId: combo?.id ?? null, itemType: product?.type ?? (combo?.items.every((component) => component.product.type === "PRODUCT") ? "PRODUCT" : combo?.items.every((component) => component.product.type === "SERVICE") ? "SERVICE" : "UNKNOWN"), productName: combo?.name ?? (variantName ? `${product!.name} · ${variantName}` : product!.name), sku: combo ? `COMBO-${combo.id.slice(-6).toUpperCase()}` : variant?.sku ?? product!.sku, quantity: item.quantity, unitPrice: item.unitPrice, unitCost: combo ? comboUnitCost : variant?.cost ?? product!.cost, discount: item.discount, lineTotal } });
        if (combo?.sessionPack) {
          const bond = await tx.customerBond.create({ data: { businessId: session.businessId, customerId: input.customerId!, saleItemId: saleItem.id, name: combo.name } });
          await tx.customerBondLine.createMany({ data: combo.items.filter(c => c.product.type === "SERVICE").map(c => ({ businessId: session.businessId, bondId: bond.id, productId: c.productId, name: c.product.name, sessions: Number(c.quantity) * item.quantity })) });
        }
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
    };
    const saleId = transaction ? await execute(transaction) : await withTransactionRetry(() => db.$transaction(execute, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
    return saleId;

}
