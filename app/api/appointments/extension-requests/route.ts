import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

function asObjectId(id: string) {
  if (!ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

function toSlotDateTimeString(value: string) {
  const trimmed = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function normalizeRequestedDates(input: unknown) {
  const rawDates = Array.isArray(input)
    ? input
    : typeof input === "string" && input.trim()
      ? [input]
      : [];

  const normalized = Array.from(
    new Set(
      rawDates
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
        .map((value) => toSlotDateTimeString(value))
        .filter((value): value is string => Boolean(value)),
    ),
  ).sort();

  return normalized;
}

async function findConflictingSchedules(input: {
  dentistId: ObjectId;
  patientId: ObjectId;
  requestedDates: string[];
}) {
  const db = await getDb();
  const rows = await db
    .collection("appointments")
    .find(
      {
        dentist_id: input.dentistId,
        appointment_date: { $in: input.requestedDates },
        permanently_deleted: { $ne: true },
        status: { $ne: "cancelled" },
        patient_id: { $ne: input.patientId },
      },
      {
        projection: {
          _id: 1,
          appointment_date: 1,
        },
      },
    )
    .toArray();

  const dates = Array.from(
    new Set(
      rows
        .map((row) => {
          const typed = row as { appointment_date?: string };
          const value = String(typed.appointment_date ?? "").trim();
          if (!value) {
            return null;
          }
          return toSlotDateTimeString(value);
        })
        .filter((value): value is string => Boolean(value)),
    ),
  ).sort();

  return dates;
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.role !== "patient") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const patientObjectId = asObjectId(session.id);
  if (!patientObjectId) {
    return NextResponse.json([]);
  }

  const db = await getDb();
  const rows = await db
    .collection("appointment_extension_requests")
    .aggregate([
      {
        $match: {
          patient_id: patientObjectId,
          status: "pending",
        },
      },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_doc" } },
      { $lookup: { from: "users", localField: "created_by", foreignField: "_id", as: "creator_doc" } },
      { $sort: { created_at: -1 } },
    ])
    .toArray();

  const mapped = rows.map((row) => {
    const typed = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      patient_id?: ObjectId;
      service_id?: ObjectId;
      branch_id?: ObjectId;
      dentist_id?: ObjectId;
      proposed_date?: string;
      note?: string;
      status?: string;
      created_by_role?: string;
      created_at?: string;
      service_doc?: Array<{ name?: string }>;
      branch_doc?: Array<{ name?: string }>;
      dentist_doc?: Array<{ name?: string }>;
      creator_doc?: Array<{ name?: string }>;
    };

    return {
      id: typed._id.toHexString(),
      appointmentId: typed.appointment_id instanceof ObjectId ? typed.appointment_id.toHexString() : null,
      proposedDate: String(typed.proposed_date ?? ""),
      note: String(typed.note ?? ""),
      status: String(typed.status ?? "pending"),
      serviceName: String(typed.service_doc?.[0]?.name ?? "Dental service"),
      branchName: String(typed.branch_doc?.[0]?.name ?? "Branch"),
      dentistName: String(typed.dentist_doc?.[0]?.name ?? "Dentist"),
      requestedByName: String(typed.creator_doc?.[0]?.name ?? "Clinic"),
      requestedByRole: String(typed.created_by_role ?? "staff"),
      createdAt: String(typed.created_at ?? ""),
    };
  });

  return NextResponse.json(mapped);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const appointmentId = String(body?.appointmentId ?? "").trim();
  const serviceId = String(body?.serviceId ?? "").trim();
  const requestedDates = normalizeRequestedDates(body?.dates ?? body?.date);
  const note = String(body?.note ?? "").trim();

  if (!appointmentId || !serviceId || requestedDates.length === 0) {
    return NextResponse.json({ error: "appointmentId, serviceId, and at least one date are required." }, { status: 400 });
  }

  if (requestedDates.length > 24) {
    return NextResponse.json({ error: "Too many request dates. Limit is 24." }, { status: 400 });
  }

  const appointmentObjectId = asObjectId(appointmentId);
  const serviceObjectId = asObjectId(serviceId);
  const requesterObjectId = asObjectId(session.id);
  if (!appointmentObjectId || !serviceObjectId || !requesterObjectId) {
    return NextResponse.json({ error: "Invalid identifiers supplied." }, { status: 400 });
  }

  const db = await getDb();
  const appointment = await db.collection("appointments").findOne(
    {
      _id: appointmentObjectId,
      permanently_deleted: { $ne: true },
      forfeited_reason: { $ne: "downpayment_timeout" },
    },
    {
      projection: {
        patient_id: 1,
        dentist_id: 1,
        branch_id: 1,
      },
    },
  );

  if (!appointment) {
    return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  }

  const patientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id : null;
  const dentistId = appointment.dentist_id instanceof ObjectId ? appointment.dentist_id : null;
  const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;
  if (!patientId || !dentistId || !branchId) {
    return NextResponse.json({ error: "Appointment is missing required patient, dentist, or branch details." }, { status: 400 });
  }

  if (session.role === "dentist" && dentistId.toHexString() !== session.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.role === "staff") {
    if (!session.branchId || branchId.toHexString() !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const serviceInBranch = await db.collection("services").countDocuments(
    {
      _id: serviceObjectId,
      branch_id: branchId,
      deleted_at: { $exists: false },
      enabled: { $ne: false },
    },
    { limit: 1 },
  );
  if (serviceInBranch === 0) {
    return NextResponse.json({ error: "Selected service is unavailable for this branch." }, { status: 400 });
  }

  const conflicts = await findConflictingSchedules({
    dentistId,
    patientId,
    requestedDates,
  });

  if (conflicts.length > 0) {
    return NextResponse.json(
      {
        error: "Some selected schedules are already booked by another patient.",
        conflicts,
      },
      { status: 409 },
    );
  }

  const nowIso = new Date().toISOString();
  const docs = requestedDates.map((dateIso) => ({
    appointment_id: appointmentObjectId,
    patient_id: patientId,
    dentist_id: dentistId,
    branch_id: branchId,
    service_id: serviceObjectId,
    proposed_date: dateIso,
    note,
    status: "pending",
    created_by: requesterObjectId,
    created_by_role: session.role,
    created_at: nowIso,
  }));

  if (docs.length === 1) {
    const result = await db.collection("appointment_extension_requests").insertOne(docs[0]);
    return NextResponse.json({ ok: true, id: result.insertedId.toHexString(), count: 1 });
  }

  const result = await db.collection("appointment_extension_requests").insertMany(docs);
  return NextResponse.json({
    ok: true,
    ids: Object.values(result.insertedIds).map((value) => value.toHexString()),
    count: docs.length,
  });
}