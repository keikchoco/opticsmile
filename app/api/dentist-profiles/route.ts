import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

type BranchRow = { _id: ObjectId; name?: string };
type UserRow = { _id: ObjectId; name?: string; branch_id?: ObjectId | string | null };
type ProfileRow = { dentist_id?: ObjectId | string | null; position?: string; biography?: string };

function asObjectId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function normalizeString(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeDentistId(value: unknown) {
  if (value instanceof ObjectId) {
    return value.toHexString();
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return ObjectId.isValid(trimmed) ? trimmed : "";
  }
  return "";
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

export async function GET() {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();

  const branchRows = (await db
    .collection("branches")
    .find({ deleted_at: { $exists: false } }, { projection: { name: 1 } })
    .toArray()) as BranchRow[];

  const branchNameById = new Map(branchRows.map((row) => [row._id.toHexString(), normalizeString(row.name)]));

  const userQuery: Record<string, unknown> = { role: "dentist", deleted_at: { $exists: false } };

  if (session.role === "dentist") {
    userQuery._id = new ObjectId(session.id);
  }

  const userRows = (await db
    .collection("users")
    .find(userQuery, { projection: { name: 1, branch_id: 1 } })
    .sort({ name: 1 })
    .toArray()) as UserRow[];

  const scopedUsers =
    session.role === "staff"
      ? userRows.filter((row) => session.branchId && matchesBranch(row.branch_id, session.branchId))
      : userRows;

  const dentistObjectIds = scopedUsers.map((row) => row._id);
  const dentistIdSet = new Set(scopedUsers.map((row) => row._id.toHexString()));

  const profileRows = dentistObjectIds.length
    ? ((await db
        .collection("dentist_profiles")
        .find({ dentist_id: { $in: dentistObjectIds } }, { projection: { dentist_id: 1, position: 1, biography: 1 } })
        .toArray()) as ProfileRow[])
    : [];

  const profileByDentistId = new Map<string, { position: string; biography: string }>();
  for (const row of profileRows) {
    const dentistId = normalizeDentistId(row.dentist_id);
    if (!dentistId || !dentistIdSet.has(dentistId)) {
      continue;
    }
    profileByDentistId.set(dentistId, {
      position: normalizeString(row.position),
      biography: normalizeString(row.biography),
    });
  }

  const payload = scopedUsers.map((row) => {
    const dentistId = row._id.toHexString();
    const branchId = row.branch_id instanceof ObjectId
      ? row.branch_id.toHexString()
      : typeof row.branch_id === "string"
        ? row.branch_id
        : "";

    const profile = profileByDentistId.get(dentistId) ?? { position: "", biography: "" };

    return {
      dentistId,
      dentistName: normalizeString(row.name) || "Unnamed Dentist",
      branchId,
      branchName: branchNameById.get(branchId) || "Unassigned Branch",
      position: profile.position,
      biography: profile.biography,
    };
  });

  return NextResponse.json(payload);
}
