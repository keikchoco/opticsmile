import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist, treatmentsForDentist } from "@/lib/queries";
import DentistPatientsTable from "@/components/dashboard/DentistPatientsTable";

type DentistAppointmentRow = {
  id: string;
  patient?: string | null;
  patient_id?: string | null;
  appointment_date?: string;
  status?: string;
  branch?: string | null;
};

type DentistTreatmentRow = {
  id: string;
  patient?: string;
  patient_id?: string | null;
  appointment_date?: string;
};

export default async function DentistPatientsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const [appointments, treatments] = await Promise.all([
    appointmentsForDentist(session.id) as Promise<DentistAppointmentRow[]>,
    treatmentsForDentist(session.id) as Promise<DentistTreatmentRow[]>,
  ]);

  const patientMap = new Map<string, {
    patientId: string | null;
    name: string;
    appointmentCount: number;
    treatmentCount: number;
    lastAppointmentDate: string | null;
    lastTreatmentDate: string | null;
  }>();

  for (const row of appointments) {
    const name = String(row.patient ?? "").trim();
    if (!name) {
      continue;
    }

    const key = row.patient_id || name.toLowerCase();
    const current = patientMap.get(key) ?? {
      patientId: row.patient_id ?? null,
      name,
      appointmentCount: 0,
      treatmentCount: 0,
      lastAppointmentDate: null,
      lastTreatmentDate: null,
    };

    current.appointmentCount += 1;
    if (!current.lastAppointmentDate || new Date(row.appointment_date ?? "").getTime() > new Date(current.lastAppointmentDate).getTime()) {
      current.lastAppointmentDate = row.appointment_date ?? null;
    }
    patientMap.set(key, current);
  }

  for (const row of treatments) {
    const name = String(row.patient ?? "").trim();
    if (!name) {
      continue;
    }

    const key = row.patient_id || name.toLowerCase();
    const current = patientMap.get(key) ?? {
      patientId: row.patient_id ?? null,
      name,
      appointmentCount: 0,
      treatmentCount: 0,
      lastAppointmentDate: null,
      lastTreatmentDate: null,
    };

    current.treatmentCount += 1;
    if (!current.lastTreatmentDate || new Date(row.appointment_date ?? "").getTime() > new Date(current.lastTreatmentDate).getTime()) {
      current.lastTreatmentDate = row.appointment_date ?? null;
    }
    patientMap.set(key, current);
  }

  const patients = Array.from(patientMap.values())
    .filter((patient) => Boolean(patient.patientId))
    .map((patient) => ({
      ...patient,
      patientId: String(patient.patientId),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Patients</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Browse all previous patients under your care, then open full history per patient.</p>
      </header>

      {patients.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          No patients assigned yet.
        </div>
      ) : (
        <DentistPatientsTable rows={patients} />
      )}
    </div>
  );
}
