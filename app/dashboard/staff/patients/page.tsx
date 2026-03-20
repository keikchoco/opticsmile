import { getSessionOrRedirect } from "@/lib/auth";
import { allPatients } from "@/lib/queries";

export default async function StaffPatientsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "staff" && session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const patients = await allPatients();

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">Patients</h1>
      <div className="overflow-x-auto rounded-xl bg-white shadow">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Phone</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => (
              <tr key={patient.id} className="border-t">
                <td className="p-3">{patient.name}</td>
                <td className="p-3">{patient.email}</td>
                <td className="p-3">{patient.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
