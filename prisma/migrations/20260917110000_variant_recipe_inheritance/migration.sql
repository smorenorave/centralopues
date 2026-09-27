-- Guarda explícitamente si una variante sigue la receta del producto padre.
ALTER TABLE `ProductVariant`
  ADD COLUMN `inheritsRecipe` BOOLEAN NOT NULL DEFAULT true;

-- Las variantes que ya tenían insumos propios deben conservar ese comportamiento.
UPDATE `ProductVariant`
SET `inheritsRecipe` = false
WHERE `id` IN (SELECT DISTINCT `variantId` FROM `ProductVariantInput`);
