-- CreateIndex
CREATE UNIQUE INDEX `AppointmentItem_id_businessId_key` ON `AppointmentItem`(`id`, `businessId`);

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_appointmentItemId_businessId_fkey` FOREIGN KEY (`appointmentItemId`, `businessId`) REFERENCES `AppointmentItem`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_appointmentItemId_businessId_fkey` FOREIGN KEY (`appointmentItemId`, `businessId`) REFERENCES `AppointmentItem`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
