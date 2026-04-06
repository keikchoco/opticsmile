import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageRole, type Role } from "@/lib/types";

const allowedRoles: Role[] = ["patient", "dentist", "staff", "admin"];

function asObjectId(id: string | null | undefined) {
  if (!id) {
    return null;
  }
  if (!ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const userId = String(id).trim();
  const userObjectId = asObjectId(userId);
  if (!userObjectId) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const role = String(body?.role ?? "patient") as Role;
  const phone = String(body?.phone ?? "").trim();
  const branchIdRaw = body?.branchId ? String(body.branchId).trim() : null;
  const password = body?.password ? String(body.password).trim() : "";
  const disabled = typeof body?.disabled === "boolean" ? body.disabled : undefined;

  if (!name || !email) {
    return NextResponse.json({ error: "Name and email are required." }, { status: 400 });
  }

  if (!allowedRoles.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  if (session.role === "staff" && role === "admin") {
    return NextResponse.json({ error: "Staff cannot assign admin role." }, { status: 403 });
  }

  if (!canManageRole(session.role, role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (password && password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const effectiveBranchId = session.role === "staff" ? session.branchId : branchIdRaw;
  const branchObjectId = asObjectId(effectiveBranchId);
  if (effectiveBranchId && !branchObjectId) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  if (session.role === "staff" && !branchObjectId) {
    return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
  }

  const db = await getDb();

  const existingUser = await db
    .collection("users")
    .findOne(
      { _id: userObjectId, deleted_at: { $exists: false } },
      { projection: { role: 1, branch_id: 1 } },
    );
  if (!existingUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const existingRole = String(existingUser.role ?? "") as Role;

  if (!canManageRole(session.role, existingRole)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.role === "staff") {
    const existingBranchId =
      existingUser.branch_id instanceof ObjectId ? existingUser.branch_id.toHexString() : null;
    if (!session.branchId || existingBranchId !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (existingRole === "admin") {
      return NextResponse.json({ error: "Staff cannot update admin users." }, { status: 403 });
    }
  }

  if (existingRole === "admin" && role !== "admin") {
    const adminCount = await db
      .collection("users")
      .countDocuments({ role: "admin", deleted_at: { $exists: false } });
    if (adminCount <= 1) {
      return NextResponse.json(
        { error: "At least one admin account must always exist." },
        { status: 409 },
      );
    }
  }

  const duplicate = await db.collection("users").findOne({
    _id: { $ne: userObjectId },
    deleted_at: { $exists: false },
    email: { $regex: `^${escapeRegExp(email)}$`, $options: "i" },
  });
  if (duplicate) {
    return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
  }

  const updatePayload: {
    name: string;
    email: string;
    role: Role;
    phone: string;
    branch_id: ObjectId | null;
    disabled?: boolean;
    password?: string;
  } = {
    name,
    email,
    role,
    phone,
    branch_id: branchObjectId,
  };

  if (disabled !== undefined) {
    if (session.id === userId && disabled === true) {
      return NextResponse.json({ error: "You cannot disable your own account." }, { status: 400 });
    }
    updatePayload.disabled = disabled;
  }

  if (password) {
    updatePayload.password = await bcrypt.hash(password, 10);
  }

  const result = await db.collection("users").updateOne(
    { _id: userObjectId, deleted_at: { $exists: false } },
    { $set: updatePayload },
  );
  if (result.matchedCount === 0) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const userId = String(id).trim();
  const userObjectId = asObjectId(userId);
  if (!userObjectId) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  if (session.id === userId) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const db = await getDb();

  const existingUser = await db
    .collection("users")
    .findOne(
      { _id: userObjectId, deleted_at: { $exists: false } },
      { projection: { name: 1, role: 1, branch_id: 1 } },
    );
  if (!existingUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const existingRole = String(existingUser.role ?? "");

  if (!canManageRole(session.role, existingRole as Role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (session.role === "staff") {
    const existingBranchId =
      existingUser.branch_id instanceof ObjectId ? existingUser.branch_id.toHexString() : null;
    if (!session.branchId || existingBranchId !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (existingRole === "admin") {
      return NextResponse.json({ error: "Staff cannot delete admin users." }, { status: 403 });
    }
  }

  if (existingRole === "admin") {
    const adminCount = await db
      .collection("users")
      .countDocuments({ role: "admin", deleted_at: { $exists: false } });
    if (adminCount <= 1) {
      return NextResponse.json(
        { error: "At least one admin account must always exist." },
        { status: 409 },
      );
    }
  }

  const deletedByValue = ObjectId.isValid(session.id) ? new ObjectId(session.id) : session.id;
  const preservedName = String(existingUser.name ?? "").trim();

  const result = await db.collection("users").updateOne(
    { _id: userObjectId, deleted_at: { $exists: false } },
    {
      $set: {
        name: preservedName || "Deleted User",
        deleted_name: preservedName || "Deleted User",
        disabled: true,
        deleted_at: new Date(),
        deleted_by: deletedByValue,
      },
      $unset: {
        email: "",
        password: "",
        phone: "",
        branch_id: "",
      },
    },
  );
  if (result.matchedCount === 0) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
