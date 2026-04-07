import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import ReceiptPrintButton from "./ReceiptPrintButton";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateTime(value: unknown) {
  const asString = String(value ?? "").trim();
  if (!asString) {
    return "-";
  }

  const parsed = new Date(asString);
  if (Number.isNaN(parsed.getTime())) {
    return asString;
  }

  return parsed.toLocaleString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDateOnly(value: unknown) {
  const asString = String(value ?? "").trim();
  if (!asString) {
    return "-";
  }

  const parsed = new Date(asString);
  if (Number.isNaN(parsed.getTime())) {
    return asString;
  }

  return parsed.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function statusLabel(value: unknown) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) {
    return "Unknown";
  }

  if (normalized === "paid" || normalized === "success" || normalized === "succeeded") {
    return "Paid";
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export default async function PaymentReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ paymentId: string }>;
  searchParams?: Promise<{ embedded?: string | string[] }>;
}) {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient" && session.role !== "staff" && session.role !== "admin") {
    return <p className="p-6 text-red-600">Forbidden</p>;
  }

  const resolvedParams = await params;
  const resolvedSearchParams = (await (searchParams ?? Promise.resolve({}))) as { embedded?: string | string[] };
  const embeddedRaw = Array.isArray(resolvedSearchParams.embedded)
    ? resolvedSearchParams.embedded[0]
    : resolvedSearchParams.embedded;
  const isEmbedded = String(embeddedRaw ?? "").trim() === "1";

  if (!ObjectId.isValid(resolvedParams.paymentId)) {
    notFound();
  }

  const db = await getDb();
  const paymentId = new ObjectId(resolvedParams.paymentId);

  const payment = await db.collection("payments").findOne(
    { _id: paymentId },
    {
      projection: {
        _id: 1,
        appointment_id: 1,
        patient_id: 1,
        amount: 1,
        status: 1,
        provider: 1,
        provider_reference: 1,
        request_reference_number: 1,
        discount_amount: 1,
        discount_reason: 1,
        note: 1,
        created_at: 1,
        paid_at: 1,
      },
    },
  ) as {
    _id: ObjectId;
    appointment_id?: unknown;
    patient_id?: unknown;
    amount?: unknown;
    status?: unknown;
    provider?: unknown;
    provider_reference?: unknown;
    request_reference_number?: unknown;
    discount_amount?: unknown;
    discount_reason?: unknown;
    note?: unknown;
    created_at?: unknown;
    paid_at?: unknown;
  } | null;

  if (!payment) {
    notFound();
  }

  const appointmentId = payment.appointment_id instanceof ObjectId ? payment.appointment_id : null;
  const directPatientId = payment.patient_id instanceof ObjectId ? payment.patient_id : null;

  const appointment = appointmentId
    ? await db.collection("appointments").findOne(
        { _id: appointmentId },
        {
          projection: {
            _id: 1,
            appointment_date: 1,
            booking_for_name: 1,
            patient_id: 1,
            branch_id: 1,
            service_id: 1,
          },
        },
      )
    : null;

  const appointmentPatientId = appointment?.patient_id instanceof ObjectId ? appointment.patient_id : null;
  const patientId = directPatientId ?? appointmentPatientId;

  const branchId = appointment?.branch_id instanceof ObjectId ? appointment.branch_id : null;
  const serviceId = appointment?.service_id instanceof ObjectId ? appointment.service_id : null;

  if (session.role === "patient") {
    if (!patientId || patientId.toHexString() !== session.id) {
      return <p className="p-6 text-red-600">Forbidden</p>;
    }
  }

  if (session.role === "staff") {
    if (!session.branchId || !branchId || branchId.toHexString() !== session.branchId) {
      return <p className="p-6 text-red-600">Forbidden</p>;
    }
  }

  const [patient, branch, service] = await Promise.all([
    patientId
      ? db.collection("users").findOne({ _id: patientId }, { projection: { name: 1, email: 1 } })
      : Promise.resolve(null),
    branchId
      ? db.collection("branches").findOne({ _id: branchId }, { projection: { name: 1, address: 1 } })
      : Promise.resolve(null),
    serviceId
      ? db.collection("services").findOne({ _id: serviceId }, { projection: { name: 1 } })
      : Promise.resolve(null),
  ]);

  const amount = Number(payment.amount ?? 0);
  const discountAmount = Number(payment.discount_amount ?? 0);
  const provider = String(payment.provider ?? "unknown").trim() || "unknown";

  return (
    <main className={`mx-auto max-w-3xl space-y-4 ${isEmbedded ? "p-3 sm:p-4" : "p-4 sm:p-8"} print:max-w-none print:p-0`}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {isEmbedded ? <span /> : (
          <Link
            href={session.role === "patient" ? "/dashboard/patient/billing" : session.role === "staff" ? "/dashboard/staff/reports/revenue" : "/dashboard/admin/reports/revenue"}
            className="text-sm font-medium text-[#1a73e8] underline-offset-2 hover:underline"
          >
            Back
          </Link>
        )}
        <ReceiptPrintButton />
      </div>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-6 shadow-sm print:rounded-none print:border-none print:p-0 print:shadow-none">
        <header className="border-b border-[#e7eef8] pb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5178a2]">OpticSmile</p>
          <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Payment Receipt</h1>
          <p className="mt-1 text-sm text-[#607794]">Receipt No. {payment._id.toHexString()}</p>
        </header>

        <div className="mt-5 grid gap-4 text-sm text-[#3c5675] sm:grid-cols-2">
          <p>Issued At: <span className="font-medium text-[#123e70]">{formatDateTime(payment.created_at || payment.paid_at)}</span></p>
          <p>Status: <span className="font-medium text-[#123e70]">{statusLabel(payment.status)}</span></p>
          <p>Payment Date: <span className="font-medium text-[#123e70]">{formatDateTime(payment.paid_at || payment.created_at)}</span></p>
          <p>Provider: <span className="font-medium capitalize text-[#123e70]">{provider}</span></p>
          <p>Provider Ref: <span className="font-medium text-[#123e70]">{String(payment.provider_reference ?? "-") || "-"}</span></p>
          <p>Reference No: <span className="font-medium text-[#123e70]">{String(payment.request_reference_number ?? "-") || "-"}</span></p>
        </div>

        <div className="mt-6 rounded-xl border border-[#e6eef9] bg-[#f9fbff] p-4">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[#4f7298]">Payer And Appointment</h2>
          <div className="mt-3 grid gap-2 text-sm text-[#3c5675] sm:grid-cols-2">
            <p>Patient: <span className="font-medium text-[#123e70]">{String(patient?.name ?? appointment?.booking_for_name ?? "Unknown")}</span></p>
            <p>Email: <span className="font-medium text-[#123e70]">{String(patient?.email ?? "-")}</span></p>
            <p>Booked For: <span className="font-medium text-[#123e70]">{String(appointment?.booking_for_name ?? "Self")}</span></p>
            <p>Appointment Date: <span className="font-medium text-[#123e70]">{formatDateOnly(appointment?.appointment_date)}</span></p>
            <p>Service: <span className="font-medium text-[#123e70]">{String(service?.name ?? "Dental Service")}</span></p>
            <p>Branch: <span className="font-medium text-[#123e70]">{String(branch?.name ?? "-")}</span></p>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-[#e7eef8]">
          <table className="w-full text-sm">
            <thead className="bg-[#f4f8ff] text-left text-[#4f7298]">
              <tr>
                <th className="px-4 py-2 font-semibold">Description</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="text-[#28496f]">
              <tr className="border-t border-[#e7eef8]">
                <td className="px-4 py-2">Payment Amount</td>
                <td className="px-4 py-2 text-right">{formatCurrency(amount)}</td>
              </tr>
              <tr className="border-t border-[#e7eef8]">
                <td className="px-4 py-2">Discount</td>
                <td className="px-4 py-2 text-right">{discountAmount > 0 ? `- ${formatCurrency(discountAmount)}` : "-"}</td>
              </tr>
              <tr className="border-t border-[#d7e4f6] bg-[#f7fbff]">
                <td className="px-4 py-2 font-semibold">Total</td>
                <td className="px-4 py-2 text-right font-semibold">{formatCurrency(amount)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-5 space-y-3 text-sm text-[#536b87]">
          <p>
            Discount Note: <span className="text-[#2f4f74]">{String(payment.discount_reason ?? "-") || "-"}</span>
          </p>
          <p>
            Additional Note: <span className="text-[#2f4f74]">{String(payment.note ?? "-") || "-"}</span>
          </p>
        </div>
      </section>
    </main>
  );
}
