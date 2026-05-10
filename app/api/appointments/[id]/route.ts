import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  appointmentBelongsToBranch,
  appointmentBelongsToDentist,
  assignDentistToAppointment,
  availableSlotsForDentistByDate,
  isValidStatus,
  settleAppointmentOutstandingOnsite,
  updateAppointmentBillingDiscount,
  updateAppointmentDentistNote,
  updateAppointmentPaymentStatus,
  updateAppointmentStatus,
} from "@/lib/queries";
import { sendPaymentConfirmationEmail } from "@/lib/payment-confirmation";

type AppointmentEmailDetails = {
  currentStatus: string;
  patientEmail: string;
  patientName: string;
  appointmentDate: string;
  serviceName: string;
  branchName: string;
  dentistName: string;
};

type PatientOwnedAppointment = {
  id: string;
  patientId: string;
  dentistId: string;
  branchId: string;
  serviceId: string;
  appointmentDate: string;
  status: string;
  paymentStatus: "unpaid" | "partial" | "paid";
};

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

async function getAppointmentEmailDetails(appointmentId: string): Promise<AppointmentEmailDetails | null> {
  const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
  if (!appointmentObjectId) {
    return null;
  }

  const db = await getDb();
  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentObjectId },
    {
      projection: {
        status: 1,
        patient_id: 1,
        dentist_id: 1,
        branch_id: 1,
        service_id: 1,
        appointment_date: 1,
      },
    },
  );

  if (!appointment) {
    return null;
  }

  const patientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id : null;
  if (!patientId) {
    return null;
  }

  const patient = await db.collection("users").findOne(
    { _id: patientId },
    { projection: { name: 1, email: 1 } },
  );
  const patientEmail = String(patient?.email ?? "").trim();
  if (!patientEmail) {
    return null;
  }

  const dentistId = appointment.dentist_id instanceof ObjectId ? appointment.dentist_id : null;
  const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;
  const serviceId = appointment.service_id instanceof ObjectId ? appointment.service_id : null;

  const [dentist, branch, service] = await Promise.all([
    dentistId
      ? db.collection("users").findOne({ _id: dentistId }, { projection: { name: 1 } })
      : Promise.resolve(null),
    branchId
      ? db.collection("branches").findOne({ _id: branchId }, { projection: { name: 1 } })
      : Promise.resolve(null),
    serviceId
      ? db.collection("services").findOne({ _id: serviceId }, { projection: { name: 1 } })
      : Promise.resolve(null),
  ]);

  return {
    currentStatus: String(appointment.status ?? "pending").toLowerCase(),
    patientEmail,
    patientName: String(patient?.name ?? "Patient").trim() || "Patient",
    appointmentDate: String(appointment.appointment_date ?? "").trim(),
    serviceName: String(service?.name ?? "Dental service").trim() || "Dental service",
    branchName: String(branch?.name ?? "our clinic").trim() || "our clinic",
    dentistName: String(dentist?.name ?? "our dentist").trim() || "our dentist",
  };
}

async function sendAppointmentStatusEmail(
  req: Request,
  details: AppointmentEmailDetails,
  status: "confirmed" | "cancelled",
) {
  const sendUrl = new URL("/api/send", req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const whenLabel = formatAppointmentDateLabel(details.appointmentDate);

  const subject =
    status === "confirmed"
      ? "Your appointment is confirmed - OpticSmile"
      : "Your appointment was cancelled - OpticSmile";

  const title = status === "confirmed" ? "Appointment Confirmed" : "Appointment Cancelled";

  const content =
    status === "confirmed"
      ? `Your appointment has been confirmed. ` +
        `Service: ${details.serviceName}. ` +
        `Dentist: ${details.dentistName}. ` +
        `Branch: ${details.branchName}. ` +
        `Schedule: ${whenLabel}.`
      : `Your appointment has been cancelled. ` +
        `Service: ${details.serviceName}. ` +
        `Dentist: ${details.dentistName}. ` +
        `Branch: ${details.branchName}. ` +
        `Original schedule: ${whenLabel}. ` +
        `Please contact us if you want to rebook.`;

  const payload = {
    from,
    to: [details.patientEmail],
    subject,
    content: {
      title,
      name: details.patientName,
      content,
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
    const errorMessage =
      errorBody?.error?.message || `Email request failed with status ${response.status}`;
    throw new Error(`Failed to send ${status} email: ${errorMessage}`);
  }
}

async function sendAppointmentRescheduleEmail(
  req: Request,
  details: AppointmentEmailDetails,
  newAppointmentDate: string,
) {
  const sendUrl = new URL("/api/send", req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const oldWhenLabel = formatAppointmentDateLabel(details.appointmentDate);
  const newWhenLabel = formatAppointmentDateLabel(newAppointmentDate);

  const payload = {
    from,
    to: [details.patientEmail],
    subject: "Your appointment has been rescheduled - OpticSmile",
    content: {
      title: "Appointment Rescheduled",
      name: details.patientName,
      content:
        `Your appointment has been rescheduled. ` +
        `Service: ${details.serviceName}. ` +
        `Dentist: ${details.dentistName}. ` +
        `Branch: ${details.branchName}. ` +
        `Previous schedule: ${oldWhenLabel}. ` +
        `New schedule: ${newWhenLabel}.`,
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
    const errorMessage =
      errorBody?.error?.message || `Email request failed with status ${response.status}`;
    throw new Error(`Failed to send reschedule email: ${errorMessage}`);
  }
}

async function setCancelledState(
  appointmentId: string,
  previousStatus: string | null,
  deletedBy: string,
) {
  const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
  if (!appointmentObjectId) {
    return;
  }

  const db = await getDb();
  const deletedByValue = ObjectId.isValid(deletedBy) ? new ObjectId(deletedBy) : deletedBy;
  await db.collection("appointments").updateOne(
    { _id: appointmentObjectId, permanently_deleted: { $ne: true } },
    {
      $set: {
        status: "cancelled",
        deleted_at: new Date(),
        deleted_previous_status: previousStatus && previousStatus !== "cancelled" ? previousStatus : "pending",
        deleted_by: deletedByValue,
      },
    },
  );
}

async function restoreCancelledState(appointmentId: string) {
  const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
  if (!appointmentObjectId) {
    return { ok: false as const, error: "Invalid appointment ID." };
  }

  const db = await getDb();
  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentObjectId },
    { projection: { status: 1, deleted_previous_status: 1, permanently_deleted: 1 } },
  );
  if (!appointment) {
    return { ok: false as const, error: "Appointment not found." };
  }

  if (appointment.permanently_deleted === true) {
    return { ok: false as const, error: "Appointment is permanently deleted." };
  }

  const currentStatus = String(appointment.status ?? "").toLowerCase();
  if (currentStatus !== "cancelled") {
    return { ok: false as const, error: "Only cancelled appointments can be restored." };
  }

  const nextStatusRaw = String(appointment.deleted_previous_status ?? "pending").toLowerCase();
  const nextStatus = isValidStatus(nextStatusRaw) && nextStatusRaw !== "cancelled"
    ? nextStatusRaw
    : "pending";

  await db.collection("appointments").updateOne(
    { _id: appointmentObjectId },
    {
      $set: { status: nextStatus },
      $unset: { deleted_at: "", deleted_previous_status: "", deleted_by: "" },
    },
  );

  return { ok: true as const };
}

async function getPatientOwnedAppointment(appointmentId: string, patientId: string): Promise<PatientOwnedAppointment | null> {
  const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
  const patientObjectId = ObjectId.isValid(patientId) ? new ObjectId(patientId) : null;
  if (!appointmentObjectId || !patientObjectId) {
    return null;
  }

  const db = await getDb();
  const rows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          _id: appointmentObjectId,
          patient_id: patientObjectId,
          permanently_deleted: { $ne: true },
        },
      },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      {
        $project: {
          patient_id: 1,
          dentist_id: 1,
          branch_id: 1,
          service_id: 1,
          appointment_date: 1,
          status: 1,
          payment_status_override: 1,
          payment_docs: 1,
        },
      },
    ])
    .toArray();

  const row = rows[0] as {
    _id: ObjectId;
    patient_id?: ObjectId;
    dentist_id?: ObjectId;
    branch_id?: ObjectId;
    service_id?: ObjectId;
    appointment_date?: string;
    status?: string;
    payment_status_override?: string;
    payment_docs?: Array<{ amount?: number; status?: string }>;
  } | undefined;

  if (!row) {
    return null;
  }

  const resolvedPatientId = row.patient_id instanceof ObjectId ? row.patient_id.toHexString() : "";
  const resolvedDentistId = row.dentist_id instanceof ObjectId ? row.dentist_id.toHexString() : "";
  const resolvedBranchId = row.branch_id instanceof ObjectId ? row.branch_id.toHexString() : "";
  const resolvedServiceId = row.service_id instanceof ObjectId ? row.service_id.toHexString() : "";
  if (!resolvedPatientId || !resolvedDentistId || !resolvedBranchId || !resolvedServiceId) {
    return null;
  }

  const paidAmount = (row.payment_docs ?? []).reduce((sum, payment) => {
    const status = String(payment.status ?? "").toLowerCase();
    const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
    const amount = Number(payment.amount ?? 0);
    return isPaidStatus && Number.isFinite(amount) ? sum + amount : sum;
  }, 0);

  const paymentStatus =
    row.payment_status_override === "unpaid" ||
    row.payment_status_override === "partial" ||
    row.payment_status_override === "paid"
      ? row.payment_status_override
      : paidAmount > 0
        ? "partial"
        : "unpaid";

  return {
    id: row._id.toHexString(),
    patientId: resolvedPatientId,
    dentistId: resolvedDentistId,
    branchId: resolvedBranchId,
    serviceId: resolvedServiceId,
    appointmentDate: String(row.appointment_date ?? ""),
    status: String(row.status ?? "pending").toLowerCase(),
    paymentStatus,
  };
}

function isValidAppointmentSlotFormat(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "dentist" && session.role !== "staff" && session.role !== "admin" && session.role !== "patient")) {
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

  if (session.role === "patient") {
    const patientAction = String(body?.patientAction ?? "").trim().toLowerCase();
    if (patientAction !== "cancel" && patientAction !== "reschedule") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const appointment = await getPatientOwnedAppointment(appointmentId, session.id);
    if (!appointment) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }

    if (appointment.paymentStatus !== "unpaid") {
      return NextResponse.json({ error: "Only unpaid appointments can be changed by patient." }, { status: 409 });
    }

    if (appointment.status === "cancelled" || appointment.status === "completed") {
      return NextResponse.json({ error: "This appointment can no longer be changed." }, { status: 409 });
    }

    if (patientAction === "cancel") {
      const emailDetails = await getAppointmentEmailDetails(appointmentId);
      await setCancelledState(appointmentId, emailDetails?.currentStatus ?? appointment.status, session.id);

      if (emailDetails && emailDetails.currentStatus !== "cancelled") {
        try {
          await sendAppointmentStatusEmail(req, emailDetails, "cancelled");
        } catch (emailError) {
          console.error("Cancelled appointment email failed:", emailError);
        }
      }

      return NextResponse.json({ ok: true });
    }

    const requestedDate = String(body?.rescheduleDate ?? "").trim();
    if (!isValidAppointmentSlotFormat(requestedDate)) {
      return NextResponse.json({ error: "Invalid reschedule date format." }, { status: 400 });
    }

    if (new Date(requestedDate).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Please select a future time slot." }, { status: 400 });
    }

    const dateOnly = requestedDate.slice(0, 10);
    const slots = await availableSlotsForDentistByDate({
      dentistId: appointment.dentistId,
      branchId: appointment.branchId,
      serviceId: appointment.serviceId,
      date: dateOnly,
    });
    const selectedSlot = slots.find((slot) => slot.slot === requestedDate);
    if (!selectedSlot || selectedSlot.status !== "available") {
      return NextResponse.json({ error: "Selected slot is no longer available." }, { status: 409 });
    }

    const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
    if (!appointmentObjectId) {
      return NextResponse.json({ error: "Invalid appointment ID." }, { status: 400 });
    }

    const emailDetails = await getAppointmentEmailDetails(appointmentId);

    const db = await getDb();
    await db.collection("appointments").updateOne(
      { _id: appointmentObjectId, patient_id: new ObjectId(session.id), permanently_deleted: { $ne: true } },
      {
        $set: {
          appointment_date: requestedDate,
          status: "pending",
          updated_at: new Date(),
        },
        $unset: {
          deleted_at: "",
          deleted_previous_status: "",
          deleted_by: "",
        },
      },
    );

    if (emailDetails) {
      try {
        await sendAppointmentRescheduleEmail(req, emailDetails, requestedDate);
      } catch (emailError) {
        console.error("Rescheduled appointment email failed:", emailError);
      }
    }

    return NextResponse.json({ ok: true });
  }

  if (body?.restore === true) {
    if (session.role === "dentist") {
      const ownsAppointment = await appointmentBelongsToDentist(appointmentId, session.id);
      if (!ownsAppointment) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const restoreResult = await restoreCancelledState(appointmentId);
    if (!restoreResult.ok) {
      return NextResponse.json({ error: restoreResult.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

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

    const nextStatus = body.status.trim().toLowerCase();
    const shouldNotify = nextStatus === "confirmed" || nextStatus === "cancelled";
    const emailDetails = shouldNotify ? await getAppointmentEmailDetails(appointmentId) : null;

    if (nextStatus === "cancelled") {
      await setCancelledState(appointmentId, emailDetails?.currentStatus ?? null, session.id);
    } else {
      await updateAppointmentStatus(appointmentId, body.status);
    }

    if (nextStatus === "confirmed" && emailDetails && emailDetails.currentStatus !== "confirmed") {
      try {
        await sendAppointmentStatusEmail(req, emailDetails, "confirmed");
      } catch (emailError) {
        console.error("Confirmed appointment email failed:", emailError);
      }
    }

    if (nextStatus === "cancelled" && emailDetails && emailDetails.currentStatus !== "cancelled") {
      try {
        await sendAppointmentStatusEmail(req, emailDetails, "cancelled");
      } catch (emailError) {
        console.error("Cancelled appointment email failed:", emailError);
      }
    }

    return NextResponse.json({ ok: true });
  }

  if (typeof body?.dentistNote === "string") {
    if (session.role === "dentist") {
      const ownsAppointment = await appointmentBelongsToDentist(appointmentId, session.id);
      if (!ownsAppointment) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    await updateAppointmentDentistNote(appointmentId, body.dentistNote.trim());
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

  if (typeof body?.appointmentDate === "string") {
    if (session.role !== "staff" && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const requestedDate = String(body.appointmentDate ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(requestedDate)) {
      return NextResponse.json({ error: "Invalid appointment date format." }, { status: 400 });
    }

    if (new Date(requestedDate).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Please select a future time slot." }, { status: 400 });
    }

    const appointmentObjectId = ObjectId.isValid(appointmentId) ? new ObjectId(appointmentId) : null;
    if (!appointmentObjectId) {
      return NextResponse.json({ error: "Invalid appointment ID." }, { status: 400 });
    }

    const db = await getDb();
    const appointment = await db.collection("appointments").findOne(
      { _id: appointmentObjectId, permanently_deleted: { $ne: true } },
      { projection: { dentist_id: 1, branch_id: 1, service_id: 1, appointment_date: 1 } },
    );

    if (!appointment) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }

    const currentDate = String(appointment.appointment_date ?? "").trim();
    if (currentDate === requestedDate) {
      return NextResponse.json({ ok: true });
    }

    const dentistId = appointment.dentist_id instanceof ObjectId ? appointment.dentist_id.toHexString() : "";
    const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id.toHexString() : "";
    const serviceId = appointment.service_id instanceof ObjectId ? appointment.service_id.toHexString() : "";
    if (!dentistId || !branchId || !serviceId) {
      return NextResponse.json({ error: "Appointment is missing required schedule details." }, { status: 400 });
    }

    const dateOnly = requestedDate.slice(0, 10);
    const slots = await availableSlotsForDentistByDate({
      dentistId,
      branchId,
      serviceId,
      date: dateOnly,
    });

    const selectedSlot = slots.find((slot) => slot.slot === requestedDate);
    if (!selectedSlot || selectedSlot.status !== "available") {
      return NextResponse.json({ error: "Selected slot is no longer available." }, { status: 409 });
    }

    await db.collection("appointments").updateOne(
      { _id: appointmentObjectId, permanently_deleted: { $ne: true } },
      {
        $set: {
          appointment_date: requestedDate,
          status: "pending",
          updated_at: new Date(),
        },
      },
    );

    return NextResponse.json({ ok: true });
  }

  if (body?.billingDiscount !== undefined) {
    if (session.role !== "staff" && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const billingDiscount = body.billingDiscount;
    if (billingDiscount === null) {
      await updateAppointmentBillingDiscount(appointmentId, { type: null, value: 0, reason: "" });
      return NextResponse.json({ ok: true });
    }

    if (typeof billingDiscount !== "object") {
      return NextResponse.json({ error: "Invalid billing discount payload." }, { status: 400 });
    }

    const normalizedType =
      billingDiscount.type === "percent" || billingDiscount.type === "flat"
        ? billingDiscount.type
        : null;
    const normalizedValue = Number(billingDiscount.value ?? 0);
    const normalizedReason = String(billingDiscount.reason ?? "").trim();

    if (!normalizedType || !Number.isFinite(normalizedValue) || normalizedValue <= 0) {
      await updateAppointmentBillingDiscount(appointmentId, { type: null, value: 0, reason: "" });
      return NextResponse.json({ ok: true });
    }

    await updateAppointmentBillingDiscount(appointmentId, {
      type: normalizedType,
      value: normalizedValue,
      reason: normalizedReason,
    });
    return NextResponse.json({ ok: true });
  }

  if (body?.settleOnsitePayment === true) {
    if (session.role !== "staff" && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const note = String(body?.onsitePaymentNote ?? "").trim();
    const onsiteDiscountRaw = body?.onsiteBillingDiscount;
    const onsiteDiscount = (() => {
      if (onsiteDiscountRaw === null || onsiteDiscountRaw === undefined) {
        return null;
      }

      if (typeof onsiteDiscountRaw !== "object") {
        return null;
      }

      const normalizedType = onsiteDiscountRaw.type === "percent" || onsiteDiscountRaw.type === "flat"
        ? onsiteDiscountRaw.type
        : null;
      const normalizedValue = Number(onsiteDiscountRaw.value ?? 0);
      const normalizedReason = String(onsiteDiscountRaw.reason ?? "").trim();

      if (!normalizedType || !Number.isFinite(normalizedValue) || normalizedValue <= 0) {
        return null;
      }

      return {
        type: normalizedType,
        value: normalizedValue,
        reason: normalizedReason,
      };
    })();

    const result = await settleAppointmentOutstandingOnsite(appointmentId, {
      receivedBy: session.id,
      note,
      discount: onsiteDiscount,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }

    try {
      await sendPaymentConfirmationEmail(result.paymentId);
    } catch (error) {
      console.error("Onsite payment confirmation email failed:", error);
    }

    return NextResponse.json({ ok: true, paymentId: result.paymentId, settledAmount: result.settledAmount });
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

  const emailDetails = await getAppointmentEmailDetails(appointmentId);

  await setCancelledState(appointmentId, emailDetails?.currentStatus ?? null, session.id);

  if (emailDetails && emailDetails.currentStatus !== "cancelled") {
    try {
      await sendAppointmentStatusEmail(req, emailDetails, "cancelled");
    } catch (emailError) {
      console.error("Cancelled appointment email failed:", emailError);
    }
  }

  return NextResponse.json({ ok: true });
}
