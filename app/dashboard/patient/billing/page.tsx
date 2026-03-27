import { getSessionOrRedirect } from "@/lib/auth";
import { patientBalance, paymentsForPatient } from "@/lib/queries";

export default async function PatientBillingPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const [payments, balance] = await Promise.all([
    paymentsForPatient(session.id),
    patientBalance(session.id),
  ]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Billing</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Billing</h1>
        <p className="mt-1 text-sm text-[#607794]">Current balance: PHP {balance.toFixed(2)}</p>
      </section>

      <section className="rounded-xl border border-[#e7eef8] bg-white shadow-sm overflow-hidden">
        {payments.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No billing records yet.</div>
        ) : null}
        {payments.map((payment) => (
          <div key={payment.id} className="flex items-center justify-between border-b border-slate-100 p-4 last:border-b-0">
            <p className="text-sm text-slate-700">Appointment #{payment.appointment_id}</p>
            <p className="text-sm font-medium text-slate-900">PHP {Number(payment.amount).toFixed(2)} - {payment.status}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
