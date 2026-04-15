import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { BarChart, LineChart } from "@/components/dashboard/ReportCharts";
import { ObjectId } from "mongodb";
import Link from "next/link";
import AppointmentsReportFilters from "./AppointmentsReportFilters";

type SearchParams = {
  range?: string | string[];
  start?: string | string[];
  end?: string | string[];
  branch?: string | string[];
  patient?: string | string[];
  p?: string | string[];
};

type BranchOption = {
  id: string;
  name: string;
};

type PatientOption = {
  name: string;
};

type AppointmentRow = {
  id: string;
  patientName: string;
  serviceName: string;
  appointmentDate: Date;
  branchId: string | null;
};

function normalizePatientName(value: string) {
  return value.trim().toLowerCase();
}

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function pageNum(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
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

function buildHref(params: {
  range: string;
  start: string;
  end: string;
  branch: string;
  patient: string;
  p?: number;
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
  if (params.patient && params.patient !== "all") {
    qs.set("patient", params.patient);
  }
  if (params.p && params.p > 1) {
    qs.set("p", String(params.p));
  }
  const suffix = qs.toString();
  return suffix ? `/dashboard/admin/reports/appointments?${suffix}` : "/dashboard/admin/reports/appointments";
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateLabel(dateIso: string) {
  const date = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return dateIso;
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default async function AdminAppointmentsReportPage({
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
  const patientRaw = single(resolvedParams.patient) ?? "all";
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

  const sourceRows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          permanently_deleted: { $ne: true },
          forfeited_reason: { $ne: "downpayment_timeout" },
        },
      },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_doc" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      {
        $project: {
          _id: 1,
          patient_id: 1,
          appointment_date: 1,
          branch_id: 1,
          patient_name: { $ifNull: [{ $first: "$patient_doc.name" }, "Unknown patient"] },
          service_name: { $ifNull: [{ $first: "$service_doc.name" }, "Unassigned"] },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 4000 },
    ])
    .toArray();

  const appointments: AppointmentRow[] = sourceRows.map((row) => {
    const id = row._id.toHexString();
    return {
      id,
      patientName: String(row.patient_name ?? "Unknown patient"),
      serviceName: String(row.service_name ?? "Unassigned"),
      appointmentDate: toDate(row.appointment_date, id),
      branchId: row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null,
    };
  });

  const patientScopeAppointments = appointments.filter((item) => {
    if (hasRange) {
      if (start && item.appointmentDate < start) {
        return false;
      }
      if (end && item.appointmentDate > end) {
        return false;
      }
    }

    if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) {
      return false;
    }

    return true;
  });

  const uniquePatientsByName = new Map<string, string>();
  for (const row of patientScopeAppointments) {
    const name = row.patientName.trim();
    if (!name || normalizePatientName(name) === "unknown patient") {
      continue;
    }
    const key = normalizePatientName(name);
    if (!uniquePatientsByName.has(key)) {
      uniquePatientsByName.set(key, name);
    }
  }

  const patientOptions: PatientOption[] = Array.from(uniquePatientsByName.values())
    .sort((a, b) => a.localeCompare(b, "en-PH"))
    .map((name) => ({ name }));

  const selectedPatientName =
    patientRaw === "all"
      ? "all"
      : patientOptions.find((patient) => normalizePatientName(patient.name) === normalizePatientName(patientRaw))?.name ??
        "all";

  const filteredAppointments = appointments.filter((item) => {
    if (hasRange) {
      if (start && item.appointmentDate < start) {
        return false;
      }
      if (end && item.appointmentDate > end) {
        return false;
      }
    }

    if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) {
      return false;
    }

    if (
      selectedPatientName !== "all" &&
      normalizePatientName(item.patientName) !== normalizePatientName(selectedPatientName)
    ) {
      return false;
    }

    return true;
  });

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedRows = filteredAppointments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const totalAppointments = filteredAppointments.length;
  const uniquePatients = new Set(filteredAppointments.map((item) => normalizePatientName(item.patientName))).size;
  const uniqueServices = new Set(filteredAppointments.map((item) => item.serviceName.trim().toLowerCase())).size;

  const byDateMap = new Map<string, number>();
  for (const item of filteredAppointments) {
    const key = dateKey(item.appointmentDate);
    byDateMap.set(key, (byDateMap.get(key) ?? 0) + 1);
  }
  const appointmentsTrendData = Array.from(byDateMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([key, value]) => ({ label: dateLabel(key), value, valueLabel: `${value}` }));

  const byServiceMap = new Map<string, number>();
  for (const item of filteredAppointments) {
    const key = item.serviceName.trim() || "Unassigned";
    byServiceMap.set(key, (byServiceMap.get(key) ?? 0) + 1);
  }
  const topServicesData = Array.from(byServiceMap.entries())
    .map(([label, value]) => ({ label, value, valueLabel: `${value}` }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const byPatientMap = new Map<string, number>();
  for (const item of filteredAppointments) {
    const key = item.patientName.trim() || "Unknown patient";
    byPatientMap.set(key, (byPatientMap.get(key) ?? 0) + 1);
  }
  const topPatientsData = Array.from(byPatientMap.entries())
    .map(([label, value]) => ({ label, value, valueLabel: `${value}` }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Appointments Report</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Appointment records with patient, service, and schedule details.
        </p>
      </div>

      <AppointmentsReportFilters
        range={range}
        start={startRaw}
        end={endRaw}
        branch={selectedBranchId}
        patient={selectedPatientName}
        branchOptions={branchOptions}
        patientOptions={patientOptions}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Appointments</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{totalAppointments}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Patients</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{uniquePatients}</p>
        </article>
        <article className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8aa0bc]">Services</p>
          <p className="mt-2 text-2xl font-semibold text-[#0f2544]">{uniqueServices}</p>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Appointment Trend</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Daily appointment volume for the selected range (up to 14 points).</p>
          <div className="mt-4">
            <LineChart data={appointmentsTrendData} emptyLabel="No appointment trend data available." />
          </div>
        </section>

        <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-[#152a49]">Top Services</h2>
          <p className="mt-1 text-sm text-[#6f84a0]">Most booked services within the applied filters.</p>
          <div className="mt-4">
            <BarChart data={topServicesData} emptyLabel="No service distribution data available." />
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-[#152a49]">Most Active Patients</h2>
        <p className="mt-1 text-sm text-[#6f84a0]">Patients with the highest number of appointments in this view.</p>
        <div className="mt-4">
          <BarChart data={topPatientsData} emptyLabel="No patient distribution data available." />
        </div>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-[#152a49]">Appointment Records</h2>

        <div className="space-y-3 md:hidden">
          {pagedRows.length === 0 ? (
            <p className="text-sm text-[#6f84a0]">No appointments found for the selected filters.</p>
          ) : (
            pagedRows.map((row) => (
              <article key={row.id} className="rounded-xl border border-[#edf2fa] bg-[#fbfdff] p-4">
                <p className="text-base font-semibold text-[#0f2544]">{row.patientName}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Service: {row.serviceName}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Date &amp; Time: {formatDateTime(row.appointmentDate)}</p>
              </article>
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#edf2fa] text-[#7b90ab]">
              <tr>
                <th className="px-3 py-2 font-medium">Patient Name</th>
                <th className="px-3 py-2 font-medium">Service Booked</th>
                <th className="px-3 py-2 font-medium">Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((row) => (
                <tr key={row.id} className="border-b border-[#f1f5fb]">
                  <td className="px-3 py-3 font-medium text-[#0f2544]">{row.patientName}</td>
                  <td className="px-3 py-3 text-[#445a75]">{row.serviceName}</td>
                  <td className="px-3 py-3 text-[#445a75]">{formatDateTime(row.appointmentDate)}</td>
                </tr>
              ))}
              {pagedRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[#6f84a0]" colSpan={3}>
                    No appointments found for the selected filters.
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
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                patient: selectedPatientName,
                p: currentPage - 1,
              })}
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
              href={buildHref({
                range,
                start: startRaw,
                end: endRaw,
                branch: selectedBranchId,
                patient: selectedPatientName,
                p: currentPage + 1,
              })}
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
