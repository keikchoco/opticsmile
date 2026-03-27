import { getSessionOrRedirect } from "@/lib/auth";
import { branchesAll } from "@/lib/queries";
import AdminBranchesManager from "@/components/dashboard/AdminBranchesManager";

export default async function AdminBranchesPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const branches = await branchesAll();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Branches</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Manage branch locations, contact details, and clinic assignment points.
        </p>
      </header>

      <div className="rounded-2xl border border-[#e7eef8] bg-white p-4 shadow-sm sm:p-5">
        <AdminBranchesManager initialBranches={branches} />
      </div>
    </div>
  );
}
