import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsAll, branchesAll, allDentists, allPatients } from "@/lib/queries";
import { Calendar, Stethoscope, Wallet, Plus, CircleCheck } from "lucide-react";

export default async function AdminHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const [appointments, branches, dentists, patients] = await Promise.all([
    appointmentsAll(),
    branchesAll(),
    allDentists(),
    allPatients(),
  ]);

  const scheduled = appointments.filter((item) => item.status === "pending" || item.status === "confirmed").length;
  const treatments = appointments.filter((item) => item.status === "completed").length;
  const totalPeople = dentists.length + patients.length;
  const nextAppointments = appointments.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold text-[#0f2544]">Welcome back, {session.name}!</h1>
          <p className="mt-1 text-lg text-[#6f84a0]">Here is your clinic activity snapshot.</p>
        </div>
        <Link
          href="/dashboard/admin/appointments"
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#1a73e8] px-5 font-semibold text-white shadow-[0_8px_20px_rgba(26,115,232,0.28)] transition hover:bg-[#1868d0]"
        >
          <Plus className="h-4 w-4" />
          View Appointments
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-5 inline-flex rounded-xl bg-[#eaf2ff] p-3 text-[#1a73e8]">
            <Calendar className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Upcoming</p>
          <p className="mt-2 text-4xl font-semibold text-[#0f2544]">{scheduled}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-5 inline-flex rounded-xl bg-[#e8f7f1] p-3 text-[#18a26b]">
            <Stethoscope className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Treatments</p>
          <p className="mt-2 text-4xl font-semibold text-[#0f2544]">{treatments}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-5 inline-flex rounded-xl bg-[#fff6e8] p-3 text-[#eb8b22]">
            <Wallet className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Active Users</p>
          <p className="mt-2 text-4xl font-semibold text-[#0f2544]">{totalPeople}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-5 inline-flex rounded-xl bg-[#f2edff] p-3 text-[#7f56d9]">
            <CircleCheck className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Branches</p>
          <p className="mt-2 text-4xl font-semibold text-[#0f2544]">{branches.length}</p>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-[#152a49]">Upcoming Appointments</h2>
            <Link href="/dashboard/admin/appointments" className="text-sm font-semibold text-[#1a73e8]">
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {nextAppointments.length === 0 ? (
              <p className="rounded-xl bg-[#f7faff] p-4 text-sm text-[#6f84a0]">No appointments yet.</p>
            ) : (
              nextAppointments.map((appointment) => (
                <article
                  key={appointment.id}
                  className="rounded-xl border border-[#edf2fa] bg-[#fbfdff] p-4 text-sm text-[#4a5f7a]"
                >
                  <p className="text-base font-semibold text-[#12263f]">{appointment.patient ?? "Unknown patient"}</p>
                  <p className="mt-1">Dentist: {appointment.dentist ?? "Unassigned"}</p>
                  <p className="mt-1">Branch: {appointment.branch ?? "N/A"}</p>
                  <p className="mt-1">Date: {appointment.appointment_date || "N/A"}</p>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-[#e7eef8] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-2xl font-semibold text-[#152a49]">Quick Actions</h2>
          <div className="space-y-3">
            <Link href="/dashboard/admin/reports/revenue" className="block rounded-xl bg-[#eff5ff] p-4 font-medium text-[#1a73e8]">
              Reports: Revenue
            </Link>
            <Link href="/dashboard/admin/reports/services" className="block rounded-xl bg-[#effaf5] p-4 font-medium text-[#129a63]">
              Reports: Services
            </Link>
            <Link href="/dashboard/admin/manage" className="block rounded-xl bg-[#fff8ef] p-4 font-medium text-[#bd6b1e]">
              Manage Clinic Data
            </Link>
            <Link href="/dashboard/admin/users" className="block rounded-xl bg-[#f3f1ff] p-4 font-medium text-[#6f48c9]">
              Manage Users
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
