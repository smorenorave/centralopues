import { createHash } from "node:crypto";
import { db } from "./db";
import { AppError } from "./app-error";
export async function consumeLoginAttempt(email:string) {
 const id=createHash("sha256").update(`login:${email.trim().toLowerCase()}`).digest("hex");
 const allowed=await db.$transaction(async tx=>{
  await tx.loginRateLimit.upsert({where:{id},create:{id,attempts:0},update:{attempts:{increment:0}}});
  await tx.$queryRaw`SELECT id FROM LoginRateLimit WHERE id = ${id} FOR UPDATE`;
  const row=await tx.loginRateLimit.findUniqueOrThrow({where:{id}}),expired=Date.now()-row.windowStart.getTime()>15*60_000;
  if(!expired&&row.attempts>=10) return false;
  await tx.loginRateLimit.update({where:{id},data:expired?{attempts:1,windowStart:new Date()}:{attempts:{increment:1}}});return true;
 });
 if(!allowed) throw new AppError("Demasiados intentos. Intenta de nuevo en 15 minutos.",429,"LOGIN_RATE_LIMIT");
 return id;
}
