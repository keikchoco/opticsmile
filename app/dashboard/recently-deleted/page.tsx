import { getSessionOrRedirect } from "@/lib/auth";
import RecentlyDeletedAppointments from "@/components/dashboard/RecentlyDeletedAppointments";

export default async function RecentlyDeletedPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return <RecentlyDeletedAppointments />;
}
