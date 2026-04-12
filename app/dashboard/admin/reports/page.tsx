import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CalendarRange, CircleDollarSign, Stethoscope, Users } from "lucide-react";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

export default async function AdminReportsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const db = await getDb();

  const [appointmentsCount, servicesCount, usersCount, paymentRows] = await Promise.all([
    db.collection("appointments").countDocuments(),
    db.collection("services").countDocuments(),
    db.collection("users").countDocuments(),
    db
      .collection("payments")
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: { $ifNull: ["$amount", 0] } },
          },
        },
      ])
      .toArray(),
  ]);

  const totalRevenue = Number(paymentRows[0]?.total ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Reports</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Overview of financial and service performance.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#eff5ff] p-3 text-[#1a73e8]">
            <CircleDollarSign className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Total Revenue</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{formatCurrency(totalRevenue)}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#effaf5] p-3 text-[#129a63]">
            <CalendarRange className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Appointments</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{appointmentsCount}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#fff8ef] p-3 text-[#bd6b1e]">
            <Stethoscope className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Services</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{servicesCount}</p>
        </article>

        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <div className="mb-4 inline-flex rounded-xl bg-[#f3f1ff] p-3 text-[#6f48c9]">
            <Users className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Users</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{usersCount}</p>
        </article>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Link
          href="/dashboard/admin/reports/revenue"
          className="rounded-2xl border border-[#dce8fb] bg-linear-to-br from-[#eff5ff] to-[#f8fbff] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <p className="text-lg font-semibold text-[#15345a]">Revenue Report</p>
          <p className="mt-1 text-sm text-[#5f7390]">Track cash flow, average payment size, and monthly movement.</p>
        </Link>

        <Link
          href="/dashboard/admin/reports/services"
          className="rounded-2xl border border-[#ddefe6] bg-linear-to-br from-[#eefaf5] to-[#f8fffc] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <p className="text-lg font-semibold text-[#184b3a]">Services Report</p>
          <p className="mt-1 text-sm text-[#5f7390]">See demand, completion rates, and earnings by service type.</p>
        </Link>

        <Link
          href="/dashboard/admin/reports/appointments"
          className="rounded-2xl border border-[#e2e8f4] bg-linear-to-br from-[#f5f8ff] to-[#fbfdff] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <p className="text-lg font-semibold text-[#1a3d69]">Appointments Report</p>
          <p className="mt-1 text-sm text-[#5f7390]">
            View patient appointments with filters for date range, branch, and patient.
          </p>
        </Link>
      </div>
    </div>
  );
}
