import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { homePath } from "@/lib/access-policy";

export default async function Home() {const session=await requireSession().catch(()=>null);redirect(session?homePath(session):"/login");}
