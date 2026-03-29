import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

function asObjectId(id: string | null | undefined) {
  if (!id || !ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

export async function GET() {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const match: Record<string, unknown> = {
    status: "cancelled",
    deleted_at: { $exists: true, $ne: null },
    permanently_deleted: { $ne: true },
  };

  if (session.role === "staff") {
    const branchId = asObjectId(session.branchId);
    if (!branchId) {
      return NextResponse.json([]);
    }
    match.branch_id = branchId;
  }

  if (session.role === "dentist") {
    const dentistId = asObjectId(session.id);
    if (!dentistId) {
      return NextResponse.json([]);
    }
    match.dentist_id = dentistId;
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: match },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "users", localField: "deleted_by", foreignField: "_id", as: "deleted_by_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $unwind: { path: "$patient_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$dentist_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$deleted_by_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $sort: { deleted_at: -1 } },
      { $limit: 100 },
    ])
    .toArray();

  const items = rows.map((row) => ({
    id: row._id instanceof ObjectId ? row._id.toHexString() : "",
    appointment_date: String(row.appointment_date ?? ""),
    deleted_at: row.deleted_at instanceof Date ? row.deleted_at.toISOString() : String(row.deleted_at ?? ""),
    patient: String(row.patient_user?.name ?? ""),
    dentist: String(row.dentist_user?.name ?? ""),
    branch: String(row.branch_doc?.name ?? ""),
    deleted_by: row.deleted_by instanceof ObjectId ? row.deleted_by.toHexString() : String(row.deleted_by ?? ""),
    deleted_by_name: String(row.deleted_by_user?.name ?? ""),
    previous_status: String(row.deleted_previous_status ?? "pending"),
  }));

  return NextResponse.json(items);
}
