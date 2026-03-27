import { getSessionOrRedirect } from "@/lib/auth";
import { payableAppointmentsForPatient, patientBalance, paymentsForPatient } from "@/lib/queries";
import { PatientBillingManager } from "@/components/dashboard/PatientBillingManager";
import {
  finalizeMayaIntentByReference,
  reconcileMayaPaymentForPatient,
  reconcilePendingMayaPaymentsForPatient,
} from "@/lib/payment-reconciliation";

type SearchParams = {
  payment?: string | string[];
  rrn?: string | string[];
  appointmentId?: string | string[];
};

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PatientBillingPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const resolvedParams = await (searchParams ?? Promise.resolve({} as SearchParams));
  const paymentValue = single(resolvedParams.payment);
  const rrnValue = single(resolvedParams.rrn);
  const appointmentIdValue = single(resolvedParams.appointmentId);

  try {
    await reconcilePendingMayaPaymentsForPatient(session.id, 5);
  } catch {
    // Keep billing page available even if background reconciliation fails.
  }

  if (paymentValue === "success") {
    try {
      await reconcileMayaPaymentForPatient(session.id, rrnValue);
    } catch {
      if (rrnValue) {
        try {
          await finalizeMayaIntentByReference(session.id, rrnValue);
        } catch {
          // Keep billing page available even if provider reconciliation is temporarily unavailable.
        }
      }
    }
  }

  const [payments, balance, payableAppointments] = await Promise.all([
    paymentsForPatient(session.id),
    patientBalance(session.id),
    payableAppointmentsForPatient(session.id),
  ]);

  return (
    <PatientBillingManager
      balance={balance}
      payments={payments}
      payableAppointments={payableAppointments}
      initialAppointmentId={appointmentIdValue ?? null}
      paymentResult={(() => {
        const value = paymentValue;
        if (value === "success" || value === "failure" || value === "cancelled") {
          return value;
        }
        return null;
      })()}
    />
  );
}
