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

export async function sendAppointmentReminderEmail(appointmentIdInput: string | ObjectId) {
  const appointmentId = toObjectId(appointmentIdInput);
  if (!appointmentId) {
    return { ok: false as const, reason: "invalid_appointment_id" as const };
  }

  const db = await getDb();
  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId },
    {
      projection: {
        _id: 1,
        appointment_date: 1,
        patient_id: 1,
        dentist_id: 1,
        branch_id: 1,
        service_id: 1,
        status: 1,
        reminder_email_sent_at: 1,
      },
    },
  );

  if (!appointment) {
    return { ok: false as const, reason: "appointment_not_found" as const };
  }

  // Don't send reminders for cancelled appointments
  if (appointment.status === "cancelled") {
    return { ok: false as const, reason: "appointment_cancelled" as const };
  }

  const patientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id : null;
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
  const serviceName = String(service?.name ?? "Dental Service").trim() || "Dental Service";
  const branchName = String(branch?.name ?? "our clinic").trim() || "our clinic";
  const dentistName = String(dentist?.name ?? "our dentist").trim() || "our dentist";
  const appointmentDate = String(appointment.appointment_date ?? "").trim();
  const appointmentLabel = formatAppointmentDateLabel(appointmentDate);

  const configuredBaseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  const vercelBaseUrl = process.env.VERCEL_URL?.trim()
    ? `https://${process.env.VERCEL_URL.trim().replace(/^https?:\/\//, "")}`
    : "";
  const baseUrl = configuredBaseUrl || vercelBaseUrl || "http://localhost:3000";
  const sendUrl = `${baseUrl.replace(/\/$/, "")}/api/send`;
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;

  const payload = {
    from,
    to: [patientEmail],
    subject: "Reminder: Your Appointment Tomorrow - OpticSmile",
    content: {
      title: "Appointment Reminder",
      name: patientName,
      content:
        `This is a reminder about your appointment scheduled for tomorrow. ` +
        `Schedule: ${appointmentLabel}. ` +
        `Service: ${serviceName}. ` +
        `Dentist: ${dentistName}. ` +
        `Branch: ${branchName}. ` +
        `If you need to reschedule or have any questions, please contact us.`,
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

  await db.collection("appointments").updateOne(
    { _id: appointmentId },
    {
      $set: {
        reminder_email_sent_at: new Date().toISOString(),
      },
    },
  );

  return { ok: true as const, sent: true as const };
}

export async function getAppointmentsForTomorrowReminder() {
  const db = await getDb();

  // Calculate tomorrow's date range in GMT+8
  const now = new Date();
  const offset = 8 * 60; // GMT+8 in minutes
  const gmtPlus8 = new Date(now.getTime() + offset * 60 * 1000);

  // Get tomorrow's date in GMT+8
  const tomorrow = new Date(gmtPlus8);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  const dayAfterTomorrow = new Date(tomorrow);
  dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);

  // Find all appointments scheduled for tomorrow that haven't had reminders sent
  const appointments = await db
    .collection("appointments")
    .find({
      appointment_date: {
        $gte: tomorrow.toISOString(),
        $lt: dayAfterTomorrow.toISOString(),
      },
      status: { $ne: "cancelled" },
      reminder_email_sent_at: { $exists: false },
    })
    .toArray();

  return appointments.map((apt) => apt._id);
}

export async function getAppointmentsForBatchReminder(scope: "today" | "tomorrow" | "both") {
  const db = await getDb();

  // Calculate dates in GMT+8
  const now = new Date();
  const offset = 8 * 60; // GMT+8 in minutes
  const gmtPlus8 = new Date(now.getTime() + offset * 60 * 1000);

  let startDate: Date;
  let endDate: Date;

  if (scope === "today") {
    // Today in GMT+8
    startDate = new Date(gmtPlus8);
    startDate.setHours(0, 0, 0, 0);
    endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);
  } else if (scope === "tomorrow") {
    // Tomorrow in GMT+8
    startDate = new Date(gmtPlus8);
    startDate.setDate(startDate.getDate() + 1);
    startDate.setHours(0, 0, 0, 0);
    endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);
  } else {
    // Both today and tomorrow
    startDate = new Date(gmtPlus8);
    startDate.setHours(0, 0, 0, 0);
    endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 2);
  }

  // Find all appointments in the date range that haven't had reminders sent
  const appointments = await db
    .collection("appointments")
    .find({
      appointment_date: {
        $gte: startDate.toISOString(),
        $lt: endDate.toISOString(),
      },
      status: { $ne: "cancelled" },
      reminder_email_sent_at: { $exists: false },
    })
    .toArray();

  return appointments.map((apt) => apt._id);
}
