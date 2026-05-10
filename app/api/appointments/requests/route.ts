import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAppointmentChangeRequest } from "@/lib/appointment-requests";
import { getDb } from "@/lib/db";

async function listRequestsForSession(session: Awaited<ReturnType<typeof getSession>>) {
  const db = await getDb();
  if (!session) return [];

  if (session.role === "patient") {
    // return any requests related to this patient's appointments (both patient-initiated and staff-initiated)
    const rows = await db.collection("appointment_change_requests").aggregate([
      { $match: { status: "pending" } },
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: { path: "$appointment_doc", preserveNullAndEmptyArrays: true } },
      { $match: { "appointment_doc.patient_id": { $in: [new (require("mongodb").ObjectId)(session.id), session.id] } } },
      { $sort: { requested_at: -1 } },
    ]).toArray();
    return rows;
  }

  if (session.role === "staff" || session.role === "admin") {
    const branchId = session.branchId;
    const match: any = {};
    if (branchId) {
      match["appointment_doc.branch_id"] = new (require("mongodb").ObjectId)(branchId);
    }
    const rows = await db.collection("appointment_change_requests").aggregate([
      { $match: { status: "pending" } },
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: { path: "$appointment_doc", preserveNullAndEmptyArrays: true } },
      { $match: match },
      { $sort: { requested_at: -1 } },
    ]).toArray();
    return rows;
  }

  if (session.role === "dentist") {
    const rows = await db.collection("appointment_change_requests").aggregate([
      { $match: { status: "pending" } },
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: { path: "$appointment_doc", preserveNullAndEmptyArrays: true } },
      { $match: { "appointment_doc.dentist_id": new (require("mongodb").ObjectId)(session.id) } },
      { $sort: { requested_at: -1 } },
    ]).toArray();
    return rows;
  }

  return [];
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const appointmentId = String(body?.appointmentId ?? "").trim();
  const type = String(body?.type ?? "").trim();
  const requestedSlot = body?.requestedSlot ? String(body.requestedSlot) : null;
  const reason = body?.reason ? String(body.reason) : null;
  const existingRequestId = body?.existingRequestId ? String(body.existingRequestId) : null;

  if (!appointmentId || (type !== "reschedule" && type !== "cancellation")) {
    return NextResponse.json({ error: "appointmentId and valid type are required." }, { status: 400 });
  }

  const requestedByRole = session.role === "patient" ? "patient" : session.role === "admin" ? "admin" : "staff";
  const requestedByName = String(session.name ?? "").trim() || requestedByRole;

  try {
    const result = await createAppointmentChangeRequest({
      req,
      session,
      appointmentId,
      type: type as any,
      requestedSlot,
      reason,
      requestedByRole,
      requestedByName,
      existingRequestId,
    });
    return NextResponse.json({ ok: true, id: result.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create request.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const rows = await listRequestsForSession(session);
    return NextResponse.json(rows);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list requests.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
