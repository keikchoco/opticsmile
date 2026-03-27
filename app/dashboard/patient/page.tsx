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
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#cfe4ff] bg-[radial-gradient(circle_at_15%_20%,#ffffff_0%,#eaf4ff_55%,#d8eaff_100%)] p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#2f5f95]">Patient Dashboard</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#123e70] sm:text-4xl">Welcome, {session.name}</h1>
        <p className="mt-2 text-sm text-[#4b6f94] sm:text-base">Track your appointments, treatment progress, and account balance.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Upcoming</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">{upcoming}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Completed</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">{completed}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Balance</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">PHP {balance.toFixed(2)}</p>
        </article>
        </section>
      </div>
  );
}
