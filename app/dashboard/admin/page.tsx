import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";

export default async function AdminHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold mb-6">Admin Dashboard</h1>
      <div className="space-y-3 max-w-lg">
        <Link href="/dashboard/admin/users" className="block rounded-lg bg-[#39566d] p-4 text-white">Manage Users</Link>
        <Link href="/dashboard/admin/branches" className="block rounded-lg bg-[#3b805d] p-4 text-white">Branches</Link>
        <Link href="/dashboard/admin/services" className="block rounded-lg bg-[#2b6c93] p-4 text-white">Services</Link>
      </div>
    </div>
  );
}
