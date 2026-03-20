import { getSessionOrRedirect } from "@/lib/auth";
import { countCompleted, countUpcoming, patientBalance } from "@/lib/queries";

export default async function PatientHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const [upcoming, completed, balance] = await Promise.all([
    countUpcoming(session.id),
    countCompleted(session.id),
    patientBalance(session.id),
  ]);

  return (
    <div>
      <h1 className="text-3xl font-semibold mb-6">Welcome, {session.name}</h1>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm text-slate-500">Upcoming</p>
          <p className="text-3xl font-semibold">{upcoming}</p>
        </div>
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm text-slate-500">Completed</p>
          <p className="text-3xl font-semibold">{completed}</p>
        </div>
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm text-slate-500">Balance</p>
          <p className="text-3xl font-semibold">PHP {balance.toFixed(2)}</p>
        </div>
      </div>
    </div>
  );
}
