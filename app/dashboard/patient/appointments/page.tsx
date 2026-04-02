import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForPatient } from "@/lib/queries";
import PatientExtensionRequestsPanel from "@/components/dashboard/PatientExtensionRequestsPanel";
import PatientAppointmentsTable from "@/components/dashboard/PatientAppointmentsTable";
import Link from "next/link";

type SearchParams = {
  appointmentStatus?: string | string[];
  paymentStatus?: string | string[];
};

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PatientAppointmentsPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const resolvedParams = await (searchParams ?? Promise.resolve({} as SearchParams));
  const appointmentStatusFilter = single(resolvedParams.appointmentStatus) ?? "all";
  const paymentStatusFilter = single(resolvedParams.paymentStatus) ?? "all";

  const appointments = await appointmentsForPatient(session.id);
  const filteredAppointments = appointments.filter((appointment) => {
    const appointmentMatches =
      appointmentStatusFilter === "all" || appointment.status === appointmentStatusFilter;
    const paymentMatches =
      paymentStatusFilter === "all" || appointment.payment_status === paymentStatusFilter;
    return appointmentMatches && paymentMatches;
  });

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Appointments</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Appointments</h1>
      </section>

      <PatientExtensionRequestsPanel />

      <section className="rounded-xl border border-[#e7eef8] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-[#e7eef8] p-5">
          <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end" method="get">
            <label className="text-sm text-slate-700">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-[#5a7ba2]">Appointment Status</span>
              <select
                name="appointmentStatus"
                defaultValue={appointmentStatusFilter}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label className="text-sm text-slate-700">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-[#5a7ba2]">Payment Status</span>
              <select
                name="paymentStatus"
                defaultValue={paymentStatusFilter}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className="h-10 rounded-md bg-[#1a73e8] px-4 text-sm font-medium text-white transition hover:bg-[#1666cd]"
              >
                Apply
              </button>
              <Link
                href="/dashboard/patient/appointments"
                className="inline-flex h-10 items-center rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Reset
              </Link>
            </div>
          </form>
          <p className="mt-3 text-sm text-slate-500">
            Showing {filteredAppointments.length} of {appointments.length} appointments.
          </p>
        </div>

        {filteredAppointments.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            No appointments match the selected filters.
          </div>
        ) : <PatientAppointmentsTable appointments={filteredAppointments} />}
      </section>
    </div>
  );
}
