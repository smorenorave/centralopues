import { PrismaClient, Prisma } from "@/generated/prisma-client";
import { requestAccess, validateTransactionAccess } from "./request-access-context";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaSchema?: string };
// Hot reload must not reuse a client generated before a schema migration.
const schema = JSON.stringify(Prisma.dmmf.datamodel.models.map(model => [model.name, model.fields.map(field => [field.name, field.type])]));
const reusable = globalForPrisma.prismaSchema === schema ? globalForPrisma.prisma : undefined;
if (globalForPrisma.prisma && !reusable) void globalForPrisma.prisma.$disconnect().catch(() => {});

const client = reusable ?? new PrismaClient();
export const db = new Proxy(client, {
  get(target, property) {
    if(property === "$transaction") return (operation: unknown, options?: unknown) => {
      const context=requestAccess.getStore();
      if(context?.write && typeof operation === "function") {
        return target.$transaction(async tx=>{await validateTransactionAccess(tx,context);return operation(tx);},options as {maxWait?:number;timeout?:number;isolationLevel?:Prisma.TransactionIsolationLevel});
      }
      return Reflect.apply(target.$transaction,target,[operation,options]);
    };
    const value=Reflect.get(target,property);
    return typeof value==="function"?value.bind(target):value;
  },
});

if (process.env.NODE_ENV !== "production") { globalForPrisma.prisma = client; globalForPrisma.prismaSchema = schema; }
