-- Reubica todas las referencias históricas de los antiguos hijos en el producto
-- y conserva el identificador específico en ProductVariant.
UPDATE `SaleItem` si
JOIN `ProductVariant` pv ON pv.`id` = si.`productId` AND pv.`businessId` = si.`businessId`
SET si.`variantId` = pv.`id`, si.`productId` = pv.`productId`;

UPDATE `InventoryMovement` im
JOIN `ProductVariant` pv ON pv.`id` = im.`productId` AND pv.`businessId` = im.`businessId`
SET im.`variantId` = pv.`id`, im.`productId` = pv.`productId`;

UPDATE `ComboItem` ci
JOIN `ProductVariant` pv ON pv.`id` = ci.`productId` AND pv.`businessId` = ci.`businessId`
SET ci.`variantId` = pv.`id`, ci.`productId` = pv.`productId`;

UPDATE `SaleComboComponent` sc
JOIN `ProductVariant` pv ON pv.`id` = sc.`productId` AND pv.`businessId` = sc.`businessId`
SET sc.`variantId` = pv.`id`, sc.`productId` = pv.`productId`;

UPDATE `SaleInputConsumption` sic
JOIN `ProductVariant` pv ON pv.`id` = sic.`inputId` AND pv.`businessId` = sic.`businessId`
SET sic.`inputId` = pv.`productId`;

-- Los proveedores asociados a una presentación pasan a asociarse al producto.
INSERT IGNORE INTO `SupplierProduct` (`businessId`, `supplierId`, `productId`, `supplierSku`, `lastCost`, `createdAt`, `updatedAt`)
SELECT sp.`businessId`, sp.`supplierId`, pv.`productId`, sp.`supplierSku`, sp.`lastCost`, sp.`createdAt`, sp.`updatedAt`
FROM `SupplierProduct` sp
JOIN `ProductVariant` pv ON pv.`id` = sp.`productId` AND pv.`businessId` = sp.`businessId`;
DELETE sp FROM `SupplierProduct` sp
JOIN `ProductVariant` pv ON pv.`id` = sp.`productId` AND pv.`businessId` = sp.`businessId`;

-- Si una receta usaba un antiguo hijo como insumo, ahora usa su producto.
INSERT IGNORE INTO `ProductInput` (`id`, `businessId`, `productId`, `inputId`, `quantity`, `createdAt`, `updatedAt`)
SELECT CONCAT('pi-', SUBSTRING(SHA2(CONCAT(pi.`id`, pv.`productId`), 256), 1, 24)), pi.`businessId`, pi.`productId`, pv.`productId`, pi.`quantity`, pi.`createdAt`, pi.`updatedAt`
FROM `ProductInput` pi
JOIN `ProductVariant` pv ON pv.`id` = pi.`inputId` AND pv.`businessId` = pi.`businessId`
LEFT JOIN `ProductVariant` ownerVariant ON ownerVariant.`id` = pi.`productId` AND ownerVariant.`businessId` = pi.`businessId`
WHERE ownerVariant.`id` IS NULL;

INSERT IGNORE INTO `ProductVariantInput` (`id`, `businessId`, `variantId`, `inputId`, `quantity`, `createdAt`, `updatedAt`)
SELECT CONCAT('pvi-', SUBSTRING(SHA2(CONCAT(pvi.`id`, pv.`productId`), 256), 1, 23)), pvi.`businessId`, pvi.`variantId`, pv.`productId`, pvi.`quantity`, pvi.`createdAt`, pvi.`updatedAt`
FROM `ProductVariantInput` pvi
JOIN `ProductVariant` pv ON pv.`id` = pvi.`inputId` AND pv.`businessId` = pvi.`businessId`;

DELETE pi FROM `ProductInput` pi
JOIN `ProductVariant` pv ON (pv.`id` = pi.`productId` OR pv.`id` = pi.`inputId`) AND pv.`businessId` = pi.`businessId`;
DELETE pvi FROM `ProductVariantInput` pvi
JOIN `ProductVariant` pv ON pv.`id` = pvi.`inputId` AND pv.`businessId` = pvi.`businessId`;

-- Las asignaciones de promoción ya fueron copiadas a PromotionVariant.
DELETE pp FROM `PromotionProduct` pp
JOIN `ProductVariant` pv ON pv.`id` = pp.`productId` AND pv.`businessId` = pp.`businessId`;

-- Elimina únicamente los registros antiguos ya convertidos a ProductVariant.
DELETE p FROM `Product` p
JOIN `ProductVariant` pv ON pv.`id` = p.`id` AND pv.`businessId` = p.`businessId`;

ALTER TABLE `Product` DROP FOREIGN KEY `Product_parentId_businessId_fkey`;
DROP INDEX `Product_businessId_parentId_active_idx` ON `Product`;
ALTER TABLE `Product` DROP COLUMN `parentId`, DROP COLUMN `useParentPrice`;
