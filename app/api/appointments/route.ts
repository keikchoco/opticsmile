import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  appointmentsAll,
  appointmentsForBranch,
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

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json([]);
    }
    return NextResponse.json(await appointmentsForBranch(session.branchId));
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
  const serviceId = String(body?.serviceId ?? "").trim();
  const date = String(body?.date ?? "");
  const bookingForName = String(body?.patientDetails?.name ?? "").trim();
  const bookingForRelationship = String(body?.patientDetails?.relationship ?? "self").trim();
  const bookingForNotes = String(body?.patientDetails?.notes ?? "").trim();

  if (!dentistId || !branchId || !serviceId || !date) {
    return NextResponse.json({ error: "dentistId, branchId, serviceId and date are required." }, { status: 400 });
  }

  if (!bookingForName) {
    return NextResponse.json({ error: "Patient details are required." }, { status: 400 });
  }

  try {
    const id = await createAppointment({
      patientId: session.id,
      dentistId,
      branchId,
      serviceId,
      date,
      patientDetails: {
        name: bookingForName,
        relationship: bookingForRelationship || "self",
        notes: bookingForNotes,
      },
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create appointment.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
