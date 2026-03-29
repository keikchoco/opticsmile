import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const branchId = String(id).trim();
  if (!branchId || !ObjectId.isValid(branchId)) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  if (session.role === "staff" && session.branchId !== branchId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const actorValue = ObjectId.isValid(session.id) ? new ObjectId(session.id) : session.id;
  const result = await db.collection("branches").updateOne(
    {
      _id: new ObjectId(branchId),
      deleted_at: { $exists: true, $ne: null },
      permanently_deleted: { $ne: true },
    },
    {
      $set: {
        permanently_deleted: true,
        permanently_deleted_at: new Date(),
        permanently_deleted_by: actorValue,
      },
    },
  );

  if (result.matchedCount === 0) {
    return NextResponse.json({ error: "Branch not found in recently deleted." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
