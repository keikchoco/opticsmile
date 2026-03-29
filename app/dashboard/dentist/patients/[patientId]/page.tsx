import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist, treatmentsForDentist } from "@/lib/queries";
import DentistPatientHistoryManager from "@/components/dashboard/DentistPatientHistoryManager";

type DentistAppointmentRow = {
  id: string;
  patient?: string | null;
  patient_id?: string | null;
  appointment_date?: string;
  status?: string;
  branch?: string | null;
  booking_for_name?: string;
};

type DentistTreatmentRow = {
  id: string;
  patient?: string;
  patient_id?: string | null;
  booking_for_name?: string;
  appointment_date?: string;
  service?: string;
  diagnosis?: string;
  procedure_name?: string;
};

export default async function DentistPatientHistoryPage(
  { params }: { params: Promise<{ patientId: string }> },
) {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const { patientId } = await params;
  const normalizedPatientId = String(patientId ?? "").trim();

  const [appointments, treatments] = await Promise.all([
    appointmentsForDentist(session.id) as Promise<DentistAppointmentRow[]>,
    treatmentsForDentist(session.id) as Promise<DentistTreatmentRow[]>,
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
        <Link href="/dashboard/dentist/patients" className="text-sm text-[#1a73e8] hover:underline">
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
      backHref="/dashboard/dentist/patients"
      generalNoteEndpoint={`/api/dentist/patients/${normalizedPatientId}/note`}
    />
  );
}
