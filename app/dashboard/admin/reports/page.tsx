import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { BarChart, LineChart } from "@/components/dashboard/ReportCharts";
import { CalendarRange, CircleDollarSign, Stethoscope, Users } from "lucide-react";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [yearRaw, monthRaw] = key.split("-");
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return key;
  }

  return new Date(year, month - 1, 1).toLocaleDateString([], {
    month: "short",
    year: "2-digit",
  });
}

function toDate(value: unknown, fallbackId: string) {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const hexSeconds = fallbackId.slice(0, 8);
  const seconds = Number.parseInt(hexSeconds, 16);
  if (Number.isFinite(seconds)) {
    return new Date(seconds * 1000);
  }
  return new Date();
}

export default async function AdminReportsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const db = await getDb();

  const [appointmentsCount, servicesCount, usersCount, paymentRows, paymentsRaw, appointmentStatusRows] = await Promise.all([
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
    db
      .collection("payments")
      .find(
        {},
        {
          projection: {
            _id: 1,
            amount: 1,
            created_at: 1,
          },
        },
      )
      .sort({ _id: -1 })
      .limit(1200)
      .toArray(),
    db
      .collection("appointments")
      .aggregate([
        {
          $group: {
            _id: { $ifNull: ["$status", "pending"] },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
  ]);

  const totalRevenue = Number(paymentRows[0]?.total ?? 0);
  const monthlyRevenueMap = new Map<string, number>();
  for (const row of paymentsRaw) {
    const typed = row as { _id: { toHexString: () => string }; amount?: unknown; created_at?: unknown };
    const date = toDate(typed.created_at, typed._id.toHexString());
    const key = monthKey(date);
    const amount = Number(typed.amount ?? 0);
    monthlyRevenueMap.set(key, (monthlyRevenueMap.get(key) ?? 0) + amount);
  }

  const monthlyRevenueRows = Array.from(monthlyRevenueMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([key, total]) => ({ key, label: monthLabel(key), total }));
  const maxMonthlyRevenue = Math.max(...monthlyRevenueRows.map((row) => row.total), 1);

  const statusMap = new Map<string, number>();
  for (const row of appointmentStatusRows) {
    const typed = row as { _id?: unknown; count?: unknown };
    const key = String(typed._id ?? "pending").toLowerCase();
    statusMap.set(key, Number(typed.count ?? 0));
  }
  const appointmentStatusRowsView = [
    { key: "pending", label: "Pending", color: "bg-amber-500" },
    { key: "confirmed", label: "Confirmed", color: "bg-emerald-500" },
    { key: "completed", label: "Completed", color: "bg-blue-500" },
    { key: "cancelled", label: "Cancelled", color: "bg-rose-500" },
  ].map((row) => ({ ...row, count: statusMap.get(row.key) ?? 0 }));
  const totalStatusCount = appointmentStatusRowsView.reduce((sum, row) => sum + row.count, 0);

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

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-[#152a49]">Revenue Trend (Last 6 Months)</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Monthly collected revenue based on recorded payments.</p>
          <div className="mt-4">
            <LineChart
              data={monthlyRevenueRows.map((row) => ({
                label: row.label,
                value: row.total,
                valueLabel: formatCurrency(row.total),
              }))}
              emptyLabel="No payment data available for trend graph."
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-[#152a49]">Appointment Status Mix</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Distribution of appointment workflow states.</p>
          <div className="mt-4">
            <BarChart
              data={appointmentStatusRowsView.map((row) => {
                const percent = totalStatusCount > 0 ? Math.round((row.count / totalStatusCount) * 100) : 0;
                return {
                  label: row.label,
                  value: row.count,
                  valueLabel: `${row.count}${totalStatusCount > 0 ? ` (${percent}%)` : ""}`,
                };
              })}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
