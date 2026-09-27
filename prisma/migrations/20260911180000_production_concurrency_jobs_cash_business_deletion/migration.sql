ALTER TABLE `Business`
  ADD COLUMN `deletedAt` DATETIME(3) NULL,
  ADD COLUMN `deletedByAdminId` VARCHAR(191) NULL,
  ADD COLUMN `deletionType` VARCHAR(191) NULL;

DROP INDEX `Business_status_createdAt_idx` ON `Business`;
CREATE INDEX `Business_status_deletedAt_createdAt_idx` ON `Business`(`status`, `deletedAt`, `createdAt`);

ALTER TABLE `Sale`
  ADD COLUMN `cashReceived` DECIMAL(18,2) NULL,
  ADD COLUMN `changeDue` DECIMAL(18,2) NULL,
  ADD COLUMN `requestKey` VARCHAR(100) NULL;

CREATE UNIQUE INDEX `Sale_businessId_requestKey_key` ON `Sale`(`businessId`, `requestKey`);

DROP INDEX `Combo_businessId_active_startsAt_endsAt_idx` ON `Combo`;
CREATE INDEX `Combo_businessId_deletedAt_active_startsAt_endsAt_idx`
  ON `Combo`(`businessId`, `deletedAt`, `active`, `startsAt`, `endsAt`);

CREATE TABLE `BackgroundJob` (
  `id` VARCHAR(191) NOT NULL,
  `businessId` VARCHAR(191) NULL,
  `type` VARCHAR(191) NOT NULL,
  `payloadJson` LONGTEXT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
  `attempts` INTEGER NOT NULL DEFAULT 0,
  `maxAttempts` INTEGER NOT NULL DEFAULT 3,
  `runAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lockedAt` DATETIME(3) NULL,
  `lockedBy` VARCHAR(100) NULL,
  `lastError` TEXT NULL,
  `completedAt` DATETIME(3) NULL,
  `failedAt` DATETIME(3) NULL,
  `idempotencyKey` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `BackgroundJob_idempotencyKey_key`(`idempotencyKey`),
  INDEX `BackgroundJob_status_runAt_createdAt_idx`(`status`, `runAt`, `createdAt`),
  INDEX `BackgroundJob_businessId_status_createdAt_idx`(`businessId`, `status`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `BackgroundJob`
  ADD CONSTRAINT `BackgroundJob_businessId_fkey`
  FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
