import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  assignDentistToAppointment,
  isValidStatus,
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

  const body = await req.json().catch(() => null);

  if (typeof body?.status === "string") {
    if (!isValidStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }

    await updateAppointmentStatus(appointmentId, body.status);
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
    await assignDentistToAppointment(appointmentId, dentistId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "No supported update payload supplied." }, { status: 400 });
}
