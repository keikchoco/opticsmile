import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { authCookieName, getSession, signSessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";

function asObjectId(id: string | null | undefined) {
  if (!id || !ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const userObjectId = asObjectId(session.id);
  if (!userObjectId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await db.collection("users").findOne(
    { _id: userObjectId, deleted_at: { $exists: false } },
    { projection: { name: 1, email: 1, phone: 1, role: 1, branch_id: 1 } },
  );

  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const branchId = user.branch_id instanceof ObjectId ? user.branch_id : null;
  let branchName: string | null = null;

  if (branchId) {
    const branch = await db.collection("branches").findOne(
      { _id: branchId },
      { projection: { name: 1 } },
    );
    branchName = String(branch?.name ?? "").trim() || null;
  }

  return NextResponse.json({
    id: user._id.toHexString(),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    phone: String(user.phone ?? ""),
    role: String(user.role ?? "patient"),
    branchId: branchId ? branchId.toHexString() : null,
    branchName,
  });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const phone = String(body?.phone ?? "").trim();
  const password = String(body?.password ?? "").trim();

  if (!name) {
    return NextResponse.json({ error: "Name is required." }, { status: 400 });
  }

  if (password && password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const db = await getDb();
  const userObjectId = asObjectId(session.id);
  if (!userObjectId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const existingUser = await db.collection("users").findOne(
    { _id: userObjectId, deleted_at: { $exists: false } },
    { projection: { email: 1 } },
  );
  if (!existingUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const updatePayload: {
    name: string;
    phone: string;
    password?: string;
  } = { name, phone };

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

  const cookieStore = await cookies();
  cookieStore.set({
    name: authCookieName(),
    value: signSessionToken({
      id: session.id,
      role: session.role,
      branchId: session.branchId,
      name,
      email: String(existingUser.email ?? session.email),
    }),
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });

  return NextResponse.json({ ok: true });
}
