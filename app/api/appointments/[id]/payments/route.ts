import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const resolvedParams = await params;
  if (!ObjectId.isValid(resolvedParams.id)) {
    return NextResponse.json({ error: "Invalid appointment ID" }, { status: 400 });
  }

  const appointmentId = new ObjectId(resolvedParams.id);
  const db = await getDb();

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId },
    { projection: { patient_id: 1, branch_id: 1 } },
  );

  if (!appointment) {
    return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  }

  const patientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id : null;
  const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;

  if (session.role === "patient") {
    if (!patientId || patientId.toHexString() !== session.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (session.role === "staff") {
    if (!session.branchId || !branchId || branchId.toHexString() !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const payments = await db
    .collection("payments")
    .find(
      { appointment_id: appointmentId },
      {
        projection: {
          _id: 1,
          amount: 1,
          status: 1,
          provider: 1,
          created_at: 1,
          paid_at: 1,
        },
      },
    )
    .sort({ created_at: -1 })
    .toArray();

  return NextResponse.json({
    payments: payments.map((p) => ({
      id: (p._id as ObjectId).toHexString(),
      amount: Number(p.amount ?? 0),
      status: String(p.status ?? "unknown"),
      provider: String(p.provider ?? "unknown"),
      created_at: String(p.created_at ?? ""),
      paid_at: p.paid_at ? String(p.paid_at) : null,
    })),
  });
}
