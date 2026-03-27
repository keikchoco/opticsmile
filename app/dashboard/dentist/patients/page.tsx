import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist } from "@/lib/queries";

type DentistAppointmentRow = {
  patient?: string | null;
};

export default async function DentistPatientsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const appointments = (await appointmentsForDentist(session.id)) as DentistAppointmentRow[];

  const patients = Array.from(
    new Set(
      appointments
        .map((row) => String(row.patient ?? "").trim())
        .filter((name) => name.length > 0),
    ),
  ).sort((a, b) => a.localeCompare(b));

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Patients</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Patients who have appointments assigned to you.</p>
      </header>

      {patients.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          No patients assigned yet.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {patients.map((patient) => (
            <article key={patient} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="font-medium text-slate-900">{patient}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
