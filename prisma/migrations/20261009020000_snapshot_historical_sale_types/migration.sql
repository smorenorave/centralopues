-- Preserve the known product/service classification of existing sale lines.
-- Free sales and ambiguous combos remain unclassified rather than guessed.
UPDATE `SaleItem` AS item
INNER JOIN `Product` AS product ON product.id = item.productId AND product.businessId = item.businessId
SET item.itemType = product.type
WHERE item.itemType IS NULL AND product.type IN ('PRODUCT', 'SERVICE');
