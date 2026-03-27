import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { appointmentsForDentist } from "@/lib/queries";
import { CalendarCheck2, Clock3, Users } from "lucide-react";

type DentistAppointment = {
  id: string;
  appointment_date: string;
  status: string;
  patient?: string | null;
};

export default async function DentistHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const appointments = (await appointmentsForDentist(session.id)) as DentistAppointment[];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  const upcomingCount = appointments.filter((row) => {
    const date = new Date(row.appointment_date);
    const status = row.status.toLowerCase();
    return date >= now && (status === "pending" || status === "confirmed");
  }).length;

  const todayCount = appointments.filter((row) => {
    const date = new Date(row.appointment_date);
    return date >= startOfToday && date <= endOfToday;
  }).length;

  const uniquePatients = new Set(
    appointments
      .map((row) => String(row.patient ?? "").trim())
      .filter((name) => name.length > 0),
  ).size;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Dentist Dashboard</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Welcome back, {session.name}. Here is your current clinical overview.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#e8f1ff] p-3 text-[#1a73e8]">
            <Clock3 className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Upcoming</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{upcomingCount}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#eefaf5] p-3 text-[#129a63]">
            <CalendarCheck2 className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Today</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{todayCount}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
          <div className="mb-4 inline-flex rounded-xl bg-[#f3f1ff] p-3 text-[#6f48c9]">
            <Users className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">My Patients</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{uniquePatients}</p>
        </article>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/dashboard/dentist/schedule"
          className="rounded-2xl border border-[#dce8fb] bg-linear-to-br from-[#eff5ff] to-[#f8fbff] p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <p className="text-lg font-semibold text-[#15345a]">My Schedule</p>
          <p className="mt-1 text-sm text-[#5f7390]">Review assigned appointments and update statuses.</p>
        </Link>

        <Link
          href="/dashboard/dentist/patients"
          className="rounded-2xl border border-[#ddefe6] bg-linear-to-br from-[#eefaf5] to-[#f8fffc] p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <p className="text-lg font-semibold text-[#184b3a]">Patients</p>
          <p className="mt-1 text-sm text-[#5f7390]">View only patients connected to your appointments.</p>
        </Link>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-[#1d314d]">Today at a glance</h2>
        <p className="mt-2 text-sm text-[#5f7390]">
          {todayCount > 0
            ? `You have ${todayCount} appointment${todayCount === 1 ? "" : "s"} scheduled today.`
            : "No appointments scheduled for today."}
        </p>
      </section>
    </div>
  );
}
