import { PrismaClient, Prisma } from "@/generated/prisma-client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaSchema?: string };
// Hot reload must not reuse a client generated before a schema migration.
const schema = JSON.stringify(Prisma.dmmf.datamodel.models.map(model => [model.name, model.fields.map(field => [field.name, field.type])]));
const reusable = globalForPrisma.prismaSchema === schema ? globalForPrisma.prisma : undefined;
if (globalForPrisma.prisma && !reusable) void globalForPrisma.prisma.$disconnect().catch(() => {});

export const db = reusable ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") { globalForPrisma.prisma = db; globalForPrisma.prismaSchema = schema; }
