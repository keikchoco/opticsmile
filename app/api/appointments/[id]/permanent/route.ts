import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { appointmentBelongsToBranch, appointmentBelongsToDentist } from "@/lib/queries";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const appointmentId = String(id).trim();
  if (!appointmentId || !ObjectId.isValid(appointmentId)) {
    return NextResponse.json({ error: "Invalid appointment ID." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
    }
    const inBranch = await appointmentBelongsToBranch(appointmentId, session.branchId);
    if (!inBranch) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (session.role === "dentist") {
    const ownsAppointment = await appointmentBelongsToDentist(appointmentId, session.id);
    if (!ownsAppointment) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const db = await getDb();
  const actorValue = ObjectId.isValid(session.id) ? new ObjectId(session.id) : session.id;
  const result = await db.collection("appointments").updateOne(
    {
      _id: new ObjectId(appointmentId),
      deleted_at: { $exists: true, $ne: null },
      permanently_deleted: { $ne: true },
    },
    {
      $set: {
        permanently_deleted: true,
        permanently_deleted_at: new Date(),
        permanently_deleted_by: actorValue,
      },
    },
  );

  if (result.matchedCount === 0) {
    return NextResponse.json({ error: "Appointment not found in recently deleted." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
