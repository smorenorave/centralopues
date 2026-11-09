-- CreateTable
CREATE TABLE `DocumentTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `DocumentTemplate_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DocumentVersion` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `sha256` VARCHAR(64) NOT NULL,
    `encryptedPdf` LONGBLOB NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `DocumentVersion_templateId_number_key`(`templateId`, `number`),
    UNIQUE INDEX `DocumentVersion_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ServiceDocumentRequirement` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `versionId` VARCHAR(191) NOT NULL,
    `requiresSignature` BOOLEAN NOT NULL DEFAULT true,
    `signatureLevel` VARCHAR(191) NOT NULL DEFAULT 'SIMPLE',
    `everySession` BOOLEAN NOT NULL DEFAULT false,
    `validDays` INTEGER NULL,

    UNIQUE INDEX `ServiceDocumentRequirement_productId_templateId_key`(`productId`, `templateId`),
    UNIQUE INDEX `ServiceDocumentRequirement_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalProfile` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `encryptedData` LONGBLOB NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ClinicalProfile_customerId_businessId_key`(`customerId`, `businessId`),
    UNIQUE INDEX `ClinicalProfile_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalAccess` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `canRead` BOOLEAN NOT NULL DEFAULT false,
    `canWrite` BOOLEAN NOT NULL DEFAULT false,
    `canSign` BOOLEAN NOT NULL DEFAULT false,
    `canDownload` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `ClinicalAccess_userId_businessId_key`(`userId`, `businessId`),
    UNIQUE INDEX `ClinicalAccess_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConsentSignature` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `appointmentId` VARCHAR(191) NOT NULL,
    `appointmentItemId` VARCHAR(191) NOT NULL,
    `bondLineId` VARCHAR(191) NULL,
    `professionalId` VARCHAR(191) NOT NULL,
    `versionId` VARCHAR(191) NOT NULL,
    `clinicalRevision` INTEGER NOT NULL,
    `signatureLevel` VARCHAR(191) NOT NULL,
    `signedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `encryptedEvidence` LONGBLOB NOT NULL,
    `encryptedPdf` LONGBLOB NOT NULL,
    `sha256` VARCHAR(64) NOT NULL,
    `evidenceMac` VARCHAR(64) NOT NULL,

    INDEX `ConsentSignature_businessId_customerId_productId_idx`(`businessId`, `customerId`, `productId`),
    UNIQUE INDEX `ConsentSignature_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConsentUse` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `signatureId` VARCHAR(191) NOT NULL,
    `procedureId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `ConsentUse_signatureId_procedureId_key`(`signatureId`, `procedureId`),
    UNIQUE INDEX `ConsentUse_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProcedureRecord` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `appointmentId` VARCHAR(191) NOT NULL,
    `appointmentItemId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `bondLineId` VARCHAR(191) NULL,
    `professionalId` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `encryptedNotes` LONGBLOB NULL,

    UNIQUE INDEX `ProcedureRecord_appointmentItemId_key`(`appointmentItemId`),
    INDEX `ProcedureRecord_businessId_customerId_startedAt_idx`(`businessId`, `customerId`, `startedAt`),
    UNIQUE INDEX `ProcedureRecord_id_businessId_key`(`id`, `businessId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalPhoto` (
    `id` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `procedureId` VARCHAR(191) NOT NULL,
    `signatureId` VARCHAR(191) NOT NULL,
    `encryptedImage` LONGBLOB NOT NULL,
    `sha256` VARCHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ClinicalPhoto_businessId_customerId_createdAt_idx`(`businessId`, `customerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DocumentTemplate` ADD CONSTRAINT `DocumentTemplate_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DocumentVersion` ADD CONSTRAINT `DocumentVersion_templateId_businessId_fkey` FOREIGN KEY (`templateId`, `businessId`) REFERENCES `DocumentTemplate`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DocumentVersion` ADD CONSTRAINT `DocumentVersion_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceDocumentRequirement` ADD CONSTRAINT `ServiceDocumentRequirement_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceDocumentRequirement` ADD CONSTRAINT `ServiceDocumentRequirement_templateId_businessId_fkey` FOREIGN KEY (`templateId`, `businessId`) REFERENCES `DocumentTemplate`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceDocumentRequirement` ADD CONSTRAINT `ServiceDocumentRequirement_versionId_businessId_fkey` FOREIGN KEY (`versionId`, `businessId`) REFERENCES `DocumentVersion`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceDocumentRequirement` ADD CONSTRAINT `ServiceDocumentRequirement_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalProfile` ADD CONSTRAINT `ClinicalProfile_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalProfile` ADD CONSTRAINT `ClinicalProfile_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalAccess` ADD CONSTRAINT `ClinicalAccess_userId_businessId_fkey` FOREIGN KEY (`userId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalAccess` ADD CONSTRAINT `ClinicalAccess_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_appointmentId_businessId_fkey` FOREIGN KEY (`appointmentId`, `businessId`) REFERENCES `Appointment`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_bondLineId_businessId_fkey` FOREIGN KEY (`bondLineId`, `businessId`) REFERENCES `CustomerBondLine`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_professionalId_businessId_fkey` FOREIGN KEY (`professionalId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_versionId_businessId_fkey` FOREIGN KEY (`versionId`, `businessId`) REFERENCES `DocumentVersion`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentSignature` ADD CONSTRAINT `ConsentSignature_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentUse` ADD CONSTRAINT `ConsentUse_signatureId_businessId_fkey` FOREIGN KEY (`signatureId`, `businessId`) REFERENCES `ConsentSignature`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentUse` ADD CONSTRAINT `ConsentUse_procedureId_businessId_fkey` FOREIGN KEY (`procedureId`, `businessId`) REFERENCES `ProcedureRecord`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentUse` ADD CONSTRAINT `ConsentUse_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_appointmentId_businessId_fkey` FOREIGN KEY (`appointmentId`, `businessId`) REFERENCES `Appointment`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_productId_businessId_fkey` FOREIGN KEY (`productId`, `businessId`) REFERENCES `Product`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_bondLineId_businessId_fkey` FOREIGN KEY (`bondLineId`, `businessId`) REFERENCES `CustomerBondLine`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_professionalId_businessId_fkey` FOREIGN KEY (`professionalId`, `businessId`) REFERENCES `User`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcedureRecord` ADD CONSTRAINT `ProcedureRecord_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalPhoto` ADD CONSTRAINT `ClinicalPhoto_businessId_fkey` FOREIGN KEY (`businessId`) REFERENCES `Business`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalPhoto` ADD CONSTRAINT `ClinicalPhoto_customerId_businessId_fkey` FOREIGN KEY (`customerId`, `businessId`) REFERENCES `Customer`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalPhoto` ADD CONSTRAINT `ClinicalPhoto_procedureId_businessId_fkey` FOREIGN KEY (`procedureId`, `businessId`) REFERENCES `ProcedureRecord`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalPhoto` ADD CONSTRAINT `ClinicalPhoto_signatureId_businessId_fkey` FOREIGN KEY (`signatureId`, `businessId`) REFERENCES `ConsentSignature`(`id`, `businessId`) ON DELETE RESTRICT ON UPDATE CASCADE;
