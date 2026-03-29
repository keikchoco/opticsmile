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
  const serviceId = String(id).trim();
  if (!serviceId || !ObjectId.isValid(serviceId)) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

  const db = await getDb();
  const actorValue = ObjectId.isValid(session.id) ? new ObjectId(session.id) : session.id;
  const service = await db.collection("services").findOne(
    { _id: new ObjectId(serviceId) },
    { projection: { branch_id: 1 } },
  );

  if (!service) {
    return NextResponse.json({ error: "Service not found." }, { status: 404 });
  }

  const serviceBranchId = service.branch_id instanceof ObjectId ? service.branch_id.toHexString() : null;
  if (session.role === "staff") {
    if (!session.branchId || session.branchId !== serviceBranchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const result = await db.collection("services").updateOne(
    {
      _id: new ObjectId(serviceId),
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
    return NextResponse.json({ error: "Service not found in recently deleted." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
