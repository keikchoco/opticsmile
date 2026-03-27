import { getSessionOrRedirect } from "@/lib/auth";
import { PatientBookingManager } from "../../../../components/dashboard/PatientBookingManager";

export default async function PatientBookingPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <PatientBookingManager
      initialBranchId={session.branchId}
      accountHolderName={session.name}
    />
  );
}
