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

export async function GET() {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const staffBranchObjectId = session.role === "staff" ? asObjectId(session.branchId) : null;
  if (session.role === "staff" && !staffBranchObjectId) {
    return NextResponse.json([]);
  }

  const filter = session.role === "admin"
    ? { deleted_at: { $exists: false } }
    : { branch_id: staffBranchObjectId, deleted_at: { $exists: false } };

  const userDocs = await db.collection("users").find(filter).sort({ name: 1 }).limit(500).toArray();

  const users = userDocs.map((user) => ({
    id: user._id.toHexString(),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: String(user.role ?? "patient"),
    phone: String(user.phone ?? ""),
    branchId: user.branch_id instanceof ObjectId ? user.branch_id.toHexString() : null,
    disabled: user.disabled === true,
  }));

  return NextResponse.json(users);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const password = String(body?.password ?? "").trim();
  const role = String(body?.role ?? "patient") as Role;
  const phone = String(body?.phone ?? "").trim();
  const branchIdRaw = body?.branchId ? String(body.branchId).trim() : null;

  if (!name || !email || !password) {
    return NextResponse.json({ error: "Name, email, and password are required." }, { status: 400 });
  }

  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  if (!allowedRoles.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  if (session.role === "staff" && role === "admin") {
    return NextResponse.json({ error: "Staff cannot create admin users." }, { status: 403 });
  }

  if (!canManageRole(session.role, role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
  const duplicate = await db.collection("users").findOne({
    deleted_at: { $exists: false },
    email: { $regex: `^${escapeRegExp(email)}$`, $options: "i" },
  });
  if (duplicate) {
    return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
  }

  const hash = await bcrypt.hash(password, 10);
  const result = await db.collection("users").insertOne({
    name,
    email,
    password: hash,
    role,
    phone,
    branch_id: branchObjectId,
    disabled: false,
  });

  return NextResponse.json({ ok: true, id: result.insertedId.toHexString() });
}
