import path from "node:path";
import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import { PrismaClient } from "../src/generated/prisma-client";

type Row = Record<string, unknown>;
type TableConfig = { table: string; delegate: string; dates?: string[]; booleans?: string[] };

const sourcePath = path.resolve(process.env.SQLITE_SOURCE_PATH || "prisma/dev.db");
if (!process.env.DATABASE_URL?.startsWith("mysql://")) throw new Error("DATABASE_URL debe ser una URL MySQL antes de importar.");

const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
const target = new PrismaClient();

const configs: TableConfig[] = [
  { table: "Business", delegate: "business", dates: ["suspendedAt", "createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Plan", delegate: "plan", dates: ["createdAt", "updatedAt"], booleans: ["active"] },
  { table: "PlatformAdmin", delegate: "platformAdmin", dates: ["lastLoginAt", "createdAt", "updatedAt"], booleans: ["active"] },
  { table: "User", delegate: "user", dates: ["createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Subscription", delegate: "subscription", dates: ["startsAt", "endsAt", "createdAt", "updatedAt"], booleans: ["autoRenew"] },
  { table: "Product", delegate: "product", dates: ["createdAt", "updatedAt"], booleans: ["trackStock", "active"] },
  { table: "Customer", delegate: "customer", dates: ["createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Supplier", delegate: "supplier", dates: ["createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Promotion", delegate: "promotion", dates: ["startsAt", "endsAt", "createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Combo", delegate: "combo", dates: ["startsAt", "endsAt", "createdAt", "updatedAt"], booleans: ["active"] },
  { table: "Sale", delegate: "sale", dates: ["soldAt", "voidedAt", "createdAt", "updatedAt"] },
  { table: "SupportSession", delegate: "supportSession", dates: ["startedAt", "expiresAt", "endedAt", "lastViewedAt"] },
  { table: "SupplierProduct", delegate: "supplierProduct", dates: ["createdAt", "updatedAt"] },
  { table: "ProductInput", delegate: "productInput", dates: ["createdAt", "updatedAt"] },
  { table: "PromotionProduct", delegate: "promotionProduct", dates: ["createdAt"] },
  { table: "ComboItem", delegate: "comboItem", dates: ["createdAt"] },
  { table: "SaleItem", delegate: "saleItem" },
  { table: "SaleInputConsumption", delegate: "saleInputConsumption" },
  { table: "SaleComboComponent", delegate: "saleComboComponent" },
  { table: "InventoryMovement", delegate: "inventoryMovement", dates: ["createdAt"] },
  { table: "Expense", delegate: "expense", dates: ["spentAt", "createdAt", "updatedAt"], booleans: ["recurring", "active"] },
  { table: "AuditLog", delegate: "auditLog", dates: ["createdAt"] },
  { table: "PlatformAdminAuditLog", delegate: "platformAdminAuditLog", dates: ["createdAt"] },
  { table: "SystemEvent", delegate: "systemEvent", dates: ["resolvedAt", "createdAt"] },
];

function normalize(row: Row, config: TableConfig) {
  const result = { ...row };
  for (const field of config.dates ?? []) {
    const value = result[field];
    if (value == null) continue;
    if (typeof value === "number" || typeof value === "bigint") {
      result[field] = new Date(Number(value));
      continue;
    }
    if (typeof value === "string") {
      const numericValue = Number(value);
      result[field] = Number.isFinite(numericValue) && value.trim() !== ""
        ? new Date(numericValue)
        : new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
    }
    if (!(result[field] instanceof Date) || Number.isNaN(result[field].getTime())) {
      throw new Error(`${config.table}.${field} contiene una fecha inválida: ${String(value)}`);
    }
  }
  for (const field of config.booleans ?? []) if (result[field] != null) result[field] = Boolean(result[field]);
  return result;
}

function read(config: TableConfig) { return (source.prepare(`SELECT * FROM \"${config.table}\"`).all() as Row[]).map((row) => normalize(row, config)); }

async function main() {
  const sourceCounts = Object.fromEntries(configs.map((config) => [config.table, read(config).length]));
  const legacyProducts = read(configs.find((config) => config.table === "Product")!);
  const legacyVariants = new Map(legacyProducts.filter((row) => row.parentId != null).map((row) => [String(row.id), row]));
  const mappedProductId = (value: unknown) => legacyVariants.get(String(value))?.parentId ?? value;
  if (process.argv.includes("--dry-run")) { console.table(sourceCounts); return; }
  const existing = await target.business.count();
  if (existing > 0 && process.env.MIGRATION_ALLOW_NON_EMPTY !== "true") throw new Error("MySQL ya contiene negocios. Para una reejecución idempotente usa MIGRATION_ALLOW_NON_EMPTY=true.");

  for (const config of configs) {
    const rows = read(config);
    if (!rows.length) continue;
    const delegate = (target as never as Record<string, { createMany(args: unknown): Promise<unknown> }>)[config.delegate];
    if (config.table === "Product") {
      const roots = rows.filter((row) => row.parentId == null).map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "parentId" && key !== "useParentPrice")));
      const variants = rows.filter((row) => row.parentId != null).map((row) => ({
        id: row.id, businessId: row.businessId, productId: row.parentId, sku: row.sku, name: row.name,
        attributesJson: JSON.stringify([{ name: "Presentación", value: String(row.name) }]),
        attributeSignature: createHash("sha256").update(`legacy:${String(row.id)}`).digest("hex"),
        description: row.description, imagePath: row.imagePath, cost: row.cost,
        price: row.useParentPrice ? null : row.price, stock: row.stock, minStock: row.minStock,
        trackStock: row.trackStock, imageRevision: row.imageRevision ?? 0, active: row.active,
        createdAt: row.createdAt, updatedAt: row.updatedAt,
      }));
      if (roots.length) await delegate.createMany({ data: roots, skipDuplicates: true });
      if (variants.length) await target.productVariant.createMany({ data: variants as never, skipDuplicates: true });
    } else if (config.table === "ProductInput") {
      const productRecipes = rows.filter((row) => !legacyVariants.has(String(row.productId))).map((row) => ({ ...row, inputId: mappedProductId(row.inputId) }));
      const variantRecipes = rows.filter((row) => legacyVariants.has(String(row.productId))).map((row) => ({ ...row, id: `v${String(row.id)}`, variantId: row.productId, inputId: mappedProductId(row.inputId), productId: undefined }));
      if (productRecipes.length) await delegate.createMany({ data: productRecipes, skipDuplicates: true });
      if (variantRecipes.length) await target.productVariantInput.createMany({ data: variantRecipes as never, skipDuplicates: true });
    } else if (config.table === "PromotionProduct") {
      const productLinks = rows.filter((row) => !legacyVariants.has(String(row.productId)));
      const variantLinks = rows.filter((row) => legacyVariants.has(String(row.productId))).map(({ productId, ...row }) => ({ ...row, variantId: productId }));
      if (productLinks.length) await delegate.createMany({ data: productLinks, skipDuplicates: true });
      if (variantLinks.length) await target.promotionVariant.createMany({ data: variantLinks as never, skipDuplicates: true });
    } else {
      const transformed = rows.map((row) => {
        if (["SupplierProduct", "ComboItem", "SaleItem", "SaleComboComponent", "InventoryMovement"].includes(config.table) && legacyVariants.has(String(row.productId))) return { ...row, productId: mappedProductId(row.productId), ...(["ComboItem", "SaleItem", "SaleComboComponent", "InventoryMovement"].includes(config.table) ? { variantId: row.productId } : {}) };
        if (config.table === "SaleInputConsumption" && legacyVariants.has(String(row.inputId))) return { ...row, inputId: mappedProductId(row.inputId) };
        return row;
      });
      await delegate.createMany({ data: transformed, skipDuplicates: true });
    }
    console.log(`${config.table}: ${rows.length} registros procesados`);
  }

  const mismatches: string[] = [];
  for (const config of configs) {
    const count = await (target as never as Record<string, { count(): Promise<number> }>)[config.delegate].count();
    const expected = config.table === "Product" ? legacyProducts.filter((row) => row.parentId == null).length : sourceCounts[config.table];
    if (count < expected) mismatches.push(`${config.table}: origen esperado ${expected}, destino ${count}`);
  }
  if (mismatches.length) throw new Error(`La verificación encontró diferencias:\n${mismatches.join("\n")}`);
  console.log("Migración SQLite → MySQL completada y verificada.");
}

main().finally(async () => { source.close(); await target.$disconnect(); }).catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
