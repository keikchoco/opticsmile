import { redirect } from "next/navigation";
import { getSessionOrRedirect } from "@/lib/auth";

export default async function DashboardIndexPage() {
  const session = await getSessionOrRedirect();
  redirect(`/dashboard/${session.role}`);
}
