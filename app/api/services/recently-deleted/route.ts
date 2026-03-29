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
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const match: Record<string, unknown> = {
    deleted_at: { $exists: true },
    permanently_deleted: { $ne: true },
  };

  if (session.role === "staff") {
    const branchObjectId = asObjectId(session.branchId);
    if (!branchObjectId) {
      return NextResponse.json([]);
    }
    match.branch_id = branchObjectId;
  }

  const rows = await db
    .collection("services")
    .aggregate([
      { $match: match },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $lookup: { from: "users", localField: "deleted_by", foreignField: "_id", as: "deleted_by_user" } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$deleted_by_user", preserveNullAndEmptyArrays: true } },
      { $sort: { deleted_at: -1 } },
      { $limit: 100 },
    ])
    .toArray();

  return NextResponse.json(
    rows.map((row) => ({
      id: row._id instanceof ObjectId ? row._id.toHexString() : "",
      name: String(row.name ?? ""),
      branchId: row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : null,
      branch: String(row.branch_doc?.name ?? ""),
      price: Number(row.price ?? 0),
      durationMinutes: Number(row.duration_minutes ?? 30),
      deleted_at: row.deleted_at instanceof Date ? row.deleted_at.toISOString() : String(row.deleted_at ?? ""),
      deleted_by: row.deleted_by instanceof ObjectId ? row.deleted_by.toHexString() : String(row.deleted_by ?? ""),
      deleted_by_name: String(row.deleted_by_user?.name ?? ""),
    })),
  );
}
