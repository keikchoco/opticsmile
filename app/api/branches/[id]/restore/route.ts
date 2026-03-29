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
  const branchObjectId = asObjectId(String(id).trim());
  if (!branchObjectId) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  if (session.role === "staff" && session.branchId !== branchObjectId.toHexString()) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const branch = await db.collection("branches").findOne(
    { _id: branchObjectId },
    { projection: { name: 1, deleted_at: 1, permanently_deleted: 1 } },
  );
  if (!branch) {
    return NextResponse.json({ error: "Branch not found." }, { status: 404 });
  }

  if (branch.permanently_deleted === true) {
    return NextResponse.json({ error: "Branch is permanently deleted." }, { status: 400 });
  }

  if (!(branch.deleted_at instanceof Date || branch.deleted_at)) {
    return NextResponse.json({ error: "Branch is not deleted." }, { status: 400 });
  }

  const duplicate = await db.collection("branches").findOne({
    _id: { $ne: branchObjectId },
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(String(branch.name ?? "").trim())}$`, $options: "i" },
  });

  if (duplicate) {
    return NextResponse.json({ error: "Cannot restore branch because an active branch with the same name exists." }, { status: 409 });
  }

  await db.collection("branches").updateOne(
    { _id: branchObjectId },
    { $unset: { deleted_at: "" } },
  );

  return NextResponse.json({ ok: true });
}
