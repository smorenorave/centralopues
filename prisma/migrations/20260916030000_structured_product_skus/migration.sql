ALTER TABLE `Product`
  ADD COLUMN `nextVariantSku` INTEGER NOT NULL DEFAULT 1;

CREATE TEMPORARY TABLE `ProductSkuMigration` (
  `id` VARCHAR(191) NOT NULL,
  `businessId` VARCHAR(191) NOT NULL,
  `sequenceNumber` INTEGER NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `ProductSkuMigration_businessId_idx` (`businessId`)
);

INSERT INTO `ProductSkuMigration` (`id`, `businessId`, `sequenceNumber`)
SELECT
  `id`,
  `businessId`,
  ROW_NUMBER() OVER (PARTITION BY `businessId` ORDER BY `createdAt`, `id`)
FROM `Product`;

CREATE TEMPORARY TABLE `VariantSkuMigration` (
  `id` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NOT NULL,
  `sequenceNumber` INTEGER NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `VariantSkuMigration_productId_idx` (`productId`)
);

INSERT INTO `VariantSkuMigration` (`id`, `productId`, `sequenceNumber`)
SELECT
  `id`,
  `productId`,
  ROW_NUMBER() OVER (PARTITION BY `productId` ORDER BY `createdAt`, `id`)
FROM `ProductVariant`;

UPDATE `Product` SET `sku` = CONCAT('__MIGRATION_PRODUCT__', `id`);
UPDATE `ProductVariant` SET `sku` = CONCAT('__MIGRATION_VARIANT__', `id`);

UPDATE `Product` AS product
INNER JOIN `ProductSkuMigration` AS migration ON migration.`id` = product.`id`
SET product.`sku` = CONCAT(
  'PROD-',
  LPAD(migration.`sequenceNumber`, GREATEST(6, CHAR_LENGTH(migration.`sequenceNumber`)), '0')
);

UPDATE `ProductVariant` AS variant
INNER JOIN `VariantSkuMigration` AS migration ON migration.`id` = variant.`id`
INNER JOIN `Product` AS product ON product.`id` = variant.`productId`
SET variant.`sku` = CONCAT(
  product.`sku`,
  '-V',
  LPAD(migration.`sequenceNumber`, GREATEST(3, CHAR_LENGTH(migration.`sequenceNumber`)), '0')
);

UPDATE `Product` AS product
LEFT JOIN (
  SELECT `productId`, MAX(`sequenceNumber`) + 1 AS `nextVariantSku`
  FROM `VariantSkuMigration`
  GROUP BY `productId`
) AS variants ON variants.`productId` = product.`id`
SET product.`nextVariantSku` = COALESCE(variants.`nextVariantSku`, 1);

UPDATE `Business` AS business
LEFT JOIN (
  SELECT `businessId`, MAX(`sequenceNumber`) + 1 AS `nextSku`
  FROM `ProductSkuMigration`
  GROUP BY `businessId`
) AS products ON products.`businessId` = business.`id`
SET business.`nextSku` = COALESCE(products.`nextSku`, 1);

DROP TEMPORARY TABLE `VariantSkuMigration`;
DROP TEMPORARY TABLE `ProductSkuMigration`;
