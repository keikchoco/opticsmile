import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

type BranchDoc = { _id: ObjectId; name?: string };
type DentistDoc = {
  _id: ObjectId;
  name?: string;
  branch_id?: ObjectId | string | null;
  position?: string;
  title?: string;
  job_title?: string;
  biography?: string;
  bio?: string;
  description?: string;
};
type DentistProfileDoc = {
  dentist_id?: ObjectId | string | null;
  position?: string;
  biography?: string;
};

function normalizeString(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeBranchId(value: unknown) {
  if (value instanceof ObjectId) {
    return value.toHexString();
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : "";
  }

  return "";
}

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const dentistId = String(id ?? "").trim();

  if (!ObjectId.isValid(dentistId)) {
    return NextResponse.json({ error: "Invalid dentist ID." }, { status: 400 });
  }

  try {
    const db = await getDb();

    const row = (await db.collection("users").findOne(
      { _id: new ObjectId(dentistId), role: "dentist", deleted_at: { $exists: false } },
      {
        projection: {
          name: 1,
          branch_id: 1,
          position: 1,
          title: 1,
          job_title: 1,
          biography: 1,
          bio: 1,
          description: 1,
        },
      },
    )) as DentistDoc | null;

    if (!row) {
      return NextResponse.json({ error: "Dentist not found." }, { status: 404 });
    }

    const profileRow = (await db.collection("dentist_profiles").findOne(
      { dentist_id: new ObjectId(dentistId) },
      { projection: { position: 1, biography: 1 } },
    )) as DentistProfileDoc | null;

    const branchId = normalizeBranchId(row.branch_id);
    let branchName = "Unassigned Branch";

    if (ObjectId.isValid(branchId)) {
      const branchRow = (await db
        .collection("branches")
        .findOne({ _id: new ObjectId(branchId), deleted_at: { $exists: false } }, { projection: { name: 1 } })) as BranchDoc | null;
      branchName = normalizeString(branchRow?.name) || "Unassigned Branch";
    }

    const profile = {
      id: row._id.toHexString(),
      name: normalizeString(row.name) || "Unnamed Dentist",
      branchId,
      branchName,
      position:
        normalizeString(profileRow?.position) || normalizeString(row.position) || normalizeString(row.job_title) || normalizeString(row.title),
      biography:
        normalizeString(profileRow?.biography) || normalizeString(row.biography) || normalizeString(row.bio) || normalizeString(row.description),
    };

    return NextResponse.json(profile);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load dentist profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
