-- AlterTable
ALTER TABLE `Combo` ADD COLUMN `sessionPack` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `ScheduleSettings` (
    `businessId` VARCHAR(191) NOT NULL,
    `spaces` INTEGER NOT NULL DEFAULT 1,
    `hoursJson` TEXT NOT NULL,

    PRIMARY KEY (`businessId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ServiceBookingProfile` (
    `productId` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `durationMinutes` INTEGER NOT NULL,

    INDEX `ServiceBookingProfile_businessId_idx`(`businessId`),
    UNIQUE INDEX `ServiceBookingProfile_productId_businessId_key`(`productId`, `businessId`),
    PRIMARY KEY (`productId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerBond` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `saleItemId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CustomerBond_saleItemId_key`(`saleItemId`),
    INDEX `CustomerBond_businessId_customerId_idx`(`businessId`, `customerId`),
    UNIQUE INDEX `CustomerBond_saleItemId_businessId_key`(`saleItemId`, `businessId`),
    UNIQUE INDEX `CustomerBond_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerBondLine` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `bondId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sessions` INTEGER NOT NULL,

    INDEX `CustomerBondLine_businessId_bondId_idx`(`businessId`, `bondId`),
    UNIQUE INDEX `CustomerBondLine_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Appointment` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `professionalId` VARCHAR(191) NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `space` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'SCHEDULED',
    `notes` TEXT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `requestKey` VARCHAR(100) NOT NULL,
    `activeSeconds` INTEGER NOT NULL DEFAULT 0,
    `activeSince` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Appointment_businessId_startsAt_endsAt_idx`(`businessId`, `startsAt`, `endsAt`),
    INDEX `Appointment_businessId_customerId_startsAt_idx`(`businessId`, `customerId`, `startsAt`),
    INDEX `Appointment_businessId_professionalId_status_idx`(`businessId`, `professionalId`, `status`),
    UNIQUE INDEX `Appointment_id_businessId_key`(`id`, `businessId`),
    UNIQUE INDEX `Appointment_businessId_requestKey_key`(`businessId`, `requestKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppointmentItem` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `appointmentId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `bondLineId` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `durationMinutes` INTEGER NOT NULL,
    `originalPrice` DECIMAL(18, 2) NOT NULL,
    `price` DECIMAL(18, 2) NOT NULL,
    `promotionName` VARCHAR(191) NULL,

    INDEX `AppointmentItem_businessId_appointmentId_idx`(`businessId`, `appointmentId`),
    INDEX `AppointmentItem_businessId_bondLineId_idx`(`businessId`, `bondLineId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppointmentEvent` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `appointmentId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AppointmentEvent_businessId_appointmentId_createdAt_idx`(`businessId`, `appointmentId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ScheduleSettings` ADD CONSTRAINT `ScheduleSettings_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceBookingProfile` ADD CONSTRAINT `ServiceBookingProfile_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceBookingProfile` ADD CONSTRAINT `ServiceBookingProfile_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBond` ADD CONSTRAINT `CustomerBond_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBond` ADD CONSTRAINT `CustomerBond_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBond` ADD CONSTRAINT `CustomerBond_saleItemId_businessId_fkey` FOREIGN KEY (`saleItemId`, `businessId`) REFERENCES `SaleItem`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBondLine` ADD CONSTRAINT `CustomerBondLine_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBondLine` ADD CONSTRAINT `CustomerBondLine_bondId_businessId_fkey` FOREIGN KEY (`bondId`, `businessId`) REFERENCES `CustomerBond`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerBondLine` ADD CONSTRAINT `CustomerBondLine_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Appointment` ADD CONSTRAINT `Appointment_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Appointment` ADD CONSTRAINT `Appointment_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Appointment` ADD CONSTRAINT `Appointment_professionalId_businessId_fkey` FOREIGN KEY (`professionalId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentItem` ADD CONSTRAINT `AppointmentItem_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentItem` ADD CONSTRAINT `AppointmentItem_appointmentId_businessId_fkey` FOREIGN KEY (`appointmentId`, `businessId`) REFERENCES `Appointment`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentItem` ADD CONSTRAINT `AppointmentItem_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentItem` ADD CONSTRAINT `AppointmentItem_bondLineId_businessId_fkey` FOREIGN KEY (`bondLineId`, `businessId`) REFERENCES `CustomerBondLine`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentEvent` ADD CONSTRAINT `AppointmentEvent_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentEvent` ADD CONSTRAINT `AppointmentEvent_appointmentId_businessId_fkey` FOREIGN KEY (`appointmentId`, `businessId`) REFERENCES `Appointment`(`id`, `businessId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppointmentEvent` ADD CONSTRAINT `AppointmentEvent_userId_businessId_fkey` FOREIGN KEY (`userId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

