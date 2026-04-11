import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ObjectId } from "mongodb";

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
  const selectedBranchName = selectedBranchObjectId
    ? String(
        (await db.collection("branches").findOne({ _id: selectedBranchObjectId }, { projection: { name: 1 } }))?.name ??
          "Unknown branch",
      )
    : "All branches";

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

  const serviceMap = new Map<
    string,
    { service: string; appointments: number; completed: number; gross: number; collected: number }
  >();
  const branchMap = new Map<string, { branch: string; appointments: number }>();

  for (const row of appointments) {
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

  const summaryRows = [
    { Metric: "Range", Value: range },
    { Metric: "Start", Value: startRaw || "-" },
    { Metric: "End", Value: endRaw || "-" },
    { Metric: "Branch", Value: selectedBranchName },
    { Metric: "Tracked Appointments", Value: appointments.length },
    { Metric: "Distinct Services", Value: services.length },
    { Metric: "Distinct Branches", Value: branches.length },
    { Metric: "Collected Revenue", Value: services.reduce((sum, row) => sum + row.collected, 0) },
  ];

  const appointmentRows = appointments.map((row) => ({
    ID: row.id,
    Date: row.appointmentDate.toISOString(),
    Status: row.status,
    Service: row.serviceName,
    Branch: row.branchName,
    Price: row.servicePrice,
    Paid: row.paidAmount,
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), "Summary");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(services), "Top Services");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(branches), "Branches");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(appointmentRows), "Appointments");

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
