import { requirePageAccess } from "@/lib/authorization";
import {redirect} from 'next/navigation';
import {requireSession} from '@/lib/auth';
import {CashClosing} from '@/components/CashClosing';
export default async function Page(){ await requirePageAccess("/caja"); const s=await requireSession();if(s.role!=='ADMIN')redirect('/dashboard');return <CashClosing/>;}
