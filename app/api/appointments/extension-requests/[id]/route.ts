import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createAppointment } from "@/lib/queries";

function asObjectId(id: string) {
  if (!ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

function toAppointmentDateTimeString(value: string) {
  const trimmed = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "patient") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const requestId = String(id ?? "").trim();
  const requestObjectId = asObjectId(requestId);
  if (!requestObjectId) {
    return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "").trim().toLowerCase();
  if (action !== "accept" && action !== "reject") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = await getDb();
  const requestDoc = await db.collection("appointment_extension_requests").findOne(
    { _id: requestObjectId },
    {
      projection: {
        patient_id: 1,
        dentist_id: 1,
        branch_id: 1,
        service_id: 1,
        proposed_date: 1,
        note: 1,
        status: 1,
      },
    },
  );

  if (!requestDoc) {
    return NextResponse.json({ error: "Request not found." }, { status: 404 });
  }

  const patientObjectId = requestDoc.patient_id instanceof ObjectId ? requestDoc.patient_id : null;
  if (!patientObjectId || patientObjectId.toHexString() !== session.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const currentStatus = String(requestDoc.status ?? "pending").toLowerCase();
  if (currentStatus !== "pending") {
    return NextResponse.json({ error: "This request was already processed." }, { status: 409 });
  }

  if (action === "reject") {
    await db.collection("appointment_extension_requests").updateOne(
      { _id: requestObjectId, status: "pending" },
      {
        $set: {
          status: "rejected",
          responded_at: new Date().toISOString(),
          responded_by: patientObjectId,
        },
      },
    );
    return NextResponse.json({ ok: true });
  }

  const dentistId = requestDoc.dentist_id instanceof ObjectId ? requestDoc.dentist_id.toHexString() : "";
  const branchId = requestDoc.branch_id instanceof ObjectId ? requestDoc.branch_id.toHexString() : "";
  const serviceId = requestDoc.service_id instanceof ObjectId ? requestDoc.service_id.toHexString() : "";
  const date = toAppointmentDateTimeString(String(requestDoc.proposed_date ?? "").trim());
  const note = String(requestDoc.note ?? "").trim();

  if (!dentistId || !branchId || !serviceId || !date) {
    return NextResponse.json({ error: "Request details are incomplete." }, { status: 400 });
  }

  const patient = await db.collection("users").findOne(
    { _id: patientObjectId },
    { projection: { name: 1 } },
  );
  const patientName = String(patient?.name ?? "").trim() || "Patient";

  try {
    const appointmentId = await createAppointment({
      patientId: patientObjectId.toHexString(),
      dentistId,
      branchId,
      serviceId,
      date,
      patientDetails: {
        name: patientName,
        relationship: "self",
        notes: note,
      },
    });

    await db.collection("appointment_extension_requests").updateOne(
      { _id: requestObjectId, status: "pending" },
      {
        $set: {
          status: "accepted",
          responded_at: new Date().toISOString(),
          responded_by: patientObjectId,
          accepted_appointment_id: new ObjectId(appointmentId),
        },
      },
    );

    return NextResponse.json({ ok: true, appointmentId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to accept request.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}