import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createAppointment } from "@/lib/queries";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const dentistId = String(body?.dentistId ?? "").trim();
  const branchId = String(body?.branchId ?? "").trim();
  const serviceId = String(body?.serviceId ?? "").trim();
  const date = String(body?.date ?? "");
  const patientId = String(body?.patientId ?? "").trim();
  const patientName = String(body?.patientName ?? "").trim();

  if (!dentistId || !branchId || !serviceId || !date) {
    return NextResponse.json(
      { error: "dentistId, branchId, serviceId, and date are required." },
      { status: 400 },
    );
  }

  if (!patientId) {
    return NextResponse.json({ error: "patientId is required for walk-in appointments." }, { status: 400 });
  }

  if (!ObjectId.isValid(patientId)) {
    return NextResponse.json({ error: "Invalid patientId." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
    }
    if (session.branchId !== branchId) {
      return NextResponse.json({ error: "Cannot create appointments outside your branch." }, { status: 403 });
    }
  }

  try {
    const db = await getDb();
    const patient = await db.collection("users").findOne(
      { _id: new ObjectId(patientId), deleted_at: { $exists: false } },
      { projection: { name: 1, email: 1, role: 1 } },
    );

    if (!patient) {
      return NextResponse.json({ error: "Patient account not found." }, { status: 404 });
    }

    const resolvedPatientName = patientName || String(patient.name ?? "").trim();
    if (!resolvedPatientName) {
      return NextResponse.json({ error: "Patient name is required." }, { status: 400 });
    }

    const id = await createAppointment({
      patientId,
      dentistId,
      branchId,
      serviceId,
      date,
      patientDetails: {
        name: resolvedPatientName,
        relationship: "self",
        notes: String(body?.notes ?? "").trim(),
      },
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create appointment.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
