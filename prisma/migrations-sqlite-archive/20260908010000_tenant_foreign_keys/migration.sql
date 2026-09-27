-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "dataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_userId_businessId_fkey" FOREIGN KEY ("userId", "businessId") REFERENCES "User" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_AuditLog" ("action", "businessId", "createdAt", "dataJson", "entity", "entityId", "id", "summary", "userId") SELECT "action", "businessId", "createdAt", "dataJson", "entity", "entityId", "id", "summary", "userId" FROM "AuditLog";
DROP TABLE "AuditLog";
ALTER TABLE "new_AuditLog" RENAME TO "AuditLog";
CREATE INDEX "AuditLog_businessId_createdAt_idx" ON "AuditLog"("businessId", "createdAt");
CREATE INDEX "AuditLog_businessId_entity_entityId_idx" ON "AuditLog"("businessId", "entity", "entityId");
CREATE TABLE "new_Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "supplierId" TEXT,
    "userId" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "spentAt" DATETIME NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "recurring" BOOLEAN NOT NULL DEFAULT false,
    "recurrence" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Expense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Expense_supplierId_businessId_fkey" FOREIGN KEY ("supplierId", "businessId") REFERENCES "Supplier" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Expense_userId_businessId_fkey" FOREIGN KEY ("userId", "businessId") REFERENCES "User" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Expense" ("active", "amount", "businessId", "category", "createdAt", "description", "id", "notes", "paymentMethod", "recurrence", "recurring", "spentAt", "supplierId", "updatedAt", "userId") SELECT "active", "amount", "businessId", "category", "createdAt", "description", "id", "notes", "paymentMethod", "recurrence", "recurring", "spentAt", "supplierId", "updatedAt", "userId" FROM "Expense";
DROP TABLE "Expense";
ALTER TABLE "new_Expense" RENAME TO "Expense";
CREATE INDEX "Expense_businessId_active_spentAt_idx" ON "Expense"("businessId", "active", "spentAt");
CREATE INDEX "Expense_businessId_category_spentAt_idx" ON "Expense"("businessId", "category", "spentAt");
CREATE INDEX "Expense_businessId_supplierId_idx" ON "Expense"("businessId", "supplierId");
CREATE TABLE "new_InventoryMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT,
    "supplierId" TEXT,
    "saleId" TEXT,
    "type" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "stockBefore" DECIMAL NOT NULL,
    "stockAfter" DECIMAL NOT NULL,
    "unitCost" DECIMAL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InventoryMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_userId_businessId_fkey" FOREIGN KEY ("userId", "businessId") REFERENCES "User" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_supplierId_businessId_fkey" FOREIGN KEY ("supplierId", "businessId") REFERENCES "Supplier" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_saleId_businessId_fkey" FOREIGN KEY ("saleId", "businessId") REFERENCES "Sale" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InventoryMovement" ("businessId", "createdAt", "id", "note", "productId", "quantity", "saleId", "stockAfter", "stockBefore", "supplierId", "type", "unitCost", "userId") SELECT "businessId", "createdAt", "id", "note", "productId", "quantity", "saleId", "stockAfter", "stockBefore", "supplierId", "type", "unitCost", "userId" FROM "InventoryMovement";
DROP TABLE "InventoryMovement";
ALTER TABLE "new_InventoryMovement" RENAME TO "InventoryMovement";
CREATE INDEX "InventoryMovement_businessId_productId_createdAt_idx" ON "InventoryMovement"("businessId", "productId", "createdAt");
CREATE INDEX "InventoryMovement_businessId_createdAt_idx" ON "InventoryMovement"("businessId", "createdAt");
CREATE TABLE "new_Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "parentId" TEXT,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PRODUCT',
    "category" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'unidad',
    "cost" DECIMAL NOT NULL DEFAULT 0,
    "price" DECIMAL NOT NULL DEFAULT 0,
    "stock" DECIMAL NOT NULL DEFAULT 0,
    "minStock" DECIMAL NOT NULL DEFAULT 0,
    "trackStock" BOOLEAN NOT NULL DEFAULT true,
    "useParentPrice" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Product_parentId_businessId_fkey" FOREIGN KEY ("parentId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Product" ("active", "businessId", "category", "cost", "createdAt", "id", "minStock", "name", "parentId", "price", "sku", "stock", "trackStock", "type", "unit", "updatedAt", "useParentPrice") SELECT "active", "businessId", "category", "cost", "createdAt", "id", "minStock", "name", "parentId", "price", "sku", "stock", "trackStock", "type", "unit", "updatedAt", "useParentPrice" FROM "Product";
DROP TABLE "Product";
ALTER TABLE "new_Product" RENAME TO "Product";
CREATE INDEX "Product_businessId_type_active_name_idx" ON "Product"("businessId", "type", "active", "name");
CREATE INDEX "Product_businessId_parentId_active_idx" ON "Product"("businessId", "parentId", "active");
CREATE INDEX "Product_businessId_active_name_idx" ON "Product"("businessId", "active", "name");
CREATE INDEX "Product_businessId_stock_minStock_idx" ON "Product"("businessId", "stock", "minStock");
CREATE UNIQUE INDEX "Product_id_businessId_key" ON "Product"("id", "businessId");
CREATE UNIQUE INDEX "Product_businessId_sku_key" ON "Product"("businessId", "sku");
CREATE TABLE "new_ProductInput" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductInput_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductInput_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductInput_inputId_businessId_fkey" FOREIGN KEY ("inputId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ProductInput" ("businessId", "createdAt", "id", "inputId", "productId", "quantity", "updatedAt") SELECT "businessId", "createdAt", "id", "inputId", "productId", "quantity", "updatedAt" FROM "ProductInput";
DROP TABLE "ProductInput";
ALTER TABLE "new_ProductInput" RENAME TO "ProductInput";
CREATE INDEX "ProductInput_businessId_inputId_idx" ON "ProductInput"("businessId", "inputId");
CREATE INDEX "ProductInput_businessId_productId_idx" ON "ProductInput"("businessId", "productId");
CREATE UNIQUE INDEX "ProductInput_businessId_productId_inputId_key" ON "ProductInput"("businessId", "productId", "inputId");
CREATE TABLE "new_Sale" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "customerId" TEXT,
    "userId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "paymentMethod" TEXT NOT NULL,
    "subtotal" DECIMAL NOT NULL,
    "discount" DECIMAL NOT NULL DEFAULT 0,
    "total" DECIMAL NOT NULL,
    "notes" TEXT,
    "soldAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Sale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Sale_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Customer" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Sale_userId_businessId_fkey" FOREIGN KEY ("userId", "businessId") REFERENCES "User" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Sale" ("businessId", "createdAt", "customerId", "discount", "id", "notes", "number", "paymentMethod", "soldAt", "status", "subtotal", "total", "updatedAt", "userId", "voidedAt") SELECT "businessId", "createdAt", "customerId", "discount", "id", "notes", "number", "paymentMethod", "soldAt", "status", "subtotal", "total", "updatedAt", "userId", "voidedAt" FROM "Sale";
DROP TABLE "Sale";
ALTER TABLE "new_Sale" RENAME TO "Sale";
CREATE INDEX "Sale_businessId_status_soldAt_idx" ON "Sale"("businessId", "status", "soldAt");
CREATE INDEX "Sale_businessId_customerId_soldAt_idx" ON "Sale"("businessId", "customerId", "soldAt");
CREATE UNIQUE INDEX "Sale_id_businessId_key" ON "Sale"("id", "businessId");
CREATE UNIQUE INDEX "Sale_businessId_number_key" ON "Sale"("businessId", "number");
CREATE TABLE "new_SaleInputConsumption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "inputId" TEXT,
    "inputName" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unitCost" DECIMAL NOT NULL,
    "totalCost" DECIMAL NOT NULL,
    CONSTRAINT "SaleInputConsumption_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleInputConsumption_saleItemId_businessId_fkey" FOREIGN KEY ("saleItemId", "businessId") REFERENCES "SaleItem" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleInputConsumption_inputId_businessId_fkey" FOREIGN KEY ("inputId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SaleInputConsumption" ("businessId", "id", "inputId", "inputName", "quantity", "saleItemId", "sku", "totalCost", "unitCost") SELECT "businessId", "id", "inputId", "inputName", "quantity", "saleItemId", "sku", "totalCost", "unitCost" FROM "SaleInputConsumption";
DROP TABLE "SaleInputConsumption";
ALTER TABLE "new_SaleInputConsumption" RENAME TO "SaleInputConsumption";
CREATE INDEX "SaleInputConsumption_businessId_saleItemId_idx" ON "SaleInputConsumption"("businessId", "saleItemId");
CREATE INDEX "SaleInputConsumption_businessId_inputId_idx" ON "SaleInputConsumption"("businessId", "inputId");
CREATE TABLE "new_SaleItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unitPrice" DECIMAL NOT NULL,
    "unitCost" DECIMAL NOT NULL,
    "discount" DECIMAL NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL NOT NULL,
    CONSTRAINT "SaleItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_saleId_businessId_fkey" FOREIGN KEY ("saleId", "businessId") REFERENCES "Sale" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SaleItem" ("businessId", "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice") SELECT "businessId", "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice" FROM "SaleItem";
DROP TABLE "SaleItem";
ALTER TABLE "new_SaleItem" RENAME TO "SaleItem";
CREATE INDEX "SaleItem_businessId_saleId_idx" ON "SaleItem"("businessId", "saleId");
CREATE INDEX "SaleItem_businessId_productId_idx" ON "SaleItem"("businessId", "productId");
CREATE UNIQUE INDEX "SaleItem_id_businessId_key" ON "SaleItem"("id", "businessId");
CREATE TABLE "new_SupplierProduct" (
    "businessId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "supplierSku" TEXT,
    "lastCost" DECIMAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("businessId", "supplierId", "productId"),
    CONSTRAINT "SupplierProduct_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SupplierProduct_supplierId_businessId_fkey" FOREIGN KEY ("supplierId", "businessId") REFERENCES "Supplier" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SupplierProduct_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SupplierProduct" ("businessId", "createdAt", "lastCost", "productId", "supplierId", "supplierSku", "updatedAt") SELECT "businessId", "createdAt", "lastCost", "productId", "supplierId", "supplierSku", "updatedAt" FROM "SupplierProduct";
DROP TABLE "SupplierProduct";
ALTER TABLE "new_SupplierProduct" RENAME TO "SupplierProduct";
CREATE INDEX "SupplierProduct_businessId_productId_idx" ON "SupplierProduct"("businessId", "productId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
