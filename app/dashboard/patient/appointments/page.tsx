import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForPatient } from "@/lib/queries";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Link from "next/link";

type SearchParams = {
  appointmentStatus?: string | string[];
  paymentStatus?: string | string[];
};

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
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

  const statusClass = (status: string) => {
    if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
    if (status === "completed") return "bg-blue-100 text-blue-700";
    if (status === "cancelled") return "bg-rose-100 text-rose-700";
    return "bg-amber-100 text-amber-700";
  };

  const paymentStatusClass = (status: string) => {
    if (status === "paid") return "bg-emerald-100 text-emerald-700";
    if (status === "partial") return "bg-amber-100 text-amber-700";
    return "bg-rose-100 text-rose-700";
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Appointments</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Appointments</h1>
      </section>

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
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Date</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Dentist</TableHead>
                <TableHead>Service</TableHead>
                <TableHead>Appointment Status</TableHead>
                <TableHead>Payment Status</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-center">Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAppointments.map((appointment) => (
                <TableRow key={appointment.id}>
                  <TableCell className="font-medium text-slate-900">{formatDate(appointment.appointment_date)}</TableCell>
                  <TableCell>{appointment.branch ?? "Unknown Branch"}</TableCell>
                  <TableCell>{appointment.dentist ?? "Unassigned Dentist"}</TableCell>
                  <TableCell>{appointment.service_name ?? "Unknown Service"}</TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(appointment.status)}`}>
                      {appointment.status}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${paymentStatusClass(appointment.payment_status)}`}>
                      {appointment.payment_status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">{formatCurrency(Number(appointment.paid_amount ?? 0))}</TableCell>
                  <TableCell className="text-right font-medium text-slate-900">
                    {formatCurrency(Number(appointment.outstanding_amount ?? 0))}
                  </TableCell>
                  <TableCell className="text-center">
                    {appointment.payment_status === "unpaid" ? (
                      <Link
                        href={`/dashboard/patient/billing?appointmentId=${encodeURIComponent(appointment.id)}`}
                        className="inline-flex rounded-md border border-[#1a73e8] px-3 py-1.5 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                      >
                        Pay
                      </Link>
                    ) : appointment.payment_status === "partial" ? (
                      <span className="text-xs font-medium text-amber-700">Partially Paid</span>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">Paid</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
