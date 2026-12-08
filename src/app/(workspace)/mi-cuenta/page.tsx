import { CredentialsSettings } from "@/components/CredentialsSettings";
import { requireSession } from "@/lib/auth";
export default async function AccountPage(){await requireSession();return <><h1>Mi cuenta</h1><CredentialsSettings/></>;}
