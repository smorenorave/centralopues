ALTER TABLE `Business`
  ADD COLUMN `nextSku` INTEGER NOT NULL DEFAULT 1;

ALTER TABLE `Product`
  ADD COLUMN `showInCatalog` BOOLEAN NOT NULL DEFAULT true;

UPDATE `Business` AS b
LEFT JOIN (
  SELECT `businessId`, MAX(
    CASE WHEN `sku` REGEXP '^SKU-[0-9]+$'
      THEN CAST(SUBSTRING(`sku`, 5) AS UNSIGNED)
      ELSE 0
    END
  ) AS `maxSku`
  FROM `Product`
  GROUP BY `businessId`
) AS p ON p.`businessId` = b.`id`
SET b.`nextSku` = GREATEST(COALESCE(p.`maxSku`, 0) + 1, 1);
