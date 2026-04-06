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

async function assertStaffHasPatientHistoryInBranch(staffBranchId: ObjectId, patientId: ObjectId) {
  const db = await getDb();
  const count = await db.collection("appointments").countDocuments(
    {
      branch_id: staffBranchId,
      patient_id: patientId,
      permanently_deleted: { $ne: true },
      forfeited_reason: { $ne: "downpayment_timeout" },
    },
    { limit: 1 },
  );

  return count > 0;
}

export async function GET(_req: Request, context: { params: Promise<{ patientId: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "staff") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { patientId } = await context.params;
  const patientObjectId = asObjectId(String(patientId).trim());
  const branchObjectId = asObjectId(session.branchId ?? "");
  const staffObjectId = asObjectId(session.id);

  if (!patientObjectId || !branchObjectId || !staffObjectId) {
    return NextResponse.json({ error: "Invalid identifiers." }, { status: 400 });
  }

  const hasHistory = await assertStaffHasPatientHistoryInBranch(branchObjectId, patientObjectId);
  if (!hasHistory) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const noteDoc = await db.collection("staff_patient_notes").findOne(
    {
      staff_id: staffObjectId,
      patient_id: patientObjectId,
      branch_id: branchObjectId,
    },
    { projection: { note: 1 } },
  );

  return NextResponse.json({ note: String(noteDoc?.note ?? "") });
}

export async function PUT(req: Request, context: { params: Promise<{ patientId: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "staff") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { patientId } = await context.params;
  const patientObjectId = asObjectId(String(patientId).trim());
  const branchObjectId = asObjectId(session.branchId ?? "");
  const staffObjectId = asObjectId(session.id);

  if (!patientObjectId || !branchObjectId || !staffObjectId) {
    return NextResponse.json({ error: "Invalid identifiers." }, { status: 400 });
  }

  const hasHistory = await assertStaffHasPatientHistoryInBranch(branchObjectId, patientObjectId);
  if (!hasHistory) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const note = String(body?.note ?? "").trim();

  const db = await getDb();
  await db.collection("staff_patient_notes").updateOne(
    {
      staff_id: staffObjectId,
      patient_id: patientObjectId,
      branch_id: branchObjectId,
    },
    {
      $set: {
        note,
        updated_at: new Date(),
      },
    },
    { upsert: true },
  );

  return NextResponse.json({ ok: true });
}
