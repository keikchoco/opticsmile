import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import Link from "next/link";

type SearchParams = {
  range?: string | string[];
  start?: string | string[];
  end?: string | string[];
  p?: string | string[];
};

type PaymentRow = {
  id: string;
  amount: number;
  status: string;
  createdAt: Date;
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

function buildHref(params: { range: string; start: string; end: string; p?: number }) {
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
  if (params.p && params.p > 1) {
    qs.set("p", String(params.p));
  }
  const suffix = qs.toString();
  return suffix ? `/dashboard/admin/reports/revenue?${suffix}` : "/dashboard/admin/reports/revenue";
}

function buildExportHref(params: { range: string; start: string; end: string }) {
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
  const page = pageNum(single(resolvedParams.p));

  const { start, end, hasRange } = resolveRange(range, startRaw, endRaw);

  const db = await getDb();
  const rows = await db
    .collection("payments")
    .find({}, { projection: { _id: 1, amount: 1, status: 1, created_at: 1 } })
    .sort({ _id: -1 })
    .limit(1200)
    .toArray();

  const allPayments: PaymentRow[] = rows.map((row) => {
    const id = row._id.toHexString();
    const createdAt = toDate(row.created_at, id);
    return {
      id,
      amount: Number(row.amount ?? 0),
      status: String(row.status ?? "unknown"),
      createdAt,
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
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 6)
    .map(([key, total]) => ({ key, total }));

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(payments.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const pagedPayments = payments.slice(startIndex, startIndex + pageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Revenue Report</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Snapshot of payment flow and month-to-month totals.</p>
      </div>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" method="get">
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

          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
            <button
              type="submit"
              className="h-10 flex-1 rounded-lg bg-[#1a73e8] px-4 text-sm font-medium text-white transition hover:bg-[#1767cf]"
            >
              Apply
            </button>
            <Link
              href={buildExportHref({ range, start: startRaw, end: endRaw })}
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
                <p className="font-medium text-[#1d314d]">{row.key}</p>
                <p className="font-semibold text-[#0f2544]">{formatCurrency(row.total)}</p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Recent Payments</h2>

        <div className="space-y-3 md:hidden">
          {pagedPayments.map((payment) => (
            <article key={payment.id} className="rounded-xl border border-[#edf2fa] bg-[#fbfdff] p-4">
              <p className="text-base font-semibold text-[#0f2544]">{formatCurrency(payment.amount)}</p>
              <p className="mt-1 text-sm text-[#5f7390]">Status: {payment.status}</p>
              <p className="mt-1 text-sm text-[#5f7390]">{payment.createdAt.toLocaleDateString()}</p>
            </article>
          ))}
          {pagedPayments.length === 0 ? <p className="text-sm text-[#6f84a0]">No payments in this range.</p> : null}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#edf2fa] text-[#7b90ab]">
              <tr>
                <th className="px-3 py-2 font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {pagedPayments.map((payment) => (
                <tr key={payment.id} className="border-b border-[#f1f5fb]">
                  <td className="px-3 py-3 font-medium text-[#0f2544]">{formatCurrency(payment.amount)}</td>
                  <td className="px-3 py-3 text-[#445a75]">{payment.status}</td>
                  <td className="px-3 py-3 text-[#445a75]">{payment.createdAt.toLocaleDateString()}</td>
                </tr>
              ))}
              {pagedPayments.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[#6f84a0]" colSpan={3}>
                    No payments in this range.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#edf2fa] pt-4 text-sm text-[#5f7390]">
          <p>
            Page {currentPage} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Link
              href={buildHref({ range, start: startRaw, end: endRaw, p: currentPage - 1 })}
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
              href={buildHref({ range, start: startRaw, end: endRaw, p: currentPage + 1 })}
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
