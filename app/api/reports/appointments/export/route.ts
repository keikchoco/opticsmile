import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ObjectId } from "mongodb";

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

  const summaryRows = [
    { Metric: "Range", Value: range },
    { Metric: "Start", Value: startRaw || "-" },
    { Metric: "End", Value: endRaw || "-" },
    { Metric: "Branch", Value: String(selectedBranch?.name ?? "All branches") },
    { Metric: "Patient", Value: selectedPatientName === "all" ? "All patients" : selectedPatientName },
    { Metric: "Record Count", Value: appointments.length },
  ];

  const appointmentRows = appointments.map((row) => ({
    "Patient Name": row.patientName,
    "Service Booked": row.serviceName,
    "Date & Time": formatDateTime(row.appointmentDate),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), "Summary");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(appointmentRows), "Appointments");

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
