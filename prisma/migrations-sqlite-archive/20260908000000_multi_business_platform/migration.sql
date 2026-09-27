-- DropIndex
DROP INDEX "User_businessId_email_key";

-- DropIndex
DROP INDEX "User_email_idx";

-- AlterTable
ALTER TABLE "User" ADD COLUMN "phone" TEXT;

-- CreateTable
CREATE TABLE "ProductInput" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductInput_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductInput_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductInput_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SaleInputConsumption" (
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
    CONSTRAINT "SaleInputConsumption_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "SaleItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleInputConsumption_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "Product" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Expense" (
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
    CONSTRAINT "Expense_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Expense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Business" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "taxId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "timezone" TEXT NOT NULL DEFAULT 'America/Bogota',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Business" ("createdAt", "currency", "id", "name", "timezone", "updatedAt") SELECT "createdAt", "currency", "id", "name", "timezone", "updatedAt" FROM "Business";
DROP TABLE "Business";
ALTER TABLE "new_Business" RENAME TO "Business";
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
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
    CONSTRAINT "Product_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Product" ("active", "businessId", "category", "cost", "createdAt", "id", "minStock", "name", "price", "sku", "stock", "type", "unit", "updatedAt") SELECT "active", "businessId", "category", "cost", "createdAt", "id", "minStock", "name", "price", "sku", "stock", "type", "unit", "updatedAt" FROM "Product";
DROP TABLE "Product";
ALTER TABLE "new_Product" RENAME TO "Product";
CREATE INDEX "Product_businessId_type_active_name_idx" ON "Product"("businessId", "type", "active", "name");
CREATE INDEX "Product_businessId_parentId_active_idx" ON "Product"("businessId", "parentId", "active");
CREATE INDEX "Product_businessId_active_name_idx" ON "Product"("businessId", "active", "name");
CREATE INDEX "Product_businessId_stock_minStock_idx" ON "Product"("businessId", "stock", "minStock");
CREATE UNIQUE INDEX "Product_id_businessId_key" ON "Product"("id", "businessId");
CREATE UNIQUE INDEX "Product_businessId_sku_key" ON "Product"("businessId", "sku");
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
    CONSTRAINT "SaleItem_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_SaleItem" ("businessId", "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice")
SELECT (SELECT "businessId" FROM "Sale" WHERE "Sale"."id" = "SaleItem"."saleId"), "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice" FROM "SaleItem";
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
    CONSTRAINT "SupplierProduct_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SupplierProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SupplierProduct" ("businessId", "createdAt", "lastCost", "productId", "supplierId", "supplierSku", "updatedAt")
SELECT (SELECT "businessId" FROM "Supplier" WHERE "Supplier"."id" = "SupplierProduct"."supplierId"), "createdAt", "lastCost", "productId", "supplierId", "supplierSku", "updatedAt" FROM "SupplierProduct";
DROP TABLE "SupplierProduct";
ALTER TABLE "new_SupplierProduct" RENAME TO "SupplierProduct";
CREATE INDEX "SupplierProduct_businessId_productId_idx" ON "SupplierProduct"("businessId", "productId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ProductInput_businessId_inputId_idx" ON "ProductInput"("businessId", "inputId");

-- CreateIndex
CREATE INDEX "ProductInput_businessId_productId_idx" ON "ProductInput"("businessId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductInput_businessId_productId_inputId_key" ON "ProductInput"("businessId", "productId", "inputId");

-- CreateIndex
CREATE INDEX "SaleInputConsumption_businessId_saleItemId_idx" ON "SaleInputConsumption"("businessId", "saleItemId");

-- CreateIndex
CREATE INDEX "SaleInputConsumption_businessId_inputId_idx" ON "SaleInputConsumption"("businessId", "inputId");

-- CreateIndex
CREATE INDEX "Expense_businessId_active_spentAt_idx" ON "Expense"("businessId", "active", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_businessId_category_spentAt_idx" ON "Expense"("businessId", "category", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_businessId_supplierId_idx" ON "Expense"("businessId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_id_businessId_key" ON "Customer"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_id_businessId_key" ON "Sale"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_id_businessId_key" ON "Supplier"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_businessId_active_idx" ON "User"("businessId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "User_id_businessId_key" ON "User"("id", "businessId");
