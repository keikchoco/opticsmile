import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ObjectId } from "mongodb";

type SheetValue = string | number;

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
  currencyColumns?: number[];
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

  const totalCell = XLSX.utils.encode_cell({ r: 5, c: 1 });
  if (sheet[totalCell]) {
    sheet[totalCell].z = "#,##0.00";
  }

  const tableStartRow = 9;
  for (const columnIndex of options.currencyColumns ?? []) {
    for (let rowIndex = 0; rowIndex < options.tableRows.length; rowIndex += 1) {
      const address = XLSX.utils.encode_cell({ r: tableStartRow + rowIndex, c: columnIndex });
      if (sheet[address]) {
        sheet[address].z = "#,##0.00";
      }
    }
  }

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

  const { start, end, hasRange } = resolveRange(range, startRaw, endRaw);
  const selectedBranchObjectId = ObjectId.isValid(branchRaw) ? new ObjectId(branchRaw) : null;

  const db = await getDb();

  const pipeline: Record<string, unknown>[] = [
    {
      $match: {
        permanently_deleted: { $ne: true },
        forfeited_reason: { $ne: "downpayment_timeout" },
      },
    },
  ];

  if (selectedBranchObjectId) {
    pipeline.push({
      $match: {
        branch_id: selectedBranchObjectId,
      },
    });
  }

  pipeline.push(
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
        branch_name: 1,
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 5000 },
  );

  const sourceRows = await db
    .collection("appointments")
    .aggregate(pipeline)
    .toArray();

  const appointments = sourceRows
    .map((row) => {
      const id = row._id.toHexString();
      return {
        id,
        appointmentDate: toDate(row.appointment_date, id),
        status: String(row.status ?? "pending"),
        serviceName: String(row.service_name ?? "Unassigned"),
        servicePrice: Number(row.service_price ?? 0),
        paidAmount: Number(row.paid_amount ?? 0),
        branchName: String(row.branch_name ?? "Unassigned"),
      };
    })
    .filter((item) => {
      if (!hasRange) {
        return true;
      }
      if (start && item.appointmentDate < start) {
        return false;
      }
      if (end && item.appointmentDate > end) {
        return false;
      }
      return true;
    });

  const monthlyMap = new Map<string, { totalRevenue: number; appointments: number }>();
  const branchMap = new Map<string, { totalRevenue: number; appointments: number }>();

  for (const row of appointments) {
    const monthlyKey = monthKey(row.appointmentDate);
    const monthly = monthlyMap.get(monthlyKey) ?? {
      totalRevenue: 0,
      appointments: 0,
    };
    monthly.totalRevenue += row.paidAmount;
    monthly.appointments += 1;
    monthlyMap.set(monthlyKey, monthly);

    const branch = branchMap.get(row.branchName) ?? {
      totalRevenue: 0,
      appointments: 0,
    };
    branch.totalRevenue += row.paidAmount;
    branch.appointments += 1;
    branchMap.set(row.branchName, branch);
  }

  const monthlyRows = Array.from(monthlyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, values]) => [monthLabel(month), values.totalRevenue, values.appointments] as SheetValue[]);

  const branchRows = Array.from(branchMap.entries())
    .sort((a, b) => b[1].totalRevenue - a[1].totalRevenue)
    .map(([branch, values]) => [branch, values.totalRevenue, values.appointments] as SheetValue[]);

  const rawRows = appointments
    .sort((a, b) => b.appointmentDate.getTime() - a.appointmentDate.getTime())
    .map((row) => [
      row.id,
      row.appointmentDate.toISOString(),
      row.branchName,
      row.serviceName,
      row.status,
      row.servicePrice,
      row.paidAmount,
    ] as SheetValue[]);

  const totalCollected = appointments.reduce((sum, row) => sum + row.paidAmount, 0);
  const reportPeriod = periodLabelFromDates(appointments.map((row) => row.appointmentDate));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "SERVICES REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Collected Revenue",
      totalValue: totalCollected,
      periodText: reportPeriod,
      sectionTitle: "Monthly Revenue",
      tableHeaders: ["Month", "Revenue (PHP)", "Appointments"],
      tableRows: monthlyRows,
      currencyColumns: [1],
    }),
    "Monthly Report",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "SERVICES REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Collected Revenue",
      totalValue: totalCollected,
      periodText: reportPeriod,
      sectionTitle: "Revenue by Branch",
      tableHeaders: ["Branch", "Revenue (PHP)", "Appointments"],
      tableRows: branchRows,
      currencyColumns: [1],
    }),
    "Branch Report",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    createReportSheet({
      reportTitle: "SERVICES REPORT",
      dataIncluded: appointments.length,
      totalLabel: "Collected Revenue",
      totalValue: totalCollected,
      periodText: reportPeriod,
      sectionTitle: "Raw Data",
      tableHeaders: ["Appointment ID", "Date", "Branch", "Service", "Status", "Price (PHP)", "Paid (PHP)"],
      tableRows: rawRows,
      currencyColumns: [5, 6],
    }),
    "Raw Data",
  );

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const filename = `services-report-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
