import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist } from "@/lib/queries";
import DentistScheduleManager from "../../../../components/dashboard/DentistScheduleManager";

type Appointment = {
  id: string;
  patient: string | null;
  patient_id?: string | null;
  dentist_id?: string | null;
  branch_id?: string | null;
  appointment_date: string;
  status: string;
  branch: string | null;
};

export default async function DentistSchedulePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const rows = (await appointmentsForDentist(session.id)) as Appointment[];

  return <DentistScheduleManager initialRows={rows} />;
}
