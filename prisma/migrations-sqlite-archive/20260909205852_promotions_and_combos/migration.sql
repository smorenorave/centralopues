-- CreateTable
CREATE TABLE "Promotion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fixedPrice" DECIMAL,
    "discountPercent" DECIMAL,
    "startsAt" DATETIME,
    "endsAt" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Promotion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PromotionProduct" (
    "businessId" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("businessId", "promotionId", "productId"),
    CONSTRAINT "PromotionProduct_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PromotionProduct_promotionId_businessId_fkey" FOREIGN KEY ("promotionId", "businessId") REFERENCES "Promotion" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PromotionProduct_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Combo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" DATETIME,
    "endsAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Combo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ComboItem" (
    "businessId" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("businessId", "comboId", "productId"),
    CONSTRAINT "ComboItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComboItem_comboId_businessId_fkey" FOREIGN KEY ("comboId", "businessId") REFERENCES "Combo" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComboItem_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SaleComboComponent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unitCost" DECIMAL NOT NULL,
    "totalCost" DECIMAL NOT NULL,
    CONSTRAINT "SaleComboComponent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleComboComponent_saleItemId_businessId_fkey" FOREIGN KEY ("saleItemId", "businessId") REFERENCES "SaleItem" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleComboComponent_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SaleItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT,
    "comboId" TEXT,
    "productName" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unitPrice" DECIMAL NOT NULL,
    "unitCost" DECIMAL NOT NULL,
    "discount" DECIMAL NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL NOT NULL,
    CONSTRAINT "SaleItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_saleId_businessId_fkey" FOREIGN KEY ("saleId", "businessId") REFERENCES "Sale" ("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_productId_businessId_fkey" FOREIGN KEY ("productId", "businessId") REFERENCES "Product" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_comboId_businessId_fkey" FOREIGN KEY ("comboId", "businessId") REFERENCES "Combo" ("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SaleItem" ("businessId", "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice") SELECT "businessId", "discount", "id", "lineTotal", "productId", "productName", "quantity", "saleId", "sku", "unitCost", "unitPrice" FROM "SaleItem";
DROP TABLE "SaleItem";
ALTER TABLE "new_SaleItem" RENAME TO "SaleItem";
CREATE INDEX "SaleItem_businessId_saleId_idx" ON "SaleItem"("businessId", "saleId");
CREATE INDEX "SaleItem_businessId_productId_idx" ON "SaleItem"("businessId", "productId");
CREATE INDEX "SaleItem_businessId_comboId_idx" ON "SaleItem"("businessId", "comboId");
CREATE UNIQUE INDEX "SaleItem_id_businessId_key" ON "SaleItem"("id", "businessId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Promotion_businessId_active_startsAt_endsAt_idx" ON "Promotion"("businessId", "active", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "Promotion_businessId_name_idx" ON "Promotion"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Promotion_id_businessId_key" ON "Promotion"("id", "businessId");

-- CreateIndex
CREATE INDEX "PromotionProduct_businessId_productId_idx" ON "PromotionProduct"("businessId", "productId");

-- CreateIndex
CREATE INDEX "Combo_businessId_active_startsAt_endsAt_idx" ON "Combo"("businessId", "active", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "Combo_businessId_name_idx" ON "Combo"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Combo_id_businessId_key" ON "Combo"("id", "businessId");

-- CreateIndex
CREATE INDEX "ComboItem_businessId_productId_idx" ON "ComboItem"("businessId", "productId");

-- CreateIndex
CREATE INDEX "SaleComboComponent_businessId_saleItemId_idx" ON "SaleComboComponent"("businessId", "saleItemId");

-- CreateIndex
CREATE INDEX "SaleComboComponent_businessId_productId_idx" ON "SaleComboComponent"("businessId", "productId");
