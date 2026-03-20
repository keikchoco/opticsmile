import { getSessionOrRedirect } from "@/lib/auth";
import { branchesAll } from "@/lib/queries";

export default async function AdminBranchesPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const branches = await branchesAll();

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">Branches</h1>
      <div className="rounded-xl bg-white shadow p-4 space-y-2 max-w-xl">
        {branches.map((branch) => (
          <div key={branch.id} className="border-b pb-2 last:border-b-0">
            {branch.name}
          </div>
        ))}
      </div>
    </div>
  );
}
