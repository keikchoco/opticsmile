import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

function toObjectId(value: string | ObjectId | null | undefined) {
  if (value instanceof ObjectId) {
    return value;
  }

  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  return null;
}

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

export async function sendPaymentConfirmationEmail(paymentIdInput: string | ObjectId) {
  const paymentId = toObjectId(paymentIdInput);
  if (!paymentId) {
    return { ok: false as const, reason: "invalid_payment_id" as const };
  }

  const db = await getDb();
  const payment = await db.collection("payments").findOne(
    { _id: paymentId },
    {
      projection: {
        _id: 1,
        appointment_id: 1,
        patient_id: 1,
        amount: 1,
        payment_confirmation_email_sent_at: 1,
      },
    },
  );

  if (!payment) {
    return { ok: false as const, reason: "payment_not_found" as const };
  }

  if (payment.payment_confirmation_email_sent_at) {
    return { ok: true as const, sent: false as const, reason: "already_sent" as const };
  }

  const appointmentId = payment.appointment_id instanceof ObjectId ? payment.appointment_id : null;
  if (!appointmentId) {
    return { ok: false as const, reason: "invalid_appointment_id" as const };
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId },
    {
      projection: {
        appointment_date: 1,
        booking_for_name: 1,
        patient_id: 1,
        dentist_id: 1,
        branch_id: 1,
        service_id: 1,
      },
    },
  );

  if (!appointment) {
    return { ok: false as const, reason: "appointment_not_found" as const };
  }

  const patientId =
    payment.patient_id instanceof ObjectId
      ? payment.patient_id
      : appointment.patient_id instanceof ObjectId
        ? appointment.patient_id
        : null;
  if (!patientId) {
    return { ok: false as const, reason: "invalid_patient_id" as const };
  }

  const dentistId = appointment.dentist_id instanceof ObjectId ? appointment.dentist_id : null;
  const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;
  const serviceId = appointment.service_id instanceof ObjectId ? appointment.service_id : null;

  const [patient, dentist, branch, service] = await Promise.all([
    db.collection("users").findOne({ _id: patientId }, { projection: { name: 1, email: 1 } }),
    dentistId ? db.collection("users").findOne({ _id: dentistId }, { projection: { name: 1 } }) : Promise.resolve(null),
    branchId ? db.collection("branches").findOne({ _id: branchId }, { projection: { name: 1 } }) : Promise.resolve(null),
    serviceId ? db.collection("services").findOne({ _id: serviceId }, { projection: { name: 1 } }) : Promise.resolve(null),
  ]);

  const patientEmail = String(patient?.email ?? "").trim();
  if (!patientEmail) {
    return { ok: false as const, reason: "missing_patient_email" as const };
  }

  const patientName = String(patient?.name ?? "Patient").trim() || "Patient";
  const bookedForName = String(appointment.booking_for_name ?? "").trim() || patientName;
  const serviceName = String(service?.name ?? "Dental Service").trim() || "Dental Service";
  const branchName = String(branch?.name ?? "our clinic").trim() || "our clinic";
  const dentistName = String(dentist?.name ?? "our dentist").trim() || "our dentist";
  const appointmentDate = String(appointment.appointment_date ?? "").trim();
  const appointmentLabel = formatAppointmentDateLabel(appointmentDate);
  const amountLabel = Number(payment.amount ?? 0).toFixed(2);

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim() || "http://localhost:3000";
  const sendUrl = `${baseUrl.replace(/\/$/, "")}/api/send`;
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;

  const payload = {
    from,
    to: [patientEmail],
    subject: "Payment Received - OpticSmile",
    content: {
      title: "Payment Confirmation",
      name: patientName,
      content:
        `We have received your payment of PHP ${amountLabel}. ` +
        `Appointment schedule: ${appointmentLabel}. ` +
        `Booked for: ${bookedForName}. ` +
        `Service: ${serviceName}. Dentist: ${dentistName}. Branch: ${branchName}.`,
    },
  };

  const response = await fetch(sendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    const message = errorBody?.error?.message || `Email request failed with status ${response.status}`;
    return { ok: false as const, reason: "send_failed" as const, message };
  }

  await db.collection("payments").updateOne(
    { _id: paymentId },
    {
      $set: {
        payment_confirmation_email_sent_at: new Date().toISOString(),
      },
    },
  );

  return { ok: true as const, sent: true as const };
}
