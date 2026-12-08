import { withAuthorization } from "@/lib/authorization";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { customerSchema, expenseSchema, productSchema, productVariantSchema, promotionSchema, supplierSchema } from "@/lib/validators";
import { variantAttributeSignature } from "@/lib/product-variants";
import { assertImportType, csvBoolean, csvNumber, parseCsvRows, type ImportType } from "@/lib/csv-import";

type Row = Record<string, string>;
type Prepared = Record<string, unknown>;
type ImportError = { record: number; item: string; field: string; message: string };
type CsvVariant = { name: string; sku: string; barcode: string; attributes: Array<{ name: string; value: string }>; cost: string; price: string; taxRate: string; weight: string; stock: string; minStock: string; trackStock: string; active: string; sourceRecord?: number };

class ImportValidationError extends Error {
  constructor(message: string, readonly field = "registro", readonly item = "") { super(message); }
}

function optional(value?: string) { return value?.trim() || null; }
const fieldNames: Record<string, string> = { name: "nombre", phone: "telefono", email: "correo", document: "documento", category: "categoria", description: "descripcion", amount: "valor", spentAt: "fecha", paymentMethod: "metodo_pago", fixedPrice: "precio_fijo", discountPercent: "porcentaje", startsAt: "fecha_inicio", endsAt: "fecha_fin", attributes: "atributos", barcode: "codigo_barras", cost: "costo", price: "precio", taxRate: "impuesto", weight: "peso", stock: "stock_actual", minStock: "stock_minimo", trackStock: "controlar_stock", active: "activo" };
function schemaError(result: { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } }, prefix = "") {
  const issue = result.error.issues[0];
  const rawPath = issue.path.map(String);
  const path = rawPath.map((part) => fieldNames[part] ?? part).join(".");
  const lastField = rawPath.at(-1) ?? "registro";
  const message = issue.message === "Invalid input"
    ? lastField === "email" ? "Debe ser un correo electrónico válido." : `El campo ${fieldNames[lastField] ?? lastField} tiene un formato inválido.`
    : issue.message;
  return new ImportValidationError(message, [prefix, path].filter(Boolean).join("."));
}

function prepareBasic(type: ImportType, row: Row) {
  if (["PRODUCT", "SERVICE", "INPUT"].includes(type)) return productSchema.safeParse({ name: row.nombre, type, category: optional(row.categoria), brand: optional(row.marca), barcode: optional(row.codigo_barras), description: optional(row.descripcion), features: optional(row.caracteristicas), unit: row.unidad_medida || "unidad", cost: csvNumber(row.costo, "costo"), price: csvNumber(row.precio, "precio"), taxRate: csvNumber(row.impuesto, "impuesto"), weight: row.peso ? csvNumber(row.peso, "peso") : null, stock: csvNumber(row.stock_actual, "stock_actual"), minStock: csvNumber(row.stock_minimo, "stock_minimo"), trackStock: type === "SERVICE" ? false : csvBoolean(row.controlar_stock, true), showInCatalog: csvBoolean(row.mostrar_catalogo, type === "PRODUCT"), showInSales: csvBoolean(row.mostrar_ventas, type !== "INPUT"), inputs: [] });
  if (type === "CUSTOMER") return customerSchema.safeParse({ name: row.nombre, phone: optional(row.telefono), email: optional(row.correo), document: optional(row.documento), notes: optional(row.notas) });
  if (type === "SUPPLIER") return supplierSchema.safeParse({ name: row.nombre, phone: optional(row.telefono), email: optional(row.correo), notes: optional(row.notas), productIds: [] });
  if (type === "EXPENSE") return expenseSchema.safeParse({ category: row.categoria, description: row.descripcion, amount: csvNumber(row.valor, "valor"), spentAt: row.fecha, supplierId: null, paymentMethod: row.metodo_pago || "OTHER", recurring: csvBoolean(row.recurrente), recurrence: null, notes: optional(row.notas) });
  return promotionSchema.safeParse({ name: row.nombre, type: row.tipo, fixedPrice: row.precio_fijo ? csvNumber(row.precio_fijo, "precio_fijo") : null, discountPercent: row.porcentaje ? csvNumber(row.porcentaje, "porcentaje") : null, startsAt: optional(row.fecha_inicio), endsAt: optional(row.fecha_fin), active: csvBoolean(row.activo, true), applyToChildren: csvBoolean(row.aplicar_variantes), productIds: ["pending"], variantIds: [] });
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const form = await request.formData();
    const type = assertImportType(String(form.get("type") ?? ""));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Selecciona un archivo CSV.", 422, "CSV_REQUIRED");
    if (!file.name.toLowerCase().endsWith(".csv")) throw new AppError("El archivo debe tener extensión .csv.", 422, "INVALID_CSV_FILE");
    if (file.size > 2 * 1024 * 1024) throw new AppError("El CSV no puede superar 2 MB.", 413, "IMPORT_TOO_LARGE");
    const csv = await file.text();
    const sourceHash = createHash("sha256").update(csv).digest("hex");
    if (await db.dataImport.count({ where: { businessId: session.businessId, type, sourceHash, status: "COMPLETED" } })) throw new AppError("Este archivo ya fue importado anteriormente.", 409, "IMPORT_ALREADY_COMPLETED");
    const rows = parseCsvRows(type, csv);
    const errors: ImportError[] = []; const records: Prepared[] = []; const seen = new Set<string>();
    const needsSuppliers = type === "EXPENSE" || type === "PRODUCT" || type === "INPUT";
    const [suppliers, references, storedProducts, storedVariants, storedCustomers, storedSuppliers] = await Promise.all([
      needsSuppliers ? db.supplier.findMany({ where: { businessId: session.businessId, active: true }, select: { id: true, name: true } }) : [],
      type === "PROMOTION" ? db.product.findMany({ where: { businessId: session.businessId, active: true }, select: { id: true, sku: true, productVariants: { where: { active: true }, select: { id: true, sku: true } } } }) : [],
      ["PRODUCT", "SERVICE", "INPUT"].includes(type) ? db.product.findMany({ where: { businessId: session.businessId }, select: { name: true, sku: true, barcode: true } }) : [],
      ["PRODUCT", "SERVICE", "INPUT"].includes(type) ? db.productVariant.findMany({ where: { businessId: session.businessId }, select: { sku: true, barcode: true } }) : [],
      type === "CUSTOMER" ? db.customer.findMany({ where: { businessId: session.businessId }, select: { document: true, email: true, phone: true } }) : [],
      type === "SUPPLIER" ? db.supplier.findMany({ where: { businessId: session.businessId }, select: { name: true } }) : [],
    ]);
    const existingNames = new Set((storedProducts.length ? storedProducts : storedSuppliers).map((item) => item.name.toLocaleLowerCase("es")));
    const existingSkus = new Set([...storedProducts.map((item) => item.sku), ...storedVariants.map((item) => item.sku)]);
    const existingBarcodes = new Set([...storedProducts.flatMap((item) => item.barcode ? [item.barcode] : []), ...storedVariants.flatMap((item) => item.barcode ? [item.barcode] : [])]);
    const customerIdentities = new Set(storedCustomers.flatMap((customer) => [customer.document, customer.email?.toLowerCase(), customer.phone].filter(Boolean) as string[]));

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const sourceRecord = Number(row.__source_record) || index + 2;
      try {
        const result = prepareBasic(type, row);
        if (!result.success) throw schemaError(result);
        const prepared = result.data as Prepared;
        const nameKey = String(prepared.name ?? "").toLocaleLowerCase("es");
        if (nameKey && (seen.has(`${type}:name:${nameKey}`) || existingNames.has(nameKey))) throw new ImportValidationError("Nombre duplicado dentro del negocio o del archivo.", "nombre", String(prepared.name));
        if (nameKey && ["PRODUCT", "SERVICE", "INPUT", "SUPPLIER"].includes(type)) seen.add(`${type}:name:${nameKey}`);

        if (["PRODUCT", "SERVICE", "INPUT"].includes(type)) {
          const requestedSku = optional(row.sku);
          if (requestedSku && !/^PROD-\d{6}$/.test(requestedSku)) throw new ImportValidationError("El SKU debe usar el formato PROD-000001.", "sku", requestedSku);
          if (requestedSku && (existingSkus.has(requestedSku) || seen.has(`sku:${requestedSku}`))) throw new ImportValidationError("SKU duplicado.", "sku", requestedSku);
          if (requestedSku) seen.add(`sku:${requestedSku}`);
          prepared.sku = requestedSku;
          const barcode = prepared.barcode as string | null;
          if (barcode && (seen.has(`barcode:${barcode}`) || existingBarcodes.has(barcode))) throw new ImportValidationError("Código de barras duplicado.", "codigo_barras", barcode);
          if (barcode) seen.add(`barcode:${barcode}`);
          const supplierName = optional(row.proveedor);
          if (supplierName) {
            const supplier = suppliers.find((item) => item.name.localeCompare(supplierName, "es", { sensitivity: "base" }) === 0);
            if (!supplier) throw new ImportValidationError(`Proveedor “${supplierName}” no encontrado.`, "proveedor", supplierName);
            prepared.supplierId = supplier.id; prepared.supplierSku = optional(row.sku_proveedor);
          }
          const csvVariants = type === "PRODUCT" ? JSON.parse(row.__variants || "[]") as CsvVariant[] : [];
          const signatures = new Set<string>();
          prepared.variants = csvVariants.map((variant, variantIndex) => {
            const variantResult = productVariantSchema.safeParse({ name: optional(variant.name), barcode: optional(variant.barcode), attributes: variant.attributes, description: null, cost: variant.cost ? csvNumber(variant.cost, "costo") : null, price: variant.price ? csvNumber(variant.price, "precio") : null, taxRate: variant.taxRate ? csvNumber(variant.taxRate, "impuesto") : null, weight: variant.weight ? csvNumber(variant.weight, "peso") : null, stock: csvNumber(variant.stock, "stock_actual"), minStock: csvNumber(variant.minStock, "stock_minimo"), trackStock: csvBoolean(variant.trackStock, true), active: csvBoolean(variant.active, true), inputs: [] });
            if (!variantResult.success) throw schemaError(variantResult, `variantes.${variantIndex + 1}`);
            const signature = variantAttributeSignature(variantResult.data.attributes, variantResult.data.name);
            if (signatures.has(signature)) throw new ImportValidationError("Combinación de atributos repetida.", `variantes.${variantIndex + 1}.atributos`, variant.name);
            signatures.add(signature);
            const requestedVariantSku = optional(variant.sku);
            if (requestedVariantSku && !requestedSku) throw new ImportValidationError("Para indicar SKU de variante también debes indicar el SKU principal.", `variantes.${variantIndex + 1}.sku`, requestedVariantSku);
            if (requestedVariantSku && !new RegExp(`^${requestedSku}-V\\d{3}$`).test(requestedVariantSku)) throw new ImportValidationError(`El SKU debe usar el formato ${requestedSku}-V001.`, `variantes.${variantIndex + 1}.sku`, requestedVariantSku);
            if (requestedVariantSku && (existingSkus.has(requestedVariantSku) || seen.has(`sku:${requestedVariantSku}`))) throw new ImportValidationError("SKU de variante duplicado.", `variantes.${variantIndex + 1}.sku`, requestedVariantSku);
            if (requestedVariantSku) seen.add(`sku:${requestedVariantSku}`);
            if (variantResult.data.barcode && (existingBarcodes.has(variantResult.data.barcode) || seen.has(`barcode:${variantResult.data.barcode}`))) throw new ImportValidationError("Código de barras de variante duplicado.", `variantes.${variantIndex + 1}.codigo_barras`, variantResult.data.barcode);
            if (variantResult.data.barcode) seen.add(`barcode:${variantResult.data.barcode}`);
            return { ...variantResult.data, sku: requestedVariantSku };
          });
        }

        if (type === "CUSTOMER") {
          const identities = [prepared.document, prepared.email ? String(prepared.email).toLowerCase() : null, prepared.phone].filter(Boolean).map(String);
          if (identities.some((identity) => customerIdentities.has(identity) || seen.has(`customer:${identity}`))) throw new ImportValidationError("Documento, correo o teléfono ya registrado.", "identificador", String(prepared.document ?? prepared.email ?? prepared.phone));
          identities.forEach((identity) => seen.add(`customer:${identity}`));
        }
        if (type === "EXPENSE" && row.proveedor) {
          const supplier = suppliers.find((item) => item.name.localeCompare(row.proveedor, "es", { sensitivity: "base" }) === 0);
          if (!supplier) throw new ImportValidationError(`Proveedor “${row.proveedor}” no encontrado.`, "proveedor", row.proveedor);
          prepared.supplierId = supplier.id;
        }
        if (type === "PROMOTION") {
          const skus = row.productos_sku.split(",").map((value: string) => value.trim()).filter(Boolean);
          if (!skus.length) throw new ImportValidationError("productos_sku es obligatorio.", "productos_sku");
          const productIds: string[] = []; const variantIds: string[] = [];
          for (const sku of skus) { const product = references.find((item) => item.sku === sku); const variant = references.flatMap((item) => item.productVariants).find((item) => item.sku === sku); if (product) productIds.push(product.id); else if (variant) variantIds.push(variant.id); else throw new ImportValidationError(`SKU ${sku} no encontrado en este negocio.`, "productos_sku", sku); }
          prepared.productIds = [...new Set(productIds)]; prepared.variantIds = [...new Set(variantIds)];
        }
        records.push({ sourceRecord, data: prepared });
      } catch (error) {
        const validation = error instanceof ImportValidationError ? error : new ImportValidationError(error instanceof Error ? error.message : "Registro inválido.");
        errors.push({ record: sourceRecord, item: validation.item || row.nombre || row.descripcion || `Fila ${sourceRecord}`, field: validation.field, message: validation.message });
      }
    }
    const created = await db.$transaction(tx=>tx.dataImport.create({ data: { businessId: session.businessId, userId: session.userId, type, sourceHash, recordsJson: JSON.stringify(records), errorsJson: JSON.stringify(errors), totalRecords: rows.length, validRecords: records.length, errorRecords: errors.length, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } }));
    return NextResponse.json({ id: created.id, type, totalRecords: rows.length, validRecords: records.length, errorRecords: errors.length, records, errors, expiresAt: created.expiresAt }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const POST = withAuthorization("/api/imports/preview", "POST", handlePOST);
