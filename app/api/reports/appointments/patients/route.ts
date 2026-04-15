import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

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

function normalizePatientName(value: string) {
  return value.trim().toLowerCase();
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
  const selectedBranchId = ObjectId.isValid(branchRaw) ? branchRaw : "all";

  const db = await getDb();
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
      {
        $project: {
          _id: 1,
          appointment_date: 1,
          branch_id: 1,
          patient_name: { $ifNull: [{ $first: "$patient_doc.name" }, "Unknown patient"] },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 4000 },
    ])
    .toArray();

  const uniquePatientsByName = new Map<string, string>();
  for (const row of sourceRows) {
    const id = row._id.toHexString();
    const appointmentDate = toDate(row.appointment_date, id);
    const branchId = row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null;

    if (hasRange) {
      if (start && appointmentDate < start) {
        continue;
      }
      if (end && appointmentDate > end) {
        continue;
      }
    }

    if (selectedBranchId !== "all" && branchId !== selectedBranchId) {
      continue;
    }

    const name = String(row.patient_name ?? "").trim();
    if (!name || normalizePatientName(name) === "unknown patient") {
      continue;
    }

    const key = normalizePatientName(name);
    if (!uniquePatientsByName.has(key)) {
      uniquePatientsByName.set(key, name);
    }
  }

  const patients = Array.from(uniquePatientsByName.values()).sort((a, b) => a.localeCompare(b, "en-PH"));
  return NextResponse.json({ patients }, { headers: { "Cache-Control": "no-store" } });
}
