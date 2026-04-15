import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { BarChart } from "@/components/dashboard/ReportCharts";
import { ObjectId } from "mongodb";
import Link from "next/link";

type SearchParams = {
  range?: string | string[];
  start?: string | string[];
  end?: string | string[];
  branch?: string | string[];
  sp?: string | string[];
  bp?: string | string[];
};

type BranchOption = {
  id: string;
  name: string;
};

type ServiceAggregateRow = {
  service: string;
  appointments: number;
  completed: number;
  gross: number;
  collected: number;
};

type BranchAggregateRow = {
  branch: string;
  appointments: number;
};

type AppointmentRow = {
  id: string;
  appointmentDate: Date;
  status: string;
  serviceName: string;
  servicePrice: number;
  paidAmount: number;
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

function resolveRange(range: string, startRaw: string, endRaw: string) {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  let start: Date | null = null;

  if (range === "7d") {
    start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (range === "30d") {
    start = new Date(now);
    start.setDate(now.getDate() - 29);
    start.setHours(0, 0, 0, 0);
  } else if (range === "90d") {
    start = new Date(now);
    start.setDate(now.getDate() - 89);
    start.setHours(0, 0, 0, 0);
  } else if (range === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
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

function buildHref(params: {
  range: string;
  start: string;
  end: string;
  branch: string;
  sp?: number;
  bp?: number;
}) {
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
  if (params.sp && params.sp > 1) {
    qs.set("sp", String(params.sp));
  }
  if (params.bp && params.bp > 1) {
    qs.set("bp", String(params.bp));
  }
  const suffix = qs.toString();
  return suffix ? `/dashboard/admin/reports/services?${suffix}` : "/dashboard/admin/reports/services";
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
  return suffix ? `/api/reports/services/export?${suffix}` : "/api/reports/services/export";
}

export default async function AdminServicesReportPage({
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
  const servicePage = pageNum(single(resolvedParams.sp));
  const branchPage = pageNum(single(resolvedParams.bp));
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

  const sourceRows = await db
    .collection("appointments")
    .aggregate([
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      {
        $addFields: {
          service_name: { $ifNull: [{ $first: "$service_doc.name" }, "Unassigned"] },
          service_price: { $ifNull: [{ $first: "$service_doc.price" }, 0] },
          paid_amount: { $sum: "$payment_docs.amount" },
          branch_name: { $ifNull: [{ $first: "$branch_doc.name" }, "Unassigned"] },
        },
      },
      {
        $project: {
          _id: 1,
          appointment_date: 1,
          status: 1,
          service_name: 1,
          service_price: 1,
          paid_amount: 1,
          branch_id: 1,
          branch_name: 1,
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 1200 },
    ])
    .toArray();

  const appointments: AppointmentRow[] = sourceRows.map((row) => {
    const id = row._id.toHexString();
    const branchId = row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null;
    return {
      id,
      appointmentDate: toDate(row.appointment_date, id),
      status: String(row.status ?? "pending"),
      serviceName: String(row.service_name ?? "Unassigned"),
      servicePrice: Number(row.service_price ?? 0),
      paidAmount: Number(row.paid_amount ?? 0),
      branchId,
      branchName: String(row.branch_name ?? "Unassigned"),
    };
  });

  const filteredAppointments = appointments.filter((item) => {
    if (!hasRange) {
      return true;
    }
    if (start && item.appointmentDate < start) {
      return false;
    }
    if (end && item.appointmentDate > end) {
      return false;
    }
    if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) {
      return false;
    }
    return true;
  });

  const serviceMap = new Map<string, ServiceAggregateRow>();
  const branchMap = new Map<string, BranchAggregateRow>();

  for (const row of filteredAppointments) {
    const service = serviceMap.get(row.serviceName) ?? {
      service: row.serviceName,
      appointments: 0,
      completed: 0,
      gross: 0,
      collected: 0,
    };
    service.appointments += 1;
    service.gross += row.servicePrice;
    service.collected += row.paidAmount;
    if (row.status === "completed") {
      service.completed += 1;
    }
    serviceMap.set(row.serviceName, service);

    const branch = branchMap.get(row.branchName) ?? {
      branch: row.branchName,
      appointments: 0,
    };
    branch.appointments += 1;
    branchMap.set(row.branchName, branch);
  }

  const services = Array.from(serviceMap.values()).sort((a, b) => b.appointments - a.appointments);
  const branches = Array.from(branchMap.values()).sort((a, b) => b.appointments - a.appointments);

  const totalAppointments = services.reduce((sum, row) => sum + row.appointments, 0);
  const totalCollected = services.reduce((sum, row) => sum + row.collected, 0);
  const topService = services[0]?.service ?? "N/A";
  const maxServiceAppointments = Math.max(...services.map((row) => row.appointments), 1);
  const maxServiceCollected = Math.max(...services.map((row) => row.collected), 1);
  const maxBranchAppointments = Math.max(...branches.map((row) => row.appointments), 1);

  const topServicesForGraph = services.slice(0, 8);
  const topBranchesForGraph = branches.slice(0, 8);

  const servicePageSize = 8;
  const branchPageSize = 6;

  const totalServicePages = Math.max(1, Math.ceil(services.length / servicePageSize));
  const currentServicePage = Math.min(servicePage, totalServicePages);
  const pagedServices = services.slice(
    (currentServicePage - 1) * servicePageSize,
    (currentServicePage - 1) * servicePageSize + servicePageSize,
  );

  const totalBranchPages = Math.max(1, Math.ceil(branches.length / branchPageSize));
  const currentBranchPage = Math.min(branchPage, totalBranchPages);
  const pagedBranches = branches.slice(
    (currentBranchPage - 1) * branchPageSize,
    (currentBranchPage - 1) * branchPageSize + branchPageSize,
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Services Report</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Performance by service type and branch activity.</p>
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
              href="/dashboard/admin/reports/services"
              className="inline-flex h-10 items-center rounded-lg border border-[#d8e3f1] px-4 text-sm font-medium text-[#445a75]"
            >
              Reset
            </Link>
          </div>
        </form>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Tracked Appointments</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{totalAppointments}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Collected Revenue</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{formatCurrency(totalCollected)}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Top Service</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{topService}</p>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Service Demand Graph</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Top services by appointment count.</p>
          <div className="mt-4">
            <BarChart
              data={topServicesForGraph.map((row) => ({
                label: row.service,
                value: row.appointments,
                valueLabel: `${row.appointments} appts`,
              }))}
              emptyLabel="No service usage data found."
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Service Revenue Graph</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Collected revenue by top services.</p>
          <div className="mt-4">
            <BarChart
              data={topServicesForGraph.map((row) => ({
                label: row.service,
                value: row.collected,
                valueLabel: formatCurrency(row.collected),
              }))}
              emptyLabel="No collected revenue data found."
            />
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-[#152a49]">Branch Distribution Graph</h2>
        <p className="mt-1 text-sm text-[#6f84a0]">Appointment contribution across branches.</p>
        <div className="mt-4">
          <BarChart
            data={topBranchesForGraph.map((row) => ({
              label: row.branch,
              value: row.appointments,
              valueLabel: `${row.appointments} appts`,
            }))}
            emptyLabel="No branch activity found."
          />
        </div>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Top Services</h2>

        <div className="space-y-3 md:hidden">
          {pagedServices.length === 0 ? (
            <p className="text-sm text-[#6f84a0]">No service usage data found.</p>
          ) : (
            pagedServices.map((row) => (
              <article key={row.service} className="rounded-xl border border-[#edf2fa] bg-[#fbfdff] p-4">
                <p className="text-base font-semibold text-[#0f2544]">{row.service}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Appointments: {row.appointments}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Completed: {row.completed}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Gross: {formatCurrency(row.gross)}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Collected: {formatCurrency(row.collected)}</p>
              </article>
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#edf2fa] text-[#7b90ab]">
              <tr>
                <th className="px-3 py-2 font-medium">Service</th>
                <th className="px-3 py-2 font-medium">Appointments</th>
                <th className="px-3 py-2 font-medium">Completed</th>
                <th className="px-3 py-2 font-medium">Gross</th>
                <th className="px-3 py-2 font-medium">Collected</th>
              </tr>
            </thead>
            <tbody>
              {pagedServices.map((row) => (
                <tr key={row.service} className="border-b border-[#f1f5fb]">
                  <td className="px-3 py-3 font-medium text-[#0f2544]">{row.service}</td>
                  <td className="px-3 py-3 text-[#445a75]">{row.appointments}</td>
                  <td className="px-3 py-3 text-[#445a75]">{row.completed}</td>
                  <td className="px-3 py-3 text-[#445a75]">{formatCurrency(row.gross)}</td>
                  <td className="px-3 py-3 text-[#445a75]">{formatCurrency(row.collected)}</td>
                </tr>
              ))}
              {pagedServices.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[#6f84a0]" colSpan={5}>
                    No service usage data found.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#edf2fa] pt-4 text-sm text-[#5f7390]">
          <p>
            Page {currentServicePage} of {totalServicePages}
          </p>
          <div className="flex items-center gap-2">
            <Link
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                sp: currentServicePage - 1,
                bp: currentBranchPage,
              })}
              aria-disabled={currentServicePage <= 1}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentServicePage <= 1
                  ? "pointer-events-none border-[#e3ebf7] text-[#a3b4c8]"
                  : "border-[#d8e3f1] text-[#445a75] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              Previous
            </Link>
            <Link
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                sp: currentServicePage + 1,
                bp: currentBranchPage,
              })}
              aria-disabled={currentServicePage >= totalServicePages}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentServicePage >= totalServicePages
                  ? "pointer-events-none border-[#e3ebf7] text-[#a3b4c8]"
                  : "border-[#d8e3f1] text-[#445a75] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              Next
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Branch Activity</h2>
        <div className="space-y-3">
          {pagedBranches.length === 0 ? (
            <p className="text-sm text-[#6f84a0]">No branch activity found.</p>
          ) : (
            pagedBranches.map((row) => (
              <div
                key={row.branch}
                className="flex items-center justify-between rounded-xl border border-[#edf2fa] bg-[#fbfdff] px-4 py-3"
              >
                <p className="font-medium text-[#1d314d]">{row.branch}</p>
                <p className="font-semibold text-[#0f2544]">{row.appointments} appointments</p>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#edf2fa] pt-4 text-sm text-[#5f7390]">
          <p>
            Page {currentBranchPage} of {totalBranchPages}
          </p>
          <div className="flex items-center gap-2">
            <Link
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                sp: currentServicePage,
                bp: currentBranchPage - 1,
              })}
              aria-disabled={currentBranchPage <= 1}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentBranchPage <= 1
                  ? "pointer-events-none border-[#e3ebf7] text-[#a3b4c8]"
                  : "border-[#d8e3f1] text-[#445a75] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              Previous
            </Link>
            <Link
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                sp: currentServicePage,
                bp: currentBranchPage + 1,
              })}
              aria-disabled={currentBranchPage >= totalBranchPages}
              className={[
                "inline-flex h-9 items-center rounded-lg border px-3",
                currentBranchPage >= totalBranchPages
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
