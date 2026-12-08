ALTER TABLE `Appointment` ADD COLUMN `createdById` VARCHAR(191) NULL;
ALTER TABLE `Customer` ADD COLUMN `createdById` VARCHAR(191) NULL;
CREATE INDEX `Appointment_businessId_createdById_startsAt_idx` ON `Appointment` (`businessId`, `createdById`, `startsAt`);
CREATE INDEX `Customer_businessId_createdById_active_idx` ON `Customer` (`businessId`, `createdById`, `active`);
-- Only recover ownership with unambiguous creation evidence. Unknown records stay private.
UPDATE `Appointment` a JOIN (
 SELECT `businessId`, `appointmentId`, MIN(`userId`) AS creator
 FROM `AppointmentEvent` WHERE `action` = 'CREATED'
 GROUP BY `businessId`, `appointmentId` HAVING COUNT(DISTINCT `userId`) = 1
) e ON e.businessId = a.businessId AND e.appointmentId = a.id
SET a.createdById = e.creator;
UPDATE `Customer` c JOIN (
 SELECT `businessId`, `entityId`, MIN(`userId`) AS creator
 FROM `AuditLog` WHERE `entity` = 'CUSTOMER' AND `action` = 'CREATE' AND `userId` IS NOT NULL
 GROUP BY `businessId`, `entityId` HAVING COUNT(DISTINCT `userId`) = 1
) e ON e.businessId = c.businessId AND e.entityId = c.id
SET c.createdById = e.creator;
