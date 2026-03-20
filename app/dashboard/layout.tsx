import { getSessionOrRedirect } from "@/lib/auth";
import Sidebar from "@/components/dashboard/Sidebar";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionOrRedirect();

  return (
    <div className="md:flex min-h-screen bg-[#f3f7fb]">
      <Sidebar user={user} />
      <main className="flex-1 p-6 md:p-10">{children}</main>
    </div>
  );
}
