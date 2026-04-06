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

async function assertDentistHasPatientHistory(dentistId: ObjectId, patientId: ObjectId) {
  const db = await getDb();
  const count = await db.collection("appointments").countDocuments(
    {
      dentist_id: dentistId,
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
  if (!session || session.role !== "dentist") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { patientId } = await context.params;
  const patientObjectId = asObjectId(String(patientId).trim());
  const dentistObjectId = asObjectId(session.id);
  if (!patientObjectId || !dentistObjectId) {
    return NextResponse.json({ error: "Invalid identifiers." }, { status: 400 });
  }

  const hasHistory = await assertDentistHasPatientHistory(dentistObjectId, patientObjectId);
  if (!hasHistory) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const noteDoc = await db.collection("dentist_patient_notes").findOne(
    {
      dentist_id: dentistObjectId,
      patient_id: patientObjectId,
    },
    { projection: { note: 1 } },
  );

  return NextResponse.json({ note: String(noteDoc?.note ?? "") });
}

export async function PUT(req: Request, context: { params: Promise<{ patientId: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "dentist") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { patientId } = await context.params;
  const patientObjectId = asObjectId(String(patientId).trim());
  const dentistObjectId = asObjectId(session.id);
  if (!patientObjectId || !dentistObjectId) {
    return NextResponse.json({ error: "Invalid identifiers." }, { status: 400 });
  }

  const hasHistory = await assertDentistHasPatientHistory(dentistObjectId, patientObjectId);
  if (!hasHistory) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const note = String(body?.note ?? "").trim();

  const db = await getDb();
  await db.collection("dentist_patient_notes").updateOne(
    {
      dentist_id: dentistObjectId,
      patient_id: patientObjectId,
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
