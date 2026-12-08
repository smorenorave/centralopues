import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { cookies } from "next/headers";
import { readSessionToken } from "@/lib/session-token";
import { db } from "@/lib/db";
import { checkOrigin } from "@/lib/authorization";
import { apiError } from "@/lib/errors";

export async function POST(request:Request) {
  try { checkOrigin(request);
  const session=await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if(session?.sessionId) await db.userSession.updateMany({where:{id:session.sessionId,userId:session.userId,businessId:session.businessId},data:{revokedAt:new Date()}});
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
  return response;
  } catch(error) {return apiError(error);}
}
