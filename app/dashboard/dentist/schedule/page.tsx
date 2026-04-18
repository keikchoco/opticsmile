import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist } from "@/lib/queries";
import Link from "next/link";
import DentistScheduleManager from "@/components/dashboard/DentistScheduleManager";

type Appointment = {
  id: string;
  patient: string | null;
  patient_id?: string | null;
  dentist_id?: string | null;
  branch_id?: string | null;
  appointment_date: string;
  created_at: string;
  status: string;
  branch: string | null;
};

export default async function DentistSchedulePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const rows = (await appointmentsForDentist(session.id)) as Appointment[];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        <Link
          href="/dashboard/dentist/schedule"
          className="rounded-md bg-[#eff5ff] px-3 py-2 text-sm font-semibold text-[#1a73e8]"
        >
          My Schedule
        </Link>
        <Link
          href="/dashboard/dentist/availability"
          className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          Availability
        </Link>
      </div>

      <DentistScheduleManager initialRows={rows} />
    </div>
  );
}
