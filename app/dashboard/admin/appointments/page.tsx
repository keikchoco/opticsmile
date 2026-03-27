import { getSessionOrRedirect } from "@/lib/auth";

export default async function AdminAppointmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold mb-3">Appointments</h1>
      <p className="text-[#486581]">Admin appointment overview will be shown here.</p>
    </div>
  );
}
