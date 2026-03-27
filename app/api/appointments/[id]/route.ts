import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  appointmentBelongsToBranch,
  appointmentBelongsToDentist,
  assignDentistToAppointment,
  isValidStatus,
  updateAppointmentPaymentStatus,
  updateAppointmentStatus,
} from "@/lib/queries";

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "dentist" && session.role !== "staff" && session.role !== "admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const appointmentId = String(id).trim();
  if (!appointmentId) {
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

  const body = await req.json().catch(() => null);

  if (typeof body?.status === "string") {
    if (!isValidStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }

    if (session.role === "dentist") {
      const ownsAppointment = await appointmentBelongsToDentist(appointmentId, session.id);
      if (!ownsAppointment) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    await updateAppointmentStatus(appointmentId, body.status);
    return NextResponse.json({ ok: true });
  }

  if (typeof body?.paymentStatus === "string") {
    if (session.role !== "staff" && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const normalizedPaymentStatus = body.paymentStatus.trim().toLowerCase();
    if (
      normalizedPaymentStatus !== "unpaid" &&
      normalizedPaymentStatus !== "partial" &&
      normalizedPaymentStatus !== "paid"
    ) {
      return NextResponse.json({ error: "Invalid payment status." }, { status: 400 });
    }

    await updateAppointmentPaymentStatus(
      appointmentId,
      normalizedPaymentStatus as "unpaid" | "partial" | "paid",
    );
    return NextResponse.json({ ok: true });
  }

  if (body?.dentistId !== undefined) {
    if (session.role !== "staff" && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const dentistId = String(body.dentistId ?? "").trim();
    if (!dentistId) {
      return NextResponse.json({ error: "Invalid dentist ID." }, { status: 400 });
    }

    if (session.role === "staff") {
      if (!session.branchId) {
        return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
      }

      if (!ObjectId.isValid(dentistId)) {
        return NextResponse.json({ error: "Invalid dentist ID." }, { status: 400 });
      }

      const db = await getDb();
      const dentist = await db.collection("users").findOne(
        { _id: new ObjectId(dentistId) },
        { projection: { role: 1, branch_id: 1 } },
      );

      const inSameBranch =
        dentist &&
        String(dentist.role ?? "") === "dentist" &&
        dentist.branch_id instanceof ObjectId &&
        dentist.branch_id.toHexString() === session.branchId;

      if (!inSameBranch) {
        return NextResponse.json({ error: "Selected dentist is not in your branch." }, { status: 400 });
      }
    }

    await assignDentistToAppointment(appointmentId, dentistId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "No supported update payload supplied." }, { status: 400 });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "staff" && session.role !== "admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const appointmentId = String(id).trim();
  if (!appointmentId) {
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

  await updateAppointmentStatus(appointmentId, "cancelled");
  return NextResponse.json({ ok: true });
}
