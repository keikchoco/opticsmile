import { getSessionOrRedirect } from "@/lib/auth";
import DentistProfilesManager from "@/components/dashboard/DentistProfilesManager";

export default async function StaffDentistProfilesPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "staff") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Dentist Biographies</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Manage biographies for dentists assigned to your branch.
        </p>
      </header>

      <div className="rounded-2xl border border-[#e7eef8] bg-white p-4 shadow-sm sm:p-5">
        <DentistProfilesManager mode="staff" />
      </div>
    </div>
  );
}
