import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForPatient } from "@/lib/queries";

export default async function PatientAppointmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const appointments = await appointmentsForPatient(session.id);

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">My Appointments</h1>
      <div className="rounded-xl bg-white shadow overflow-hidden">
        {appointments.map((appointment) => (
          <div key={appointment.id} className="p-4 border-b last:border-b-0 flex items-center justify-between">
            <div>
              <p className="font-medium">{appointment.dentist}</p>
              <p className="text-sm text-slate-500">{new Date(appointment.appointment_date).toLocaleString()}</p>
            </div>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-sm text-sky-900">{appointment.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
