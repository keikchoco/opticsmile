import { getSessionOrRedirect } from "@/lib/auth";
import { payableAppointmentsForPatient, patientBalance, paymentsForPatient } from "@/lib/queries";
import { PatientBillingManager } from "@/components/dashboard/PatientBillingManager";
import {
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

function shouldDebugPayments() {
  return String(process.env.PAYMENT_DEBUG_LOGS ?? "").trim().toLowerCase() === "true";
}

function debugId(value: unknown) {
  const input = String(value ?? "").trim();
  if (!input) return "-";
  if (input.length <= 12) return input;
  return `${input.slice(0, 6)}...${input.slice(-6)}`;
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

  if (shouldDebugPayments()) {
    console.info("[payment-debug][billing-page] request", {
      patientId: debugId(session.id),
      payment: paymentValue ?? null,
      rrn: debugId(rrnValue),
      appointmentId: debugId(appointmentIdValue),
    });
  }

  try {
    await reconcilePendingMayaPaymentsForPatient(session.id, 5);
  } catch {
    // Keep billing page available even if background reconciliation fails.
  }

  if (paymentValue === "success") {
    try {
      await reconcileMayaPaymentForPatient(session.id, rrnValue);
    } catch {
      // Keep billing page available even if provider reconciliation is temporarily unavailable.
    }
  } else if (shouldDebugPayments()) {
    console.info("[payment-debug][billing-page] skipping success-specific reconcile", {
      payment: paymentValue ?? null,
      rrn: debugId(rrnValue),
    });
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
