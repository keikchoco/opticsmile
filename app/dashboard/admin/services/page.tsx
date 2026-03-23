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
    <div>
      <h1 className="text-2xl font-semibold mb-4">Services</h1>
      <AdminServicesManager branches={branches} />
    </div>
  );
}
