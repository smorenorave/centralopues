-- El flujo anterior enviaba enlaces por correo. Sus solicitudes ya no son válidas.
DELETE FROM `PasswordResetRequest`;

ALTER TABLE `Combo`
    ADD COLUMN `deletedAt` DATETIME(3) NULL;

ALTER TABLE `PasswordResetRequest`
    ADD COLUMN `codeCiphertext` TEXT NULL,
    ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `generatedAt` DATETIME(3) NULL,
    ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    ADD COLUMN `failedAttempts` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `lockedUntil` DATETIME(3) NULL,
    ADD COLUMN `lastAttemptAt` DATETIME(3) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL;

CREATE INDEX `PasswordResetRequest_userId_status_createdAt_idx` ON `PasswordResetRequest`(`userId`, `status`, `createdAt`);
CREATE INDEX `PasswordResetRequest_status_expiresAt_idx` ON `PasswordResetRequest`(`status`, `expiresAt`);

DROP INDEX `PasswordResetRequest_userId_createdAt_idx` ON `PasswordResetRequest`;
DROP INDEX `PasswordResetRequest_expiresAt_usedAt_idx` ON `PasswordResetRequest`;
