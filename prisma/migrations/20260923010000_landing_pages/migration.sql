-- CreateTable
CREATE TABLE `LandingPage` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(63) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `whatsapp` VARCHAR(15) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LandingPage_businessId_key`(`businessId`),
    UNIQUE INDEX `LandingPage_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LandingProduct` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `selected` BOOLEAN NOT NULL DEFAULT false,
    `extraDescription` TEXT NOT NULL,
    `attributesJson` TEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LandingProduct_productId_key`(`productId`),
    INDEX `LandingProduct_businessId_selected_idx`(`businessId`, `selected`),
    UNIQUE INDEX `LandingProduct_productId_businessId_key`(`productId`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LandingImage` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `path` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `LandingImage_businessId_productId_idx`(`businessId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `LandingPage` ADD CONSTRAINT `LandingPage_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LandingProduct` ADD CONSTRAINT `LandingProduct_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `LandingPage`(`businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LandingProduct` ADD CONSTRAINT `LandingProduct_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LandingImage` ADD CONSTRAINT `LandingImage_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `LandingProduct`(`productId`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;
