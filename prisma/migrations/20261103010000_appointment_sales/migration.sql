ALTER TABLE `Appointment` ADD COLUMN `saleId` VARCHAR(191) NULL;
CREATE UNIQUE INDEX `Appointment_saleId_key` ON `Appointment` (`saleId`);
CREATE UNIQUE INDEX `Appointment_saleId_businessId_key` ON `Appointment` (`saleId`, `businessId`);
ALTER TABLE `Appointment` ADD CONSTRAINT `Appointment_saleId_businessId_fkey` FOREIGN KEY (`saleId`, `businessId`) REFERENCES `Sale` (`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
