import { redirect } from "next/navigation";
import { accountsPublicUrl } from "@/lib/accounts";

/** Accounts are made on Serika Accounts; SerikaCloud has no sign-up of its own. */
export default function RegisterPage() {
  redirect(`${accountsPublicUrl()}/register`);
}
