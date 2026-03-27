import { getSessionOrRedirect } from "@/lib/auth";
import DashboardShell from "@/components/dashboard/DashboardShell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionOrRedirect();

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
