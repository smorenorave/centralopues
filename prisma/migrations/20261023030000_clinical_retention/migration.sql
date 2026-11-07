-- CreateTable
CREATE TABLE `ClinicalGovernance` (
    `businessId` VARCHAR(191) NOT NULL,
    `region` VARCHAR(191) NOT NULL,
    `centerType` VARCHAR(191) NOT NULL,
    `retentionDays` INTEGER NOT NULL,
    `legalBasis` TEXT NOT NULL,
    `approvedAt` DATETIME(3) NOT NULL,
    `approvedBy` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`businessId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalHold` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ClinicalHold_customerId_businessId_key`(`customerId`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ClinicalGovernance` ADD CONSTRAINT `ClinicalGovernance_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalHold` ADD CONSTRAINT `ClinicalHold_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalHold` ADD CONSTRAINT `ClinicalHold_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
