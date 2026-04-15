import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import RevenueRecentPaymentsTable from "@/components/dashboard/RevenueRecentPaymentsTable";
import { BarChart, LineChart } from "@/components/dashboard/ReportCharts";
import { ObjectId } from "mongodb";
import Link from "next/link";

type SearchParams = {
  range?: string | string[];
  start?: string | string[];
  end?: string | string[];
  branch?: string | string[];
  p?: string | string[];
};

type BranchOption = {
  id: string;
  name: string;
};

type PaymentRow = {
  id: string;
  amount: number;
  status: string;
  createdAt: Date;
  paidAt: Date | null;
  patientName: string | null;
  appointmentDate: string | null;
  bookedForName: string | null;
  provider: string;
  providerReference: string;
  note: string;
  discountType: "percent" | "flat" | null;
  discountValue: number;
  discountAmount: number;
  discountReason: string;
  branchId: string | null;
  branchName: string;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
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

  // ObjectId embeds a creation timestamp in its first 8 hex chars.
  const hexSeconds = fallbackId.slice(0, 8);
  const seconds = Number.parseInt(hexSeconds, 16);
  if (Number.isFinite(seconds)) {
    return new Date(seconds * 1000);
  }

  return new Date();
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

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeDateStart(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeDateEnd(value: string) {
  const date = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveRange(range: string, startRaw: string, endRaw: string) {
  const now = new Date();
  const end = new Date(now);
  let start: Date | null = null;

  if (range === "7d") {
    start = new Date(now);
    start.setDate(now.getDate() - 6);
  } else if (range === "30d") {
    start = new Date(now);
    start.setDate(now.getDate() - 29);
  } else if (range === "90d") {
    start = new Date(now);
    start.setDate(now.getDate() - 89);
  } else if (range === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (range === "custom") {
    start = startRaw ? normalizeDateStart(startRaw) : null;
    const customEnd = endRaw ? normalizeDateEnd(endRaw) : null;
    return {
      start,
      end: customEnd,
      hasRange: Boolean(start || customEnd),
    };
  }

  return {
    start,
    end,
    hasRange: Boolean(start),
  };
}

function pageNum(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function buildHref(params: { range: string; start: string; end: string; branch: string; p?: number }) {
  const qs = new URLSearchParams();
  if (params.range) {
    qs.set("range", params.range);
  }
  if (params.start) {
    qs.set("start", params.start);
  }
  if (params.end) {
    qs.set("end", params.end);
  }
  if (params.branch && params.branch !== "all") {
    qs.set("branch", params.branch);
  }
  if (params.p && params.p > 1) {
    qs.set("p", String(params.p));
  }
  const suffix = qs.toString();
  return suffix ? `/dashboard/admin/reports/revenue?${suffix}` : "/dashboard/admin/reports/revenue";
}

function buildExportHref(params: { range: string; start: string; end: string; branch: string }) {
  const qs = new URLSearchParams();
  if (params.range) {
    qs.set("range", params.range);
  }
  if (params.start) {
    qs.set("start", params.start);
  }
  if (params.end) {
    qs.set("end", params.end);
  }
  if (params.branch && params.branch !== "all") {
    qs.set("branch", params.branch);
  }
  const suffix = qs.toString();
  return suffix ? `/api/reports/revenue/export?${suffix}` : "/api/reports/revenue/export";
}

export default async function AdminRevenueReportPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const resolvedParams = (await searchParams) ?? {};
  const range = single(resolvedParams.range) ?? "30d";
  const startRaw = single(resolvedParams.start) ?? "";
  const endRaw = single(resolvedParams.end) ?? "";
  const branchRaw = single(resolvedParams.branch) ?? "all";
  const page = pageNum(single(resolvedParams.p));

  const { start, end, hasRange } = resolveRange(range, startRaw, endRaw);

  const db = await getDb();
  const allBranchesRaw = await db
    .collection("branches")
    .find({}, { projection: { _id: 1, name: 1 } })
    .sort({ name: 1 })
    .toArray();
  const branchOptions: BranchOption[] = allBranchesRaw
    .map((row) => ({ id: row._id.toHexString(), name: String(row.name ?? "") }))
    .filter((row) => row.name);
  const selectedBranchId = branchOptions.some((branch) => branch.id === branchRaw) ? branchRaw : "all";

  const rows = await db
    .collection("payments")
    .find(
      { provider: { $ne: "discount" } },
      {
        projection: {
          _id: 1,
          amount: 1,
          status: 1,
          created_at: 1,
          paid_at: 1,
          provider: 1,
          provider_reference: 1,
          note: 1,
          patient_id: 1,
          appointment_id: 1,
          discount_type: 1,
          discount_value: 1,
          discount_amount: 1,
          discount_reason: 1,
        },
      },
    )
    .sort({ _id: -1 })
    .limit(1200)
    .toArray();

  const appointmentObjectIds = new Set<string>();
  const patientObjectIds = new Set<string>();

  for (const row of rows) {
    const typedRow = row as {
      appointment_id?: unknown;
      patient_id?: unknown;
    };
    if (typedRow.appointment_id instanceof ObjectId) {
      appointmentObjectIds.add(typedRow.appointment_id.toHexString());
    }
    if (typedRow.patient_id instanceof ObjectId) {
      patientObjectIds.add(typedRow.patient_id.toHexString());
    }
  }

  const appointmentRows = appointmentObjectIds.size
    ? await db
        .collection("appointments")
        .find(
          { _id: { $in: Array.from(appointmentObjectIds, (id) => new ObjectId(id)) } },
          { projection: { _id: 1, appointment_date: 1, booking_for_name: 1, patient_id: 1, branch_id: 1 } },
        )
        .toArray()
    : [];

  const branchObjectIds = new Set<string>();
  for (const row of appointmentRows) {
    const typedRow = row as { patient_id?: unknown; branch_id?: unknown };
    if (typedRow.patient_id instanceof ObjectId) {
      patientObjectIds.add(typedRow.patient_id.toHexString());
    }
    if (typedRow.branch_id instanceof ObjectId) {
      branchObjectIds.add(typedRow.branch_id.toHexString());
    }
  }

  const patientRows = patientObjectIds.size
    ? await db
        .collection("users")
        .find(
          { _id: { $in: Array.from(patientObjectIds, (id) => new ObjectId(id)) } },
          { projection: { _id: 1, name: 1 } },
        )
        .toArray()
    : [];

  const patientNameById = new Map<string, string>();
  for (const row of patientRows) {
    const typedRow = row as { _id: ObjectId; name?: unknown };
    patientNameById.set(typedRow._id.toHexString(), String(typedRow.name ?? ""));
  }

  const branchRows = branchObjectIds.size
    ? await db
        .collection("branches")
        .find(
          { _id: { $in: Array.from(branchObjectIds, (id) => new ObjectId(id)) } },
          { projection: { _id: 1, name: 1 } },
        )
        .toArray()
    : [];

  const branchNameById = new Map<string, string>();
  for (const row of branchRows) {
    const typedRow = row as { _id: ObjectId; name?: unknown };
    branchNameById.set(typedRow._id.toHexString(), String(typedRow.name ?? "Unassigned"));
  }

  const appointmentById = new Map<
    string,
    {
      appointmentDate: string;
      bookedForName: string;
      patientId: string | null;
      branchId: string | null;
      branchName: string;
    }
  >();
  for (const row of appointmentRows) {
    const typedRow = row as {
      _id: ObjectId;
      appointment_date?: unknown;
      booking_for_name?: unknown;
      patient_id?: unknown;
      branch_id?: unknown;
    };
    const branchId = typedRow.branch_id instanceof ObjectId ? typedRow.branch_id.toHexString() : null;
    appointmentById.set(typedRow._id.toHexString(), {
      appointmentDate: String(typedRow.appointment_date ?? ""),
      bookedForName: String(typedRow.booking_for_name ?? ""),
      patientId: typedRow.patient_id instanceof ObjectId ? typedRow.patient_id.toHexString() : null,
      branchId,
      branchName: branchId ? branchNameById.get(branchId) ?? "Unassigned" : "Unassigned",
    });
  }

  const allPayments: PaymentRow[] = rows.map((row) => {
    const typedRow = row as {
      _id: ObjectId;
      amount?: unknown;
      status?: unknown;
      created_at?: unknown;
      paid_at?: unknown;
      provider?: unknown;
      provider_reference?: unknown;
      note?: unknown;
      patient_id?: unknown;
      appointment_id?: unknown;
      discount_type?: unknown;
      discount_value?: unknown;
      discount_amount?: unknown;
      discount_reason?: unknown;
    };

    const id = typedRow._id.toHexString();
    const createdAt = toDate(typedRow.created_at, id);
    const paidAt = typedRow.paid_at ? toDate(typedRow.paid_at, id) : null;
    const appointmentId = typedRow.appointment_id instanceof ObjectId ? typedRow.appointment_id.toHexString() : null;
    const appointment = appointmentId ? appointmentById.get(appointmentId) ?? null : null;
    const patientId = typedRow.patient_id instanceof ObjectId
      ? typedRow.patient_id.toHexString()
      : appointment?.patientId ?? null;
    const discountType =
      typedRow.discount_type === "percent" || typedRow.discount_type === "flat" ? typedRow.discount_type : null;

    return {
      id,
      amount: Number(typedRow.amount ?? 0),
      status: String(typedRow.status ?? "unknown"),
      createdAt,
      paidAt,
      patientName: patientId ? patientNameById.get(patientId) ?? null : null,
      appointmentDate: appointment?.appointmentDate || null,
      bookedForName: appointment?.bookedForName || null,
      provider: String(typedRow.provider ?? "unknown").toLowerCase(),
      providerReference: String(typedRow.provider_reference ?? ""),
      note: String(typedRow.note ?? ""),
      discountType,
      discountValue: Number(typedRow.discount_value ?? 0),
      discountAmount: Number(typedRow.discount_amount ?? 0),
      discountReason: String(typedRow.discount_reason ?? ""),
      branchId: appointment?.branchId ?? null,
      branchName: appointment?.branchName ?? "Unassigned",
    };
  });

  const payments = allPayments.filter((item) => {
    if (!hasRange) {
      return true;
    }
    if (start && item.createdAt < start) {
      return false;
    }
    if (end && item.createdAt > end) {
      return false;
    }
    if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) {
      return false;
    }
    return true;
  });

  const totalRevenue = payments.reduce((sum, item) => sum + item.amount, 0);
  const paidItems = payments.filter((item) => item.status.toLowerCase() === "paid");
  const pendingItems = payments.filter((item) => item.status.toLowerCase() !== "paid");
  const averagePayment = payments.length > 0 ? totalRevenue / payments.length : 0;

  const monthlyMap = new Map<string, number>();
  for (const payment of payments) {
    const key = monthKey(payment.createdAt);
    monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + payment.amount);
  }

  const monthlyRows = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([key, total]) => ({ key, label: monthLabel(key), total }));
  const maxMonthlyTotal = Math.max(...monthlyRows.map((row) => row.total), 1);

  const statusMix = [
    { key: "paid", label: "Paid", count: paidItems.length, color: "bg-emerald-500" },
    { key: "pending", label: "Pending", count: pendingItems.length, color: "bg-amber-500" },
  ];
  const totalStatusEntries = statusMix.reduce((sum, row) => sum + row.count, 0);

  const providerMap = new Map<string, number>();
  for (const payment of payments) {
    const key = String(payment.provider ?? "unknown").toLowerCase();
    providerMap.set(key, (providerMap.get(key) ?? 0) + payment.amount);
  }
  const providerRows = Array.from(providerMap.entries())
    .map(([provider, total]) => ({ provider, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  const maxProviderTotal = Math.max(...providerRows.map((row) => row.total), 1);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(payments.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const pagedPayments = payments.slice(startIndex, startIndex + pageSize);
  const tablePayments = pagedPayments.map((payment) => ({
    ...payment,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt ? payment.paidAt.toISOString() : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Revenue Report</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Snapshot of payment flow and month-to-month totals.</p>
      </div>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <form
          key={`${range}|${startRaw}|${endRaw}|${selectedBranchId}`}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
          method="get"
        >
          <div className="space-y-1 lg:col-span-2">
            <label htmlFor="range" className="text-sm font-medium text-[#1d314d]">
              Range
            </label>
            <select
              id="range"
              name="range"
              defaultValue={range}
              className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
            >
              <option value="all">All time</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="month">This month</option>
              <option value="custom">Custom range</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="start" className="text-sm font-medium text-[#1d314d]">
              Start
            </label>
            <input
              id="start"
              name="start"
              type="date"
              defaultValue={startRaw}
              className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="end" className="text-sm font-medium text-[#1d314d]">
              End
            </label>
            <input
              id="end"
              name="end"
              type="date"
              defaultValue={endRaw}
              className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="branch" className="text-sm font-medium text-[#1d314d]">
              Branch
            </label>
            <select
              id="branch"
              name="branch"
              defaultValue={selectedBranchId}
              className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
            >
              <option value="all">All branches</option>
              {branchOptions.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              className="h-10 flex-1 rounded-lg bg-[#1a73e8] px-4 text-sm font-medium text-white transition hover:bg-[#1767cf]"
            >
              Apply
            </button>
            <Link
              href={buildExportHref({ range, start: startRaw, end: endRaw, branch: selectedBranchId })}
              className="inline-flex h-10 items-center rounded-lg border border-[#d8e3f1] px-4 text-sm font-medium text-[#445a75]"
            >
              Export XLSX
            </Link>
            <Link
              href="/dashboard/admin/reports/revenue"
              className="inline-flex h-10 items-center rounded-lg border border-[#d8e3f1] px-4 text-sm font-medium text-[#445a75]"
            >
              Reset
            </Link>
          </div>
        </form>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Total Revenue</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{formatCurrency(totalRevenue)}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Average Payment</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{formatCurrency(averagePayment)}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Paid Entries</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{paidItems.length}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Pending Entries</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{pendingItems.length}</p>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Revenue Trend Graph</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Monthly totals from the selected range.</p>
          <div className="mt-4">
            <LineChart
              data={monthlyRows.map((row) => ({
                label: row.label,
                value: row.total,
                valueLabel: formatCurrency(row.total),
              }))}
              emptyLabel="No payment data found."
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Payment Composition</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Status mix and payment channel contribution.</p>

          <div className="mt-4">
            <BarChart
              data={statusMix.map((row) => {
                const width = totalStatusEntries > 0 ? Math.round((row.count / totalStatusEntries) * 100) : 0;
                return {
                  label: row.label,
                  value: row.count,
                  valueLabel: `${row.count}${totalStatusEntries > 0 ? ` (${width}%)` : ""}`,
                };
              })}
            />
          </div>

          <div className="mt-5 space-y-3 border-t border-[#edf2fa] pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[#7d93ae]">By Provider</h3>
            <BarChart
              data={providerRows.map((row) => ({
                label: row.provider,
                value: row.total,
                valueLabel: formatCurrency(row.total),
              }))}
              emptyLabel="No provider distribution found."
            />
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Monthly Revenue (Last 6 Months)</h2>
        <div className="space-y-3">
          {monthlyRows.length === 0 ? (
            <p className="text-sm text-[#6f84a0]">No payment data found.</p>
          ) : (
            monthlyRows.map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between rounded-xl border border-[#edf2fa] bg-[#fbfdff] px-4 py-3"
              >
                <p className="font-medium text-[#1d314d]">{row.label}</p>
                <p className="font-semibold text-[#0f2544]">{formatCurrency(row.total)}</p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Recent Payments</h2>
        <RevenueRecentPaymentsTable payments={tablePayments} />

        <div className="mt-4 flex items-center justify-between border-t border-[#edf2fa] pt-4 text-sm text-[#5f7390]">
          <p>
            Page {currentPage} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Link
              href={buildHref({ range, start: startRaw, end: endRaw, branch: selectedBranchId, p: currentPage - 1 })}
              aria-disabled={currentPage <= 1}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentPage <= 1
                  ? "pointer-events-none border-[#e3ebf7] text-[#a3b4c8]"
                  : "border-[#d8e3f1] text-[#445a75] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              Previous
            </Link>
            <Link
              href={buildHref({ range, start: startRaw, end: endRaw, branch: selectedBranchId, p: currentPage + 1 })}
              aria-disabled={currentPage >= totalPages}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentPage >= totalPages
                  ? "pointer-events-none border-[#e3ebf7] text-[#a3b4c8]"
                  : "border-[#d8e3f1] text-[#445a75] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              Next
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
