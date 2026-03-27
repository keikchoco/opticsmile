import { getSessionOrRedirect } from "@/lib/auth";
import { branchesAll } from "@/lib/queries";
import AdminServicesManager from "@/components/dashboard/AdminServicesManager";

export default async function AdminServicesPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const branches = await branchesAll();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Services</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Configure service offerings, pricing, and branch-specific availability.
        </p>
      </header>

      <div className="rounded-2xl border border-[#e7eef8] bg-white p-4 shadow-sm sm:p-5">
        <AdminServicesManager branches={branches} />
      </div>
    </div>
  );
}
