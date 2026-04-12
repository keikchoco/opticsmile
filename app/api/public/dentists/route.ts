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

export async function GET() {
  try {
    const db = await getDb();

    const [branchRows, dentistRows] = await Promise.all([
      db.collection("branches").find({ deleted_at: { $exists: false } }, { projection: { name: 1 } }).toArray(),
      db
        .collection("users")
        .find(
          { role: "dentist", deleted_at: { $exists: false } },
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
        )
        .sort({ name: 1 })
        .toArray(),
    ]);

    const dentistIds = (dentistRows as DentistDoc[]).map((row) => row._id);
    const dentistIdSet = new Set(dentistIds.map((id) => id.toHexString()));

    const profileRows = dentistIds.length
      ? ((await db
          .collection("dentist_profiles")
          .find({ dentist_id: { $in: dentistIds } }, { projection: { dentist_id: 1, position: 1, biography: 1 } })
          .toArray()) as DentistProfileDoc[])
      : [];

    const profileByDentistId = new Map<string, { position: string; biography: string }>();
    for (const row of profileRows) {
      const profileDentistId = normalizeBranchId(row.dentist_id);
      if (!profileDentistId || !dentistIdSet.has(profileDentistId)) {
        continue;
      }

      profileByDentistId.set(profileDentistId, {
        position: normalizeString(row.position),
        biography: normalizeString(row.biography),
      });
    }

    const branchNameById = new Map<string, string>();
    for (const row of branchRows as BranchDoc[]) {
      branchNameById.set(row._id.toHexString(), normalizeString(row.name) || "Unassigned Branch");
    }

    const dentists = (dentistRows as DentistDoc[])
      .map((row) => {
        const branchId = normalizeBranchId(row.branch_id);
        const profile = profileByDentistId.get(row._id.toHexString());
        const position =
          normalizeString(profile?.position) || normalizeString(row.position) || normalizeString(row.job_title) || normalizeString(row.title);
        const biography =
          normalizeString(profile?.biography) || normalizeString(row.biography) || normalizeString(row.bio) || normalizeString(row.description);

        return {
          id: row._id.toHexString(),
          name: normalizeString(row.name) || "Unnamed Dentist",
          branchId,
          branchName: branchNameById.get(branchId) ?? "Unassigned Branch",
          position,
          biography,
        };
      })
      .sort((a, b) => {
        if (a.branchName !== b.branchName) {
          return a.branchName.localeCompare(b.branchName);
        }
        return a.name.localeCompare(b.name);
      });

    return NextResponse.json(dentists);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load dentists.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
