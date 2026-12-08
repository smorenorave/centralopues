import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { allocateNextSku, allocateNextVariantSku } from "@/lib/skus";
import { normalizeVariantAttributes, variantAttributeSignature } from "@/lib/product-variants";
import type { ImportType } from "@/lib/csv-import";

type Context = { params: Promise<{ id: string }> };
type StoredRow = { sourceRecord: number; data: Record<string, unknown> };
type StoredVariant = { sku?: string | null; name?: string | null; barcode?: string | null; attributes: Array<{ name: string; value: string }>; description?: string | null; cost?: number | null; price?: number | null; taxRate?: number | null; weight?: number | null; stock: number; minStock: number; trackStock: boolean; active: boolean; inheritInputs?: boolean };
const text = (value: unknown) => typeof value === "string" ? value : null;
const number = (value: unknown) => Number(value ?? 0);
const bool = (value: unknown) => value === true;

async function handlePOST(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const result = await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM DataImport WHERE id = ${id} AND businessId = ${session.businessId} FOR UPDATE`;
      if (!locked.length) throw new AppError("Importación no encontrada.", 404, "NOT_FOUND");
      const batch = await tx.dataImport.findFirstOrThrow({ where: { id, businessId: session.businessId } });
      if (batch.status !== "PREVIEW") throw new AppError("Esta importación ya fue procesada o cancelada.", 409, "IMPORT_ALREADY_PROCESSED");
      if (batch.expiresAt <= new Date()) { await tx.dataImport.update({ where: { id }, data: { status: "EXPIRED" } }); throw new AppError("La vista previa venció. Carga nuevamente el CSV.", 410, "IMPORT_EXPIRED"); }
      const rows = JSON.parse(batch.recordsJson) as StoredRow[]; const type = batch.type as ImportType;
      if (!rows.length) throw new AppError("No hay registros válidos para importar.", 422, "NO_VALID_RECORDS");
      let imported = 0;
      if (type === "CUSTOMER") {
        for (let offset = 0; offset < rows.length; offset += 500) {
          const customers = rows.slice(offset, offset + 500).map(({ data }) => ({
            businessId: session.businessId, name: String(data.name), phone: text(data.phone),
            email: text(data.email), document: text(data.document), notes: text(data.notes),
          }));
          imported += (await tx.customer.createMany({ data: customers })).count;
        }
      } else for (const row of rows) {
        const data = row.data;
        if (["PRODUCT", "SERVICE", "INPUT"].includes(type)) {
          const variants = Array.isArray(data.variants) ? data.variants as StoredVariant[] : [];
          const sku = await allocateNextSku(tx, session.businessId, text(data.sku));
          const hasVariants = type === "PRODUCT" && variants.length > 0;
          const product = await tx.product.create({ data: { businessId: session.businessId, sku, name: String(data.name), type, category: text(data.category), brand: text(data.brand), barcode: text(data.barcode), description: text(data.description), features: text(data.features), unit: String(data.unit ?? "unidad"), cost: number(data.cost), price: number(data.price), taxRate: number(data.taxRate), weight: data.weight == null ? null : number(data.weight), stock: type === "SERVICE" || !bool(data.trackStock) || hasVariants ? 0 : number(data.stock), minStock: type === "SERVICE" || !bool(data.trackStock) || hasVariants ? 0 : number(data.minStock), trackStock: type === "SERVICE" ? false : bool(data.trackStock), showInCatalog: bool(data.showInCatalog), showInSales: bool(data.showInSales) } });
          const supplierId = text(data.supplierId);
          if (supplierId) {
            if (!await tx.supplier.count({ where: { id: supplierId, businessId: session.businessId, active: true } })) throw new AppError(`El proveedor del registro ${row.sourceRecord} ya no está disponible.`, 409, "IMPORT_RELATION_CHANGED");
            await tx.supplierProduct.create({ data: { businessId: session.businessId, supplierId, productId: product.id, supplierSku: text(data.supplierSku), lastCost: product.cost } });
          }
          if (type !== "SERVICE" && product.trackStock && Number(product.stock) > 0) await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: product.id, userId: session.userId, type: "INITIAL", quantity: product.stock, stockBefore: 0, stockAfter: product.stock, unitCost: product.cost, note: `Inventario inicial por importación ${id}` } });
          for (const variant of variants) {
            const attributes = normalizeVariantAttributes(variant.attributes);
            const variantSku = await allocateNextVariantSku(tx, session.businessId, product.id, text(variant.sku));
            const createdVariant = await tx.productVariant.create({ data: { businessId: session.businessId, productId: product.id, sku: variantSku, name: variant.name ?? null, barcode: variant.barcode ?? null, attributesJson: JSON.stringify(attributes), attributeSignature: variantAttributeSignature(attributes, variant.name), description: variant.description ?? null, cost: variant.cost ?? null, price: variant.price ?? null, taxRate: variant.taxRate ?? null, weight: variant.weight ?? null, stock: variant.trackStock ? number(variant.stock) : 0, minStock: variant.trackStock ? number(variant.minStock) : 0, trackStock: variant.trackStock, inheritsRecipe: variant.inheritInputs ?? true, active: variant.active } });
            if (createdVariant.trackStock && Number(createdVariant.stock) > 0) await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: product.id, variantId: createdVariant.id, userId: session.userId, type: "INITIAL", quantity: createdVariant.stock, stockBefore: 0, stockAfter: createdVariant.stock, unitCost: createdVariant.cost ?? product.cost, note: `Inventario inicial por importación ${id}` } });
          }
        } else if (type === "SUPPLIER") {
          await tx.supplier.create({ data: { businessId: session.businessId, name: String(data.name), phone: text(data.phone), email: text(data.email), notes: text(data.notes) } });
        } else if (type === "EXPENSE") {
          const supplierId = text(data.supplierId);
          if (supplierId && !await tx.supplier.count({ where: { id: supplierId, businessId: session.businessId, active: true } })) throw new AppError(`El proveedor del registro ${row.sourceRecord} ya no está disponible.`, 409, "IMPORT_RELATION_CHANGED");
          await tx.expense.create({ data: { businessId: session.businessId, userId: session.userId, supplierId, category: String(data.category), description: String(data.description), amount: number(data.amount), spentAt: new Date(String(data.spentAt)), paymentMethod: String(data.paymentMethod), recurring: bool(data.recurring), recurrence: bool(data.recurring) ? text(data.recurrence) : null, notes: text(data.notes) } });
        } else if (type === "PROMOTION") {
          const productIds = data.productIds as string[]; const variantIds = data.variantIds as string[];
          const [productCount, variantCount, directConflicts] = await Promise.all([
            tx.product.count({ where: { id: { in: productIds }, businessId: session.businessId, active: true } }),
            tx.productVariant.count({ where: { id: { in: variantIds }, businessId: session.businessId, active: true } }),
            tx.promotion.count({ where: { businessId: session.businessId, active: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }], AND: [{ OR: [{ products: { some: { productId: { in: productIds } } } }, { variants: { some: { variantId: { in: variantIds } } } }] }] } }),
          ]);
          if (productCount !== productIds.length || variantCount !== variantIds.length) throw new AppError(`Una referencia del registro ${row.sourceRecord} ya no está disponible.`, 409, "IMPORT_RELATION_CHANGED");
          if (directConflicts) throw new AppError(`Una referencia del registro ${row.sourceRecord} ya tiene una promoción directa.`, 409, "PROMOTION_CONFLICT");
          await tx.promotion.create({ data: { businessId: session.businessId, name: String(data.name), type: String(data.type), fixedPrice: data.fixedPrice == null ? null : number(data.fixedPrice), discountPercent: data.discountPercent == null ? null : number(data.discountPercent), startsAt: data.startsAt ? new Date(String(data.startsAt)) : null, endsAt: data.endsAt ? new Date(String(data.endsAt)) : null, active: bool(data.active), applyToChildren: bool(data.applyToChildren), products: { create: productIds.map((productId) => ({ businessId: session.businessId, productId })) }, variants: { create: variantIds.map((variantId) => ({ businessId: session.businessId, variantId })) } } });
        }
        imported += 1;
      }
      await tx.dataImport.update({ where: { id }, data: { status: "COMPLETED", importedRecords: imported, confirmedAt: new Date() } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "IMPORT", entity: `CSV_${type}`, entityId: id, summary: `Importó ${imported} registros de ${type}`, data: { sourceHash: batch.sourceHash, errors: batch.errorRecords } });
      return { imported, errors: batch.errorRecords };
    }, { timeout: 600_000 });
    return NextResponse.json(result);
  } catch (error) { return apiError(error); }
}

export const POST = withAuthorization("/api/imports/[id]/confirm", "POST", handlePOST);
