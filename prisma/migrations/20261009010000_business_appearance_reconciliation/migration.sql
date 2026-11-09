-- AlterTable
ALTER TABLE `Business` ADD COLUMN `appearanceJson` TEXT NULL,
    ADD COLUMN `businessMode` VARCHAR(191) NOT NULL DEFAULT 'BOTH',
    ADD COLUMN `logoSize` INTEGER NOT NULL DEFAULT 44;

-- AlterTable
ALTER TABLE `SaleItem` ADD COLUMN `itemType` VARCHAR(20) NULL;

-- CreateTable
CREATE TABLE `SalePayment` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `saleId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `paymentMethod` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(120) NULL,
    `paidAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalePayment_businessId_paidAt_idx`(`businessId`, `paidAt`),
    UNIQUE INDEX `SalePayment_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BankStatement` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `fileHash` CHAR(64) NOT NULL,
    `originalPath` VARCHAR(191) NOT NULL,
    `filename` VARCHAR(200) NOT NULL,
    `bank` VARCHAR(120) NOT NULL,
    `accountLast4` VARCHAR(4) NOT NULL,
    `periodStart` VARCHAR(10) NOT NULL,
    `periodEnd` VARCHAR(10) NOT NULL,
    `openingBalance` DECIMAL(18, 2) NULL,
    `closingBalance` DECIMAL(18, 2) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
    `notes` TEXT NULL,
    `methodsJson` TEXT NOT NULL,
    `warningsJson` TEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BankStatement_businessId_createdAt_idx`(`businessId`, `createdAt`),
    UNIQUE INDEX `BankStatement_id_businessId_key`(`id`, `businessId`),
    UNIQUE INDEX `BankStatement_businessId_fileHash_key`(`businessId`, `fileHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BankMovement` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `statementId` VARCHAR(191) NOT NULL,
    `rowIndex` INTEGER NOT NULL,
    `date` VARCHAR(10) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `reference` VARCHAR(120) NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `originalJson` TEXT NOT NULL,
    `fingerprint` CHAR(64) NULL,
    `category` VARCHAR(191) NOT NULL DEFAULT 'UNIDENTIFIED',
    `reason` TEXT NULL,
    `matchId` VARCHAR(191) NULL,

    INDEX `BankMovement_businessId_statementId_date_idx`(`businessId`, `statementId`, `date`),
    UNIQUE INDEX `BankMovement_id_businessId_key`(`id`, `businessId`),
    UNIQUE INDEX `BankMovement_businessId_fingerprint_key`(`businessId`, `fingerprint`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BankMatch` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `statementId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'CONFIRMED',
    `paymentsJson` LONGTEXT NOT NULL,
    `bankAmount` DECIMAL(18, 2) NOT NULL,
    `paymentAmount` DECIMAL(18, 2) NOT NULL,
    `reason` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversedAt` DATETIME(3) NULL,

    INDEX `BankMatch_businessId_status_idx`(`businessId`, `status`),
    UNIQUE INDEX `BankMatch_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReconciliationRun` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `statementId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `reportJson` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ReconciliationRun_businessId_statementId_createdAt_idx`(`businessId`, `statementId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SalePayment` ADD CONSTRAINT `SalePayment_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalePayment` ADD CONSTRAINT `SalePayment_saleId_businessId_fkey` FOREIGN KEY (`saleId`, `businessId`) REFERENCES `Sale`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalePayment` ADD CONSTRAINT `SalePayment_userId_businessId_fkey` FOREIGN KEY (`userId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankStatement` ADD CONSTRAINT `BankStatement_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankMovement` ADD CONSTRAINT `BankMovement_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankMovement` ADD CONSTRAINT `BankMovement_statementId_businessId_fkey` FOREIGN KEY (`statementId`, `businessId`) REFERENCES `BankStatement`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankMovement` ADD CONSTRAINT `BankMovement_matchId_businessId_fkey` FOREIGN KEY (`matchId`, `businessId`) REFERENCES `BankMatch`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankMatch` ADD CONSTRAINT `BankMatch_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BankMatch` ADD CONSTRAINT `BankMatch_statementId_businessId_fkey` FOREIGN KEY (`statementId`, `businessId`) REFERENCES `BankStatement`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReconciliationRun` ADD CONSTRAINT `ReconciliationRun_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReconciliationRun` ADD CONSTRAINT `ReconciliationRun_statementId_businessId_fkey` FOREIGN KEY (`statementId`, `businessId`) REFERENCES `BankStatement`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;
