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

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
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

  const rows = await db
    .collection("payments")
    .find(
      { provider: { $ne: "discount" } },
      { projection: { _id: 1, amount: 1, status: 1, created_at: 1, appointment_id: 1 } },
    )
    .sort({ _id: -1 })
    .limit(5000)
    .toArray();

  const appointmentIds = rows
    .map((row) => (row.appointment_id instanceof ObjectId ? row.appointment_id : null))
    .filter((value): value is ObjectId => Boolean(value));

  const appointments = appointmentIds.length
    ? await db
        .collection("appointments")
        .find(
          { _id: { $in: appointmentIds } },
          { projection: { _id: 1, branch_id: 1 } },
        )
        .toArray()
    : [];

  const branchIds = appointments
    .map((row) => (row.branch_id instanceof ObjectId ? row.branch_id : null))
    .filter((value): value is ObjectId => Boolean(value));

  const branches = branchIds.length
    ? await db
        .collection("branches")
        .find({ _id: { $in: branchIds } }, { projection: { _id: 1, name: 1 } })
        .toArray()
    : [];

  const branchNameById = new Map(branches.map((row) => [row._id.toHexString(), String(row.name ?? "Unassigned")]));
  const appointmentBranchById = new Map(
    appointments.map((row) => [
      row._id.toHexString(),
      row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null,
    ]),
  );

  const payments = rows
    .map((row) => {
      const id = row._id.toHexString();
      const appointmentId = row.appointment_id instanceof ObjectId ? row.appointment_id.toHexString() : null;
      const branchId = appointmentId ? appointmentBranchById.get(appointmentId) ?? null : null;
      return {
        id,
        amount: Number(row.amount ?? 0),
        status: String(row.status ?? "unknown"),
        createdAt: toDate(row.created_at, id),
        branchId,
        branchName: branchId ? branchNameById.get(branchId) ?? "Unassigned" : "Unassigned",
      };
    })
    .filter((item) => {
      if (!hasRange) {
        return true;
      }
      if (start && item.createdAt < start) {
        return false;
      }
      if (end && item.createdAt > end) {
        return false;
      }
      if (selectedBranchObjectId && item.branchId !== selectedBranchObjectId.toHexString()) {
        return false;
      }
      return true;
    });

  const totalRevenue = payments.reduce((sum, item) => sum + item.amount, 0);
  const paidEntries = payments.filter((item) => item.status.toLowerCase() === "paid").length;
  const pendingEntries = payments.length - paidEntries;
  const averagePayment = payments.length > 0 ? totalRevenue / payments.length : 0;

  const monthlyMap = new Map<string, number>();
  for (const payment of payments) {
    const key = monthKey(payment.createdAt);
    monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + payment.amount);
  }

  const monthlyRows = Array.from(monthlyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, total]) => ({ month, total }));

  const summaryRows = [
    { Metric: "Range", Value: range },
    { Metric: "Start", Value: startRaw || "-" },
    { Metric: "End", Value: endRaw || "-" },
    { Metric: "Branch", Value: selectedBranchName },
    { Metric: "Total Revenue", Value: totalRevenue },
    { Metric: "Average Payment", Value: averagePayment },
    { Metric: "Paid Entries", Value: paidEntries },
    { Metric: "Pending Entries", Value: pendingEntries },
    { Metric: "Record Count", Value: payments.length },
  ];

  const paymentRows = payments.map((payment) => ({
    ID: payment.id,
    Amount: payment.amount,
    Status: payment.status,
    Branch: payment.branchName,
    Date: payment.createdAt.toISOString(),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), "Summary");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(monthlyRows), "Monthly");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(paymentRows), "Payments");

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const filename = `revenue-report-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
