ALTER TABLE `ComboItem`
  DROP PRIMARY KEY,
  DROP INDEX `ComboItem_id_key`,
  ADD PRIMARY KEY (`id`);

CREATE UNIQUE INDEX `ComboItem_businessId_comboId_productId_variantId_key`
  ON `ComboItem`(`businessId`, `comboId`, `productId`, `variantId`);
