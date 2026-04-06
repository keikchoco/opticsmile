import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  appointmentsAll,
  appointmentsForBranch,
  appointmentsForDentist,
  appointmentsForPatient,
  createAppointment,
} from "@/lib/queries";

function formatAppointmentDateLabel(isoDate: string) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  return date.toLocaleString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

async function sendBookingDownpaymentEmail(input: {
  req: Request;
  patientEmail: string;
  patientName: string;
  bookedForName: string;
  appointmentDate: string;
  branchName: string;
  serviceName: string;
  dentistName: string;
}) {
  const sendUrl = new URL("/api/send", input.req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const whenLabel = formatAppointmentDateLabel(input.appointmentDate);

  const payload = {
    from,
    to: [input.patientEmail],
    subject: "Appointment Booked - Please Complete Downpayment",
    content: {
      title: "Booking Received",
      name: input.patientName,
      content:
        `Your appointment slot has been reserved for ${whenLabel}. ` +
        `Booked for: ${input.bookedForName}. ` +
        `Service: ${input.serviceName}. Dentist: ${input.dentistName}. Branch: ${input.branchName}. ` +
        "Please pay your required downpayment in Billing within 15 minutes to confirm your booking slot. " +
        "Unpaid bookings are automatically forfeited after 15 minutes.",
    },
  };

  const response = await fetch(sendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    const message = errorBody?.error?.message || `Email request failed with status ${response.status}`;
    throw new Error(message);
  }
}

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

    let emailSent = true;
    try {
      const db = await getDb();
      const [branch, service, dentist] = await Promise.all([
        ObjectId.isValid(branchId)
          ? db.collection("branches").findOne({ _id: new ObjectId(branchId) }, { projection: { name: 1 } })
          : Promise.resolve(null),
        ObjectId.isValid(serviceId)
          ? db.collection("services").findOne({ _id: new ObjectId(serviceId) }, { projection: { name: 1 } })
          : Promise.resolve(null),
        ObjectId.isValid(dentistId)
          ? db.collection("users").findOne({ _id: new ObjectId(dentistId) }, { projection: { name: 1 } })
          : Promise.resolve(null),
      ]);

      await sendBookingDownpaymentEmail({
        req,
        patientEmail: session.email,
        patientName: session.name,
        bookedForName: bookingForName,
        appointmentDate: date,
        branchName: String(branch?.name ?? "our clinic").trim() || "our clinic",
        serviceName: String(service?.name ?? "Dental service").trim() || "Dental service",
        dentistName: String(dentist?.name ?? "our dentist").trim() || "our dentist",
      });
    } catch (emailError) {
      emailSent = false;
      console.error("Booking downpayment email failed:", emailError);
    }

    return NextResponse.json({ ok: true, id, emailSent });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create appointment.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
