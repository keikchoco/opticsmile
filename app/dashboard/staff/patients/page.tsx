import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForBranch, treatmentsForBranch } from "@/lib/queries";
import DentistPatientsTable from "@/components/dashboard/DentistPatientsTable";

type StaffAppointmentRow = {
  patient?: string | null;
  patient_id?: string | null;
  appointment_date?: string;
};

type StaffTreatmentRow = {
  patient?: string | null;
  patient_id?: string | null;
  appointment_date?: string;
};

export default async function StaffPatientsPage() {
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

  const [appointments, treatments] = await Promise.all([
    appointmentsForBranch(session.branchId) as Promise<StaffAppointmentRow[]>,
    treatmentsForBranch(session.branchId) as Promise<StaffTreatmentRow[]>,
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
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Branch Directory</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Patients</h1>
        <p className="mt-1 text-sm text-[#607794]">Showing only patients connected to appointments in your branch.</p>
      </section>

      {patients.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          No patients assigned yet.
        </div>
      ) : (
        <DentistPatientsTable rows={patients} historyBasePath="/dashboard/staff/patients" />
      )}
    </div>
  );
}
