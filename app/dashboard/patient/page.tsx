import { getSessionOrRedirect } from "@/lib/auth";
import Link from "next/link";
import {
  appointmentsForPatient,
  countCompleted,
  countUpcoming,
  patientBalance,
  payableAppointmentsForPatient,
  paymentsForPatient,
} from "@/lib/queries";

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

export default async function PatientHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "patient") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const [upcoming, completed, balance, appointments, payableAppointments, payments] = await Promise.all([
    countUpcoming(session.id),
    countCompleted(session.id),
    patientBalance(session.id),
    appointmentsForPatient(session.id),
    payableAppointmentsForPatient(session.id),
    paymentsForPatient(session.id),
  ]);

  const totalAppointments = appointments.length;
  const pendingAppointments = appointments.filter((appointment) => appointment.status === "pending").length;
  const confirmedAppointments = appointments.filter((appointment) => appointment.status === "confirmed").length;
  const cancelledAppointments = appointments.filter((appointment) => appointment.status === "cancelled").length;
  const unpaidInvoices = payableAppointments.length;
  const totalStillDue = payableAppointments.reduce((sum, appointment) => sum + Number(appointment.amount_still_due ?? 0), 0);
  const totalPaid = payments.reduce((sum, payment) => {
    const status = String(payment.status ?? "").toLowerCase();
    const isPaidStatus = ["paid", "completed", "success", "succeeded"].includes(status);
    return isPaidStatus ? sum + Number(payment.amount ?? 0) : sum;
  }, 0);

  const recentAppointments = appointments.slice(0, 4);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#cfe4ff] bg-[radial-gradient(circle_at_15%_20%,#ffffff_0%,#eaf4ff_55%,#d8eaff_100%)] p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#2f5f95]">Patient Dashboard</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#123e70] sm:text-4xl">Welcome, {session.name}</h1>
        <p className="mt-2 text-sm text-[#4b6f94] sm:text-base">Track your appointments, treatment progress, and account balance.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Upcoming</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">{upcoming}</p>
          <p className="mt-2 text-sm text-slate-500">Pending: {pendingAppointments} • Confirmed: {confirmedAppointments}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Completed</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">{completed}</p>
          <p className="mt-2 text-sm text-slate-500">Total appointments: {totalAppointments}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Balance</p>
          <p className="mt-2 text-3xl font-semibold text-[#123e70]">{formatCurrency(balance)}</p>
          <p className="mt-2 text-sm text-slate-500">Unpaid invoices: {unpaidInvoices}</p>
        </article>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Billing Overview</p>
          <div className="mt-3 space-y-2 text-sm text-slate-700">
            <p>Outstanding amount: <span className="font-semibold text-[#123e70]">{formatCurrency(totalStillDue)}</span></p>
            <p>Total paid so far: <span className="font-semibold text-[#123e70]">{formatCurrency(totalPaid)}</span></p>
            <p>Open invoices: <span className="font-semibold text-[#123e70]">{unpaidInvoices}</span></p>
          </div>
          <div className="mt-4">
            <Link
              href="/dashboard/patient/billing"
              className="inline-flex rounded-md border border-[#1a73e8] px-3 py-2 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
            >
              View Billing Details
            </Link>
          </div>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">Appointment Summary</p>
          <div className="mt-3 space-y-2 text-sm text-slate-700">
            <p>Pending appointments: <span className="font-semibold text-[#123e70]">{pendingAppointments}</span></p>
            <p>Confirmed appointments: <span className="font-semibold text-[#123e70]">{confirmedAppointments}</span></p>
            <p>Cancelled appointments: <span className="font-semibold text-[#123e70]">{cancelledAppointments}</span></p>
          </div>
          <div className="mt-4">
            <Link
              href="/dashboard/patient/appointments"
              className="inline-flex rounded-md border border-[#1a73e8] px-3 py-2 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
            >
              View All Appointments
            </Link>
          </div>
        </article>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-[#123e70]">Recent Appointments</p>
          <Link
            href="/dashboard/patient/appointments"
            className="text-sm font-medium text-[#1a73e8] hover:underline"
          >
            Open full history
          </Link>
        </div>

        {recentAppointments.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No appointments yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-140 text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Service</th>
                  <th className="px-2 py-2">Dentist</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {recentAppointments.map((appointment) => (
                  <tr key={appointment.id} className="border-b border-slate-100">
                    <td className="px-2 py-2 text-slate-700">{formatDate(String(appointment.appointment_date ?? ""))}</td>
                    <td className="px-2 py-2 text-slate-700">{appointment.service_name ?? "Dental Service"}</td>
                    <td className="px-2 py-2 text-slate-700">{appointment.dentist ?? "Unassigned"}</td>
                    <td className="px-2 py-2">
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium capitalize text-slate-700">
                        {appointment.status}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-medium text-slate-800">
                      {formatCurrency(Number(appointment.outstanding_amount ?? 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
