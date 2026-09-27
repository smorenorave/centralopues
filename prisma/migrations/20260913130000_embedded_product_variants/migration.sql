-- Nueva entidad de variantes. La relación padre/hijo anterior se conserva
-- temporalmente como legado para que ventas e historiales existentes sigan siendo reversibles.
ALTER TABLE `Product`
  ADD COLUMN `brand` VARCHAR(191) NULL,
  ADD COLUMN `barcode` VARCHAR(191) NULL,
  ADD COLUMN `features` TEXT NULL,
  ADD COLUMN `taxRate` DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN `weight` DECIMAL(18,3) NULL;

CREATE TABLE `ProductVariant` (
  `id` VARCHAR(191) NOT NULL,
  `businessId` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NOT NULL,
  `sku` VARCHAR(191) NOT NULL,
  `barcode` VARCHAR(191) NULL,
  `name` VARCHAR(191) NULL,
  `attributesJson` TEXT NOT NULL,
  `attributeSignature` VARCHAR(191) NOT NULL,
  `description` TEXT NULL,
  `imagePath` VARCHAR(191) NULL,
  `cost` DECIMAL(18,2) NULL,
  `price` DECIMAL(18,2) NULL,
  `taxRate` DECIMAL(5,2) NULL,
  `weight` DECIMAL(18,3) NULL,
  `stock` DECIMAL(18,3) NOT NULL DEFAULT 0,
  `minStock` DECIMAL(18,3) NOT NULL DEFAULT 0,
  `trackStock` BOOLEAN NOT NULL DEFAULT true,
  `imageRevision` INTEGER NOT NULL DEFAULT 0,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `ProductVariant_id_businessId_key` (`id`, `businessId`),
  UNIQUE INDEX `ProductVariant_businessId_sku_key` (`businessId`, `sku`),
  UNIQUE INDEX `ProductVariant_businessId_productId_attributeSignature_key` (`businessId`, `productId`, `attributeSignature`),
  UNIQUE INDEX `ProductVariant_businessId_barcode_key` (`businessId`, `barcode`),
  INDEX `ProductVariant_businessId_productId_active_idx` (`businessId`, `productId`, `active`),
  INDEX `ProductVariant_businessId_active_sku_idx` (`businessId`, `active`, `sku`),
  INDEX `ProductVariant_businessId_stock_minStock_idx` (`businessId`, `stock`, `minStock`),
  CONSTRAINT `ProductVariant_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ProductVariant_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product` (`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ProductVariantInput` (
  `id` VARCHAR(191) NOT NULL,
  `businessId` VARCHAR(191) NOT NULL,
  `variantId` VARCHAR(191) NOT NULL,
  `inputId` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(18,3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `ProductVariantInput_businessId_variantId_inputId_key` (`businessId`, `variantId`, `inputId`),
  INDEX `ProductVariantInput_businessId_inputId_idx` (`businessId`, `inputId`),
  INDEX `ProductVariantInput_businessId_variantId_idx` (`businessId`, `variantId`),
  CONSTRAINT `ProductVariantInput_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ProductVariantInput_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ProductVariantInput_inputId_businessId_fkey` FOREIGN KEY (`inputId`, `businessId`) REFERENCES `Product` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `PromotionVariant` (
  `businessId` VARCHAR(191) NOT NULL,
  `promotionId` VARCHAR(191) NOT NULL,
  `variantId` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`businessId`, `promotionId`, `variantId`),
  INDEX `PromotionVariant_businessId_variantId_idx` (`businessId`, `variantId`),
  CONSTRAINT `PromotionVariant_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `PromotionVariant_promotionId_businessId_fkey` FOREIGN KEY (`promotionId`, `businessId`) REFERENCES `Promotion` (`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `PromotionVariant_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SaleItem` ADD COLUMN `variantId` VARCHAR(191) NULL;
ALTER TABLE `InventoryMovement` ADD COLUMN `variantId` VARCHAR(191) NULL;
ALTER TABLE `ComboItem` ADD COLUMN `id` VARCHAR(191) NULL, ADD COLUMN `variantId` VARCHAR(191) NULL;
ALTER TABLE `SaleComboComponent` ADD COLUMN `variantId` VARCHAR(191) NULL;

-- Convertir los productos hijo actuales en variantes sin alterar sus identificadores.
INSERT INTO `ProductVariant` (`id`, `businessId`, `productId`, `sku`, `barcode`, `name`, `attributesJson`, `attributeSignature`, `description`, `imagePath`, `cost`, `price`, `taxRate`, `weight`, `stock`, `minStock`, `trackStock`, `imageRevision`, `active`, `createdAt`, `updatedAt`)
SELECT child.`id`, child.`businessId`, child.`parentId`, child.`sku`, NULL, child.`name`,
       CONCAT('{"Presentación":', JSON_QUOTE(child.`name`), '}'),
       SHA2(CONCAT('legacy:', child.`id`), 256), child.`description`, child.`imagePath`, child.`cost`,
       IF(child.`useParentPrice`, NULL, child.`price`), NULL, NULL, child.`stock`, child.`minStock`,
       child.`trackStock`, child.`imageRevision`, child.`active`, child.`createdAt`, child.`updatedAt`
FROM `Product` child
WHERE child.`parentId` IS NOT NULL;

INSERT INTO `ProductVariantInput` (`id`, `businessId`, `variantId`, `inputId`, `quantity`, `createdAt`, `updatedAt`)
SELECT CONCAT('v', pi.`id`), pi.`businessId`, pi.`productId`, pi.`inputId`, pi.`quantity`, pi.`createdAt`, pi.`updatedAt`
FROM `ProductInput` pi
INNER JOIN `Product` child ON child.`id` = pi.`productId` AND child.`businessId` = pi.`businessId`
WHERE child.`parentId` IS NOT NULL;

INSERT IGNORE INTO `PromotionVariant` (`businessId`, `promotionId`, `variantId`, `createdAt`)
SELECT pp.`businessId`, pp.`promotionId`, pp.`productId`, pp.`createdAt`
FROM `PromotionProduct` pp
INNER JOIN `Product` child ON child.`id` = pp.`productId` AND child.`businessId` = pp.`businessId`
WHERE child.`parentId` IS NOT NULL;

UPDATE `SaleItem` si INNER JOIN `Product` child ON child.`id` = si.`productId` AND child.`businessId` = si.`businessId`
SET si.`variantId` = child.`id` WHERE child.`parentId` IS NOT NULL;
UPDATE `InventoryMovement` im INNER JOIN `Product` child ON child.`id` = im.`productId` AND child.`businessId` = im.`businessId`
SET im.`variantId` = child.`id` WHERE child.`parentId` IS NOT NULL;
UPDATE `ComboItem` ci INNER JOIN `Product` child ON child.`id` = ci.`productId` AND child.`businessId` = ci.`businessId`
SET ci.`variantId` = child.`id` WHERE child.`parentId` IS NOT NULL;
UPDATE `SaleComboComponent` sc INNER JOIN `Product` child ON child.`id` = sc.`productId` AND child.`businessId` = sc.`businessId`
SET sc.`variantId` = child.`id` WHERE child.`parentId` IS NOT NULL;
UPDATE `ComboItem` SET `id` = UUID() WHERE `id` IS NULL;

ALTER TABLE `ComboItem` MODIFY `id` VARCHAR(191) NOT NULL;
CREATE UNIQUE INDEX `ComboItem_id_key` ON `ComboItem` (`id`);
CREATE INDEX `SaleItem_businessId_variantId_idx` ON `SaleItem` (`businessId`, `variantId`);
CREATE INDEX `InventoryMovement_businessId_variantId_createdAt_idx` ON `InventoryMovement` (`businessId`, `variantId`, `createdAt`);
CREATE INDEX `ComboItem_businessId_variantId_idx` ON `ComboItem` (`businessId`, `variantId`);
CREATE INDEX `SaleComboComponent_businessId_variantId_idx` ON `SaleComboComponent` (`businessId`, `variantId`);
ALTER TABLE `SaleItem` ADD CONSTRAINT `SaleItem_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ComboItem` ADD CONSTRAINT `ComboItem_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `SaleComboComponent` ADD CONSTRAINT `SaleComboComponent_variantId_businessId_fkey` FOREIGN KEY (`variantId`, `businessId`) REFERENCES `ProductVariant` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
