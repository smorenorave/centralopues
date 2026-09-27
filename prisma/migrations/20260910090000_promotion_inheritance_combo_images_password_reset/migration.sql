ALTER TABLE `Promotion` ADD COLUMN `applyToChildren` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `Combo` ADD COLUMN `imagePath` VARCHAR(191) NULL;

CREATE TABLE `PasswordResetRequest` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NULL,
    `userId` VARCHAR(191) NULL,
    `emailHash` CHAR(64) NOT NULL,
    `ipHash` CHAR(64) NOT NULL,
    `tokenHash` CHAR(64) NULL,
    `expiresAt` DATETIME(3) NULL,
    `usedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PasswordResetRequest_tokenHash_key`(`tokenHash`),
    INDEX `PasswordResetRequest_emailHash_createdAt_idx`(`emailHash`, `createdAt`),
    INDEX `PasswordResetRequest_ipHash_createdAt_idx`(`ipHash`, `createdAt`),
    INDEX `PasswordResetRequest_userId_createdAt_idx`(`userId`, `createdAt`),
    INDEX `PasswordResetRequest_expiresAt_usedAt_idx`(`expiresAt`, `usedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `PasswordResetRequest` ADD CONSTRAINT `PasswordResetRequest_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PasswordResetRequest` ADD CONSTRAINT `PasswordResetRequest_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
