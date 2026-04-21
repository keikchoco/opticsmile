import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ObjectId } from "mongodb";

type SheetValue = string | number;

function normalizePatientName(value: string) {
  return value.trim().toLowerCase();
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

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [yearText, monthText] = key.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIndex)) {
    return key;
  }
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));
}

function headerDateLabel(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "2-digit",
  }).format(date);
}

function dateOnlyLabel(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "2-digit",
  }).format(date);
}

function periodLabelFromDates(dates: Date[]) {
  if (dates.length === 0) {
    return "-- to --";
  }

  let minDate = dates[0];
  let maxDate = dates[0];
  for (const date of dates) {
    if (date.getTime() < minDate.getTime()) {
      minDate = date;
    }
    if (date.getTime() > maxDate.getTime()) {
      maxDate = date;
    }
  }

  return `${dateOnlyLabel(minDate)} to ${dateOnlyLabel(maxDate)}`;
}

function createReportSheet(options: {
  reportTitle: string;
  dataIncluded: number;
  totalLabel: string;
  totalValue: number;
  periodText: string;
  sectionTitle: string;
  tableHeaders: string[];
  tableRows: SheetValue[][];
}) {
  const rows: SheetValue[][] = [
    ["OPTICSMILE"],
    [options.reportTitle],
    ["Generation Date", headerDateLabel(new Date())],
    ["Period", options.periodText],
    ["Data Included", options.dataIncluded],
    [options.totalLabel, options.totalValue],
    [""],
    [options.sectionTitle],
    options.tableHeaders,
    ...options.tableRows,
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
    { s: { r: 7, c: 0 }, e: { r: 7, c: 4 } },
  ];
  sheet["!cols"] = [
    { wch: 26 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
  ];

  return sheet;
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const range = String(searchParams.get("range") ?? "30d");
  const startRaw = String(searchParams.get("start") ?? "");
  const endRaw = String(searchParams.get("end") ?? "");
  const branchRaw = String(searchParams.get("branch") ?? "all");
  const patientRaw = String(searchParams.get("patient") ?? "all");

  const { start, end, hasRange } = resolveRange(range, startRaw, endRaw);
  const selectedBranchObjectId = ObjectId.isValid(branchRaw) ? new ObjectId(branchRaw) : null;
  const selectedPatientName = patientRaw === "all" ? "all" : patientRaw.trim();

  const db = await getDb();

  const [selectedBranch] = await Promise.all([
    selectedBranchObjectId
      ? db.collection("branches").findOne({ _id: selectedBranchObjectId }, { projection: { name: 1 } })
      : Promise.resolve(null),
  ]);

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
          branch_id: 1,
          appointment_date: 1,
          patient_name: { $ifNull: [{ $first: "$patient_doc.name" }, "Unknown patient"] },
          service_name: { $ifNull: [{ $first: "$service_doc.name" }, "Unassigned"] },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 5000 },
    ])
    .toArray();

  const appointments = sourceRows
    .map((row) => {
      const id = row._id.toHexString();
      return {
        id,
        patientId: row.patient_id instanceof ObjectId ? row.patient_id.toHexString() : null,
        branchId: row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null,
        patientName: String(row.patient_name ?? "Unknown patient"),
        serviceName: String(row.service_name ?? "Unassigned"),
        appointmentDate: toDate(row.appointment_date, id),
      };
    })
    .filter((item) => {
      if (hasRange) {
        if (start && item.appointmentDate < start) {
          return false;
        }
        if (end && item.appointmentDate > end) {
          return false;
        }
      }

      if (selectedBranchObjectId && item.branchId !== selectedBranchObjectId.toHexString()) {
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

  const branchIds = appointments
    .map((row) => row.branchId)
    .filter((value): value is string => Boolean(value));
  const uniqueBranchIds = Array.from(new Set(branchIds));
  const branches = uniqueBranchIds.length
    ? await db
        .collection("branches")
        .find({ _id: { $in: uniqueBranchIds.map((id) => new ObjectId(id)) } }, { projection: { _id: 1, name: 1 } })
        .toArray()
    : [];
  const branchNameById = new Map(branches.map((row) => [row._id.toHexString(), String(row.name ?? "Unassigned")]));

  const monthlyMap = new Map<string, number>();
  const branchMap = new Map<string, number>();
  for (const appointment of appointments) {
    const key = monthKey(appointment.appointmentDate);
    monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + 1);

    const branchName = appointment.branchId ? (branchNameById.get(appointment.branchId) ?? "Unassigned") : "Unassigned";
    branchMap.set(branchName, (branchMap.get(branchName) ?? 0) + 1);
  }

  const monthlyRows = Array.from(monthlyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, count]) => [monthLabel(month), count] as SheetValue[]);

  const branchRows = Array.from(branchMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([branch, count]) => [branch, count] as SheetValue[]);

  const rawRows = appointments
    .sort((a, b) => b.appointmentDate.getTime() - a.appointmentDate.getTime())
    .map((row) => [
      row.id,
      row.patientName,
      row.serviceName,
      row.branchId ? (branchNameById.get(row.branchId) ?? "Unassigned") : "Unassigned",
      formatDateTime(row.appointmentDate),
    ] as SheetValue[]);

  const reportPeriod = periodLabelFromDates(appointments.map((row) => row.appointmentDate));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "APPOINTMENTS REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Total Appointments",
      totalValue: appointments.length,
      periodText: reportPeriod,
      sectionTitle: "Monthly Appointments",
      tableHeaders: ["Month", "Appointments"],
      tableRows: monthlyRows,
    }),
    "Monthly Report",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "APPOINTMENTS REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Total Appointments",
      totalValue: appointments.length,
      periodText: reportPeriod,
      sectionTitle: "Appointments by Branch",
      tableHeaders: ["Branch", "Appointments"],
      tableRows: branchRows,
    }),
    "Branch Report",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "APPOINTMENTS REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Total Appointments",
      totalValue: appointments.length,
      periodText: reportPeriod,
      sectionTitle: "Raw Data",
      tableHeaders: ["Appointment ID", "Patient", "Service", "Branch", "Date & Time"],
      tableRows: rawRows,
    }),
    "Raw Data",
  );

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const filename = `appointments-report-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
