import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  appointmentsAll,
  appointmentsForDentist,
  appointmentsForPatient,
  createAppointment,
} from "@/lib/queries";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.role === "patient") {
    return NextResponse.json(await appointmentsForPatient(session.id));
  }

  if (session.role === "dentist") {
    return NextResponse.json(await appointmentsForDentist(session.id));
  }

  return NextResponse.json(await appointmentsAll());
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "patient") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const dentistId = String(body?.dentistId ?? "").trim();
  const branchId = String(body?.branchId ?? "").trim();
  const date = String(body?.date ?? "");

  if (!dentistId || !branchId || !date) {
    return NextResponse.json({ error: "dentistId, branchId and date are required." }, { status: 400 });
  }

  try {
    const id = await createAppointment({
      patientId: session.id,
      dentistId,
      branchId,
      date,
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create appointment.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
