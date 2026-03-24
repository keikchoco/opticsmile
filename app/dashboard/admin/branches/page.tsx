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
    <div>
      <h1 className="text-2xl font-semibold mb-4">Branches</h1>
      <AdminBranchesManager initialBranches={branches} />
    </div>
  );
}
