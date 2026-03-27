import { getSessionOrRedirect } from "@/lib/auth";
import { patientsForBranch } from "@/lib/queries";

export default async function StaffPatientsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "staff") {
    return <p className="text-red-600">Forbidden</p>;
  }

  if (!session.branchId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <h1 className="text-xl font-semibold">No Branch Assigned</h1>
        <p className="mt-2 text-sm">Ask an administrator to assign your staff account to a branch.</p>
      </div>
    );
  }

  const patients = await patientsForBranch(session.branchId);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Branch Directory</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Patients</h1>
        <p className="mt-1 text-sm text-[#607794]">Showing only patients connected to appointments in your branch.</p>
      </section>

      <section className="space-y-3 md:hidden">
        {patients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
            No patients found for your branch.
          </div>
        ) : null}
        {patients.map((patient) => (
          <article key={patient.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-base font-semibold text-slate-900">{patient.name || "Unknown"}</p>
            <p className="mt-1 break-all text-sm text-slate-600">{patient.email || "-"}</p>
            <p className="mt-1 text-sm text-slate-600">{patient.phone || "-"}</p>
          </article>
        ))}
      </section>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full min-w-160 text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-3">Name</th>
              <th className="px-3 py-3">Email</th>
              <th className="px-3 py-3">Phone</th>
            </tr>
          </thead>
          <tbody>
            {patients.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-center text-slate-500" colSpan={3}>
                  No patients found for your branch.
                </td>
              </tr>
            ) : null}
            {patients.map((patient) => (
              <tr key={patient.id} className="border-t border-slate-100">
                <td className="px-3 py-3 font-medium text-slate-900">{patient.name}</td>
                <td className="px-3 py-3 text-slate-600">{patient.email || "-"}</td>
                <td className="px-3 py-3 text-slate-600">{patient.phone || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
