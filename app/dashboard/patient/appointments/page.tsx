import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForPatient } from "@/lib/queries";

export default async function PatientAppointmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const appointments = await appointmentsForPatient(session.id);

  const statusClass = (status: string) => {
    if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
    if (status === "completed") return "bg-blue-100 text-blue-700";
    if (status === "cancelled") return "bg-rose-100 text-rose-700";
    return "bg-amber-100 text-amber-700";
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Appointments</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Appointments</h1>
      </section>

      <section className="space-y-3">
        {appointments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500 shadow-sm">
            No appointments yet.
          </div>
        ) : null}
        {appointments.map((appointment) => (
          <article key={appointment.id} className="rounded-xl border border-[#e7eef8] bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{appointment.dentist ?? "Unassigned Dentist"}</p>
                <p className="mt-1 text-sm text-slate-500">{new Date(appointment.appointment_date).toLocaleString()}</p>
                <p className="mt-1 text-xs text-slate-500">{appointment.branch ?? "Unknown Branch"}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${statusClass(appointment.status)}`}>
                {appointment.status}
              </span>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
