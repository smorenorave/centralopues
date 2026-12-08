-- Preserve ALL existing business users as administrators. PlatformAdmin is untouched.
UPDATE `User` SET `role` = 'ADMIN';
ALTER TABLE `Appointment` ADD COLUMN `operationalNotes` TEXT NULL;
ALTER TABLE `User` MODIFY `role` VARCHAR(191) NOT NULL DEFAULT 'STAFF',
 ADD COLUMN `accessOverrides` TEXT NULL,
 ADD COLUMN `appointmentScope` VARCHAR(191) NOT NULL DEFAULT 'BUSINESS';
CREATE TABLE `AccessRole` (
 `id` VARCHAR(191) NOT NULL, `businessId` VARCHAR(191) NOT NULL, `name` VARCHAR(191) NOT NULL, `permissionsJson` TEXT NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `AccessRole_id_businessId_key` (`id`,`businessId`), UNIQUE INDEX `AccessRole_businessId_name_key` (`businessId`,`name`),
 CONSTRAINT `AccessRole_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `UserAccessRole` (
 `userId` VARCHAR(191) NOT NULL, `roleId` VARCHAR(191) NOT NULL, `businessId` VARCHAR(191) NOT NULL,
 PRIMARY KEY (`userId`,`roleId`), INDEX `UserAccessRole_roleId_businessId_idx` (`roleId`,`businessId`), INDEX `UserAccessRole_userId_businessId_idx` (`userId`,`businessId`),
 CONSTRAINT `UserAccessRole_userId_businessId_fkey` FOREIGN KEY (`userId`,`businessId`) REFERENCES `User` (`id`,`businessId`) ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT `UserAccessRole_roleId_businessId_fkey` FOREIGN KEY (`roleId`,`businessId`) REFERENCES `AccessRole` (`id`,`businessId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `UserSession` (
 `id` VARCHAR(191) NOT NULL, `userId` VARCHAR(191) NOT NULL, `businessId` VARCHAR(191) NOT NULL,
 `expiresAt` DATETIME(3) NOT NULL, `revokedAt` DATETIME(3) NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (`id`), INDEX `UserSession_userId_businessId_idx` (`userId`,`businessId`),
 CONSTRAINT `UserSession_userId_businessId_fkey` FOREIGN KEY (`userId`,`businessId`) REFERENCES `User` (`id`,`businessId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `BookingTemplate` (
 `id` VARCHAR(191) NOT NULL, `businessId` VARCHAR(191) NOT NULL, `name` VARCHAR(191) NOT NULL, `productId` VARCHAR(191) NOT NULL,
 `durationMinutes` INTEGER NOT NULL, `active` BOOLEAN NOT NULL DEFAULT true,
 PRIMARY KEY (`id`), INDEX `BookingTemplate_businessId_active_idx` (`businessId`,`active`),
 CONSTRAINT `BookingTemplate_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `LoginRateLimit` (
 `id` VARCHAR(64) NOT NULL, `attempts` INTEGER NOT NULL DEFAULT 0, `windowStart` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
