import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { dentistAvailabilityRows } from "@/lib/queries";
import DentistAvailabilityManager from "@/components/dashboard/DentistAvailabilityManager";

export default async function DentistAvailabilityPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const dentists = await dentistAvailabilityRows({ dentistId: session.id });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        <Link
          href="/dashboard/dentist/schedule"
          className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          My Schedule
        </Link>
        <Link
          href="/dashboard/dentist/availability"
          className="rounded-md bg-[#eff5ff] px-3 py-2 text-sm font-semibold text-[#1a73e8]"
        >
          Availability
        </Link>
      </div>

      <section className="space-y-3 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <header>
          <h1 className="text-2xl font-semibold text-[#123e70]">My Availability</h1>
          <p className="mt-1 text-sm text-[#5f7492]">
            Set your working days and time windows used for appointment slot generation.
          </p>
        </header>
        <DentistAvailabilityManager dentists={dentists} restrictedDentistId={session.id} twoColumnCalendar />
      </section>
    </div>
  );
}
