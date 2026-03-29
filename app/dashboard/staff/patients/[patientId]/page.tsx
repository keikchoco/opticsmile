import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForBranch, treatmentsForBranch } from "@/lib/queries";
import DentistPatientHistoryManager from "@/components/dashboard/DentistPatientHistoryManager";

type StaffAppointmentRow = {
  id: string;
  patient?: string | null;
  patient_id?: string | null;
  appointment_date?: string;
  status?: string;
  booking_for_name?: string;
  dentist_note?: string;
};

type StaffTreatmentRow = {
  id: string;
  patient?: string;
  patient_id?: string | null;
  booking_for_name?: string;
  appointment_date?: string;
  service?: string;
  diagnosis?: string;
  procedure_name?: string;
};

export default async function StaffPatientHistoryPage(
  { params }: { params: Promise<{ patientId: string }> },
) {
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

  const { patientId } = await params;
  const normalizedPatientId = String(patientId ?? "").trim();

  const [appointments, treatments] = await Promise.all([
    appointmentsForBranch(session.branchId) as Promise<StaffAppointmentRow[]>,
    treatmentsForBranch(session.branchId) as Promise<StaffTreatmentRow[]>,
  ]);

  const patientAppointments = appointments
    .filter((row) => row.patient_id === normalizedPatientId)
    .sort((a, b) => new Date(b.appointment_date ?? "").getTime() - new Date(a.appointment_date ?? "").getTime());

  const patientTreatments = treatments
    .filter((row) => row.patient_id === normalizedPatientId)
    .sort((a, b) => new Date(b.appointment_date ?? "").getTime() - new Date(a.appointment_date ?? "").getTime());

  const patientName =
    patientAppointments[0]?.patient
    || patientTreatments[0]?.patient
    || "Unknown Patient";

  if (patientAppointments.length === 0 && patientTreatments.length === 0) {
    return (
      <div className="space-y-4">
        <Link href="/dashboard/staff/patients" className="text-sm text-[#1a73e8] hover:underline">
          Back to Patients
        </Link>
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          No patient history found.
        </div>
      </div>
    );
  }

  return (
    <DentistPatientHistoryManager
      patientId={normalizedPatientId}
      patientName={patientName}
      initialAppointments={patientAppointments}
      initialTreatments={patientTreatments}
      initialGeneralNote=""
      backHref="/dashboard/staff/patients"
      generalNoteEndpoint={`/api/staff/patients/${normalizedPatientId}/note`}
    />
  );
}
