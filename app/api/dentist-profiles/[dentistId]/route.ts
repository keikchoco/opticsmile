import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

function normalizeString(value: unknown) {
  return String(value ?? "").trim();
}

function asObjectId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function matchesBranch(userBranchRaw: unknown, sessionBranchId: string) {
  if (userBranchRaw instanceof ObjectId) {
    return userBranchRaw.toHexString() === sessionBranchId;
  }

  if (typeof userBranchRaw === "string") {
    const trimmed = userBranchRaw.trim();
    if (!trimmed) {
      return false;
    }

    if (ObjectId.isValid(trimmed)) {
      return new ObjectId(trimmed).toHexString() === sessionBranchId;
    }

    return trimmed === sessionBranchId;
  }

  return false;
}

export async function PUT(req: Request, context: { params: Promise<{ dentistId: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { dentistId } = await context.params;
  const targetDentistId = String(dentistId ?? "").trim();
  const targetDentistObjectId = asObjectId(targetDentistId);
  if (!targetDentistObjectId) {
    return NextResponse.json({ error: "Invalid dentist ID." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const inputPosition = normalizeString(body?.position);
  const inputBiography = normalizeString(body?.biography);

  const db = await getDb();

  const targetDentist = await db.collection("users").findOne(
    { _id: targetDentistObjectId, role: "dentist", deleted_at: { $exists: false } },
    { projection: { _id: 1, branch_id: 1 } },
  );

  if (!targetDentist) {
    return NextResponse.json({ error: "Dentist not found." }, { status: 404 });
  }

  if (session.role === "dentist" && session.id !== targetDentistId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.role === "staff") {
    if (!session.branchId || !matchesBranch(targetDentist.branch_id, session.branchId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const now = new Date().toISOString();

  const updates: Record<string, unknown> = {
    biography: inputBiography,
    updated_at: now,
  };

  if (session.role === "admin") {
    updates.position = inputPosition;
  }

  await db.collection("dentist_profiles").updateOne(
    { dentist_id: targetDentistObjectId },
    {
      $set: updates,
      $setOnInsert: {
        dentist_id: targetDentistObjectId,
        created_at: now,
      },
    },
    { upsert: true },
  );

  return NextResponse.json({ ok: true });
}
