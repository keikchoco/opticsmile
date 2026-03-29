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

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const serviceObjectId = asObjectId(String(id).trim());
  if (!serviceObjectId) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

  const db = await getDb();
  const service = await db.collection("services").findOne(
    { _id: serviceObjectId },
    { projection: { name: 1, branch_id: 1, deleted_at: 1, permanently_deleted: 1 } },
  );
  if (!service) {
    return NextResponse.json({ error: "Service not found." }, { status: 404 });
  }

  if (service.permanently_deleted === true) {
    return NextResponse.json({ error: "Service is permanently deleted." }, { status: 400 });
  }

  if (!(service.deleted_at instanceof Date || service.deleted_at)) {
    return NextResponse.json({ error: "Service is not deleted." }, { status: 400 });
  }

  const branchId = service.branch_id instanceof ObjectId ? service.branch_id : null;
  if (!branchId) {
    return NextResponse.json({ error: "Service has invalid branch linkage." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId || session.branchId !== branchId.toHexString()) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const duplicate = await db.collection("services").findOne({
    _id: { $ne: serviceObjectId },
    branch_id: branchId,
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(String(service.name ?? "").trim())}$`, $options: "i" },
  });

  if (duplicate) {
    return NextResponse.json({ error: "Cannot restore service because an active service with the same name exists in this branch." }, { status: 409 });
  }

  await db.collection("services").updateOne(
    { _id: serviceObjectId },
    { $unset: { deleted_at: "" } },
  );

  return NextResponse.json({ ok: true });
}
