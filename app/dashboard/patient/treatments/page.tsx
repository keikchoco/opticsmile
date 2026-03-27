import { getSessionOrRedirect } from "@/lib/auth";
import { treatmentsForPatient } from "@/lib/queries";

export default async function PatientTreatmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const treatments = await treatmentsForPatient(session.id);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Treatment History</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Treatments</h1>
      </section>

      <section className="space-y-3 md:hidden">
        {treatments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500 shadow-sm">
            No treatment records yet.
          </div>
        ) : null}
        {treatments.map((treatment) => (
          <article key={treatment.id} className="rounded-xl border border-[#e7eef8] bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">{new Date(treatment.appointment_date).toLocaleDateString()}</p>
            <p className="mt-2 font-medium text-slate-900">{treatment.service || "General Service"}</p>
            <p className="mt-1 text-sm text-slate-600">Diagnosis: {treatment.diagnosis || "-"}</p>
            <p className="mt-1 text-sm text-slate-600">Procedure: {treatment.procedure_name || "-"}</p>
            <p className="mt-1 text-sm text-slate-600">Notes: {treatment.notes || "-"}</p>
          </article>
        ))}
      </section>

      <div className="hidden overflow-x-auto rounded-xl border border-[#e7eef8] bg-white shadow-sm md:block">
        <table className="w-full min-w-190 text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-3">Date</th>
              <th className="px-3 py-3">Service</th>
              <th className="px-3 py-3">Diagnosis</th>
              <th className="px-3 py-3">Procedure</th>
              <th className="px-3 py-3">Notes</th>
            </tr>
          </thead>
          <tbody>
            {treatments.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                  No treatment records yet.
                </td>
              </tr>
            ) : null}
            {treatments.map((treatment) => (
              <tr key={treatment.id} className="border-t border-slate-100">
                <td className="px-3 py-3">{new Date(treatment.appointment_date).toLocaleDateString()}</td>
                <td className="px-3 py-3">{treatment.service || "-"}</td>
                <td className="px-3 py-3">{treatment.diagnosis || "-"}</td>
                <td className="px-3 py-3">{treatment.procedure_name || "-"}</td>
                <td className="px-3 py-3">{treatment.notes || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
