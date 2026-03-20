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
    <div>
      <h1 className="text-2xl font-semibold mb-2">Billing</h1>
      <p className="mb-4 text-slate-700">Current balance: PHP {balance.toFixed(2)}</p>
      <div className="rounded-xl bg-white shadow overflow-hidden">
        {payments.map((payment) => (
          <div key={payment.id} className="p-4 border-b last:border-b-0 flex items-center justify-between">
            <p>Appointment #{payment.appointment_id}</p>
            <p className="text-sm">PHP {Number(payment.amount).toFixed(2)} - {payment.status}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
