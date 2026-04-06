import Link from "next/link";
import { Calendar, Users, BriefcaseMedical, ShieldCheck } from "lucide-react";
import { getSessionOrRedirect } from "@/lib/auth";
import {
  appointmentsForBranch,
  branchesAll,
  patientsForBranch,
  servicesForBranch,
  usersForBranch,
} from "@/lib/queries";
import AdminServicesManager from "@/components/dashboard/AdminServicesManager";
import AdminUsersManager from "@/components/dashboard/AdminUsersManager";
import BranchScheduleManager from "@/components/dashboard/BranchScheduleManager";

export default async function StaffHomePage() {
  const session = await getSessionOrRedirect();
  if (!session || session.role !== "staff") {
    return <p className="text-red-600">Forbidden</p>;
  }

  if (!session.branchId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <h1 className="text-xl font-semibold">Staff Account Not Assigned To A Branch</h1>
        <p className="mt-2 text-sm">
          Ask an administrator to assign your account to a branch before using staff tools.
        </p>
      </div>
    );
  }

  const [branches, appointments, patients, services, users] = await Promise.all([
    branchesAll(),
    appointmentsForBranch(session.branchId),
    patientsForBranch(session.branchId),
    servicesForBranch(session.branchId, { includeDisabled: true }),
    usersForBranch(session.branchId),
  ]);

  const activeBranch = branches.find((branch) => branch.id === session.branchId) ?? null;
  const pendingAppointments = appointments.filter((appointment) => appointment.status === "pending").length;
  const confirmedAppointments = appointments.filter((appointment) => appointment.status === "confirmed").length;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-[#cfe4ff] bg-[radial-gradient(circle_at_15%_20%,#ffffff_0%,#eaf4ff_55%,#d8eaff_100%)] p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#2f5f95]">Staff Dashboard</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#123e70] sm:text-4xl">Welcome, {session.name}</h1>
        <p className="mt-2 text-sm text-[#4b6f94] sm:text-base">
          Branch: <span className="font-semibold text-[#123e70]">{activeBranch?.name ?? "Assigned Branch"}</span>
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.14em] text-[#5c7fa4]">Appointments</p>
            <p className="mt-1 text-2xl font-semibold text-[#123e70]">{appointments.length}</p>
          </article>
          <article className="rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.14em] text-[#5c7fa4]">Pending</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600">{pendingAppointments}</p>
          </article>
          <article className="rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.14em] text-[#5c7fa4]">Confirmed</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600">{confirmedAppointments}</p>
          </article>
          <article className="rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.14em] text-[#5c7fa4]">Patients</p>
            <p className="mt-1 text-2xl font-semibold text-[#123e70]">{patients.length}</p>
          </article>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/dashboard/staff/appointments"
          className="group rounded-2xl border border-[#e1ebf8] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <Calendar className="h-5 w-5 text-[#2b6cb0]" />
          <h2 className="mt-3 text-lg font-semibold text-[#123e70]">Appointments</h2>
          <p className="mt-1 text-sm text-[#5f7492]">Assign dentists and update branch appointment statuses.</p>
        </Link>
        <Link
          href="/dashboard/staff/patients"
          className="group rounded-2xl border border-[#e1ebf8] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <Users className="h-5 w-5 text-[#2b6cb0]" />
          <h2 className="mt-3 text-lg font-semibold text-[#123e70]">Patients</h2>
          <p className="mt-1 text-sm text-[#5f7492]">Review patient contacts connected to your branch activity.</p>
        </Link>
      </section>

      <section className="space-y-3 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <header className="flex items-center gap-2">
          <BriefcaseMedical className="h-5 w-5 text-[#1f5f9e]" />
          <h2 className="text-lg font-semibold text-[#123e70]">Manage Branch Services</h2>
        </header>
        <p className="text-sm text-[#5f7492]">
          You can manage only services in your assigned branch. Current total: {services.length}
        </p>
        <AdminServicesManager
          branches={
            activeBranch
              ? [{ id: activeBranch.id, name: activeBranch.name, address: activeBranch.address, phone: activeBranch.phone }]
              : []
          }
          allowBranchChange={false}
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <header className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#1f5f9e]" />
          <h2 className="text-lg font-semibold text-[#123e70]">Manage Branch Users</h2>
        </header>
        <p className="text-sm text-[#5f7492]">
          Manage patient, dentist, and staff accounts assigned to your branch. Current total: {users.length}
        </p>
        <AdminUsersManager
          initialUsers={users}
          branches={activeBranch ? [{ id: activeBranch.id, name: activeBranch.name }] : []}
          allowedRoles={["patient", "dentist", "staff"]}
          fixedBranchId={session.branchId}
          currentUserId={session.id}
          currentUserRole={session.role}
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <header className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-[#1f5f9e]" />
          <h2 className="text-lg font-semibold text-[#123e70]">Branch Schedule Settings</h2>
        </header>
        <p className="text-sm text-[#5f7492]">
          Control closed weekdays, operating hours, and specific closed dates for your assigned branch.
        </p>
        <BranchScheduleManager
          branches={activeBranch ? [activeBranch] : []}
          twoColumnCalendar
        />
      </section>
    </div>
  );
}
