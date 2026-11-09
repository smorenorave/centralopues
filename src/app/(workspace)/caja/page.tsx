import {redirect} from 'next/navigation';
import {requireSession} from '@/lib/auth';
import {CashClosing} from '@/components/CashClosing';
export default async function Page(){const s=await requireSession();if(s.role!=='ADMIN')redirect('/dashboard');return <CashClosing/>;}
