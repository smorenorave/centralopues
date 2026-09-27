-- Estado operativo y notas de soporte del negocio.
ALTER TABLE "Business" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "Business" ADD COLUMN "supportNotes" TEXT;
ALTER TABLE "Business" ADD COLUMN "suspendedAt" DATETIME;
ALTER TABLE "Business" ADD COLUMN "suspensionReason" TEXT;
UPDATE "Business" SET "status" = CASE WHEN "active" = 1 THEN 'ACTIVE' ELSE 'SUSPENDED' END;

-- Planes y suscripción vigente de cada negocio.
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "monthlyPrice" DECIMAL NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "featuresJson" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TRIAL',
    "startsAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" DATETIME,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Subscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Identidad global: deliberadamente no pertenece a ningún negocio.
CREATE TABLE "PlatformAdmin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'SUPER_ADMIN',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "SupportSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "platformAdminId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "lastViewedAt" DATETIME,
    CONSTRAINT "SupportSession_platformAdminId_fkey" FOREIGN KEY ("platformAdminId") REFERENCES "PlatformAdmin" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupportSession_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PlatformAdminAuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "platformAdminId" TEXT NOT NULL,
    "businessId" TEXT,
    "supportSessionId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "dataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformAdminAuditLog_platformAdminId_fkey" FOREIGN KEY ("platformAdminId") REFERENCES "PlatformAdmin" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PlatformAdminAuditLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PlatformAdminAuditLog_supportSessionId_fkey" FOREIGN KEY ("supportSessionId") REFERENCES "SupportSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "SystemEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT,
    "level" TEXT NOT NULL DEFAULT 'ERROR',
    "source" TEXT NOT NULL,
    "code" TEXT,
    "message" TEXT NOT NULL,
    "detailsJson" TEXT,
    "resolvedAt" DATETIME,
    "resolvedByAdminId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SystemEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SystemEvent_resolvedByAdminId_fkey" FOREIGN KEY ("resolvedByAdminId") REFERENCES "PlatformAdmin" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");
CREATE INDEX "Plan_active_name_idx" ON "Plan"("active", "name");
CREATE UNIQUE INDEX "Subscription_businessId_key" ON "Subscription"("businessId");
CREATE INDEX "Subscription_planId_status_idx" ON "Subscription"("planId", "status");
CREATE INDEX "Subscription_status_endsAt_idx" ON "Subscription"("status", "endsAt");
CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");
CREATE INDEX "PlatformAdmin_active_email_idx" ON "PlatformAdmin"("active", "email");
CREATE INDEX "SupportSession_platformAdminId_status_expiresAt_idx" ON "SupportSession"("platformAdminId", "status", "expiresAt");
CREATE INDEX "SupportSession_businessId_startedAt_idx" ON "SupportSession"("businessId", "startedAt");
CREATE INDEX "PlatformAdminAuditLog_platformAdminId_createdAt_idx" ON "PlatformAdminAuditLog"("platformAdminId", "createdAt");
CREATE INDEX "PlatformAdminAuditLog_businessId_createdAt_idx" ON "PlatformAdminAuditLog"("businessId", "createdAt");
CREATE INDEX "PlatformAdminAuditLog_supportSessionId_createdAt_idx" ON "PlatformAdminAuditLog"("supportSessionId", "createdAt");
CREATE INDEX "SystemEvent_businessId_createdAt_idx" ON "SystemEvent"("businessId", "createdAt");
CREATE INDEX "SystemEvent_level_resolvedAt_createdAt_idx" ON "SystemEvent"("level", "resolvedAt", "createdAt");
CREATE INDEX "Business_status_createdAt_idx" ON "Business"("status", "createdAt");

INSERT OR IGNORE INTO "Plan" ("id", "code", "name", "description", "monthlyPrice", "currency", "featuresJson", "active", "createdAt", "updatedAt")
VALUES ('plan_free', 'FREE', 'Inicial', 'Plan de entrada para negocios nuevos', 0, 'COP', '["Ventas","Inventario","Catálogo"]', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "Subscription" ("id", "businessId", "planId", "status", "startsAt", "endsAt", "autoRenew", "createdAt", "updatedAt")
SELECT 'sub_' || "id", "id", 'plan_free', 'TRIAL', "createdAt", datetime("createdAt", '+30 days'), false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Business";
