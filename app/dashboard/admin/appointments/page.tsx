import { getSessionOrRedirect } from "@/lib/auth";
import AdminAppointmentsManager from "@/components/dashboard/AdminAppointmentsManager";

export default async function AdminAppointmentsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">System Overview</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">All Appointments</h1>
        <p className="mt-1 text-sm text-[#607794]">View and manage all appointments across the system.</p>
      </section>

      <AdminAppointmentsManager />
    </div>
  );
}
