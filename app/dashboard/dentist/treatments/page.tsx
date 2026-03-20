import { getSessionOrRedirect } from "@/lib/auth";
import { treatmentsForDentist } from "@/lib/queries";

type DentistTreatmentRow = {
  id: string;
  patient?: string | null;
  diagnosis?: string | null;
  procedure_name?: string | null;
};

export default async function DentistTreatmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const rows = (await treatmentsForDentist(session.id)) as DentistTreatmentRow[];

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">My Treatments</h1>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="rounded-xl bg-white p-4 shadow">
            <p className="font-medium">{row.patient ?? "Unknown patient"}</p>
            <p>Diagnosis: {row.diagnosis ?? "-"}</p>
            <p>Procedure: {row.procedure_name ?? "-"}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
