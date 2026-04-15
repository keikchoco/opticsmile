import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { dentistAvailabilityRows } from "@/lib/queries";
import DentistAvailabilityManager from "@/components/dashboard/DentistAvailabilityManager";

export default async function StaffDentistAvailabilityPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "staff") {
    return <p className="text-red-600">Forbidden</p>;
  }

  if (!session.branchId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <h1 className="text-xl font-semibold">Staff Account Not Assigned To A Branch</h1>
        <p className="mt-2 text-sm">Ask an administrator to assign your account to a branch first.</p>
      </div>
    );
  }

  const dentists = await dentistAvailabilityRows({ branchId: session.branchId });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        <Link
          href="/dashboard/staff/appointments"
          className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          Appointments
        </Link>
        <Link
          href="/dashboard/staff/patients"
          className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          Patients
        </Link>
        <Link
          href="/dashboard/staff/availability"
          className="rounded-md bg-[#eff5ff] px-3 py-2 text-sm font-semibold text-[#1a73e8]"
        >
          Dentist Availability
        </Link>
      </div>

      <section className="space-y-3 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <header>
          <h1 className="text-2xl font-semibold text-[#123e70]">Dentist Availability</h1>
          <p className="mt-1 text-sm text-[#5f7492]">
            Edit availability for dentists assigned to your branch.
          </p>
        </header>
        <DentistAvailabilityManager dentists={dentists} allowBranchFilter={false} twoColumnCalendar />
      </section>
    </div>
  );
}
