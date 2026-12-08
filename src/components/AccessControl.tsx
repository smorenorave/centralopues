"use client";
import { can } from "@/lib/access-policy";
import { useBusinessPreferences } from "./BusinessPreferences";
export function AccessControl({permission,children}:{permission:string;children:React.ReactNode}) {
 const access=useBusinessPreferences();
 return (permission==="ADMIN"?access.role==="ADMIN":can(access,permission))?<>{children}</>:null;
}
