import { getSessionOrRedirect } from "@/lib/auth";
import { treatmentsForPatient } from "@/lib/queries";

export default async function PatientTreatmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const treatments = await treatmentsForPatient(session.id);

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">My Treatments</h1>
      <div className="overflow-x-auto rounded-xl bg-white shadow">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Service</th>
              <th className="p-3">Diagnosis</th>
              <th className="p-3">Procedure</th>
              <th className="p-3">Notes</th>
            </tr>
          </thead>
          <tbody>
            {treatments.map((treatment) => (
              <tr key={treatment.id} className="border-t">
                <td className="p-3">{new Date(treatment.appointment_date).toLocaleDateString()}</td>
                <td className="p-3">{treatment.service}</td>
                <td className="p-3">{treatment.diagnosis}</td>
                <td className="p-3">{treatment.procedure_name}</td>
                <td className="p-3">{treatment.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
