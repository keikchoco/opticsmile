import { ObjectId } from "mongodb";
import { getDb } from "./db";
import type { UserSession } from "./types";
import { EmailTemplate } from "@/components/email-template";
import {
  getBranchScheduleByObjectId,
  getDentistScheduleByObjectId,
  buildConstrainedTimeSlots,
  expandOccupiedSlots,
  hasContiguousSlots,
  addMinutes,
} from "./queries";

export type RequestType = "reschedule" | "cancellation";

export async function createAppointmentChangeRequest(input: {
  req: Request;
  session: UserSession;
  appointmentId: string;
  type: RequestType;
  requestedSlot?: string | null;
  reason?: string | null;
  requestedByRole: "patient" | "staff" | "admin";
  requestedByName: string;
  existingRequestId?: string | null;
}) {
  const db = await getDb();
  const appointmentObjectId = ObjectId.isValid(input.appointmentId) ? new ObjectId(input.appointmentId) : null;
  if (!appointmentObjectId) {
    throw new Error("Invalid appointment id.");
  }

  const appointment = await db.collection("appointments").findOne({ _id: appointmentObjectId });
  if (!appointment) {
    throw new Error("Appointment not found.");
  }

  const appointmentPatientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id.toHexString() : String(appointment.patient_id ?? "");
  const appointmentBranchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id.toHexString() : String(appointment.branch_id ?? "");
  const isOwnAppointment = appointmentPatientId === input.session.id;
  const isBranchScopedStaff = input.session.role === "staff" && Boolean(input.session.branchId) && input.session.branchId === appointmentBranchId;
  const isAdmin = input.session.role === "admin";

  if (input.session.role === "patient" && !isOwnAppointment) {
    throw new Error("You can only request changes for your own appointments.");
  }

  if (input.session.role === "staff" && !isBranchScopedStaff) {
    throw new Error("You can only request changes for appointments in your branch.");
  }

  if (input.session.role === "admin" && !isOwnAppointment && !isAdmin) {
    throw new Error("You are not allowed to request changes for this appointment.");
  }

  const requestedByRole = input.requestedByRole;
  const requestedByName = String(input.requestedByName ?? "").trim() || input.session.name || requestedByRole;

  if (input.type === "reschedule") {
    const slot = String(input.requestedSlot ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot)) {
      throw new Error("Invalid requested slot format.");
    }

    // Validate against branch + dentist schedules and existing appointments
    const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;
    const dentistId = appointment.dentist_id instanceof ObjectId ? appointment.dentist_id : null;
    if (!branchId || !dentistId) {
      throw new Error("Appointment missing branch or dentist reference.");
    }

    const [branchSchedule, dentistSchedule] = await Promise.all([
      getBranchScheduleByObjectId(db, branchId),
      getDentistScheduleByObjectId(db, dentistId),
    ]);

    const slotDate = slot.slice(0, 10);
    const allowedSlots = buildConstrainedTimeSlots(slotDate, [branchSchedule, dentistSchedule]);
    if (!allowedSlots.includes(slot)) {
      throw new Error("Requested slot is outside clinic or dentist availability.");
    }

    // get service duration
    const serviceDoc = await db.collection("services").findOne({ _id: appointment.service_id });
    const durationMinutes = Number(serviceDoc?.duration_minutes ?? 30);
    const appointmentNeededSlots = expandOccupiedSlots(slot, durationMinutes);
    const allSlotsSet = new Set(allowedSlots);
    if (!hasContiguousSlots(slot, durationMinutes, allSlotsSet)) {
      throw new Error("Requested slot does not have enough contiguous clinic blocks.");
    }

    // check for existing occupied slots
    const dayStart = `${slotDate}T00:00`;
    const dayEnd = `${slotDate}T23:59`;
    const dayAppointments = await db.collection("appointments").aggregate([
      { $match: { dentist_id: dentistId, permanently_deleted: { $ne: true }, status: { $ne: "cancelled" }, appointment_date: { $gte: dayStart, $lte: dayEnd } } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $unwind: { path: "$service_doc", preserveNullAndEmptyArrays: true } },
      { $project: { appointment_date: 1, duration_minutes: "$service_doc.duration_minutes" } },
    ]).toArray();

    const occupied = new Set<string>();
    for (const row of dayAppointments) {
      const ad = String((row as any).appointment_date ?? "").slice(0, 16);
      if (!ad) continue;
      const dur = Number((row as any).duration_minutes ?? 30);
      for (const s of expandOccupiedSlots(ad, dur)) occupied.add(s);
    }

    for (const s of appointmentNeededSlots) {
      if (occupied.has(s)) {
        throw new Error("Requested slot overlaps existing appointments.");
      }
    }
  }

  const now = new Date().toISOString();
  const requestDoc = {
    appointment_id: appointmentObjectId,
    type: input.type,
    requested_by: requestedByName,
    requested_by_role: requestedByRole,
    requested_at: now,
    status: "pending",
    reason: input.reason ?? "",
    requested_slot: input.requestedSlot ?? null,
  } as any;

  let resultId: ObjectId;
  const existingRequestObjectId = input.existingRequestId && ObjectId.isValid(input.existingRequestId) ? new ObjectId(input.existingRequestId) : null;
  if (existingRequestObjectId) {
    const existingRequest = await db.collection("appointment_change_requests").findOne({ _id: existingRequestObjectId });
    if (!existingRequest) {
      throw new Error("Existing request not found.");
    }
    if (String(existingRequest.status ?? "") !== "pending") {
      throw new Error("Existing request is no longer pending.");
    }
    if (String(existingRequest.appointment_id ?? "") !== appointmentObjectId.toHexString()) {
      throw new Error("Existing request does not match this appointment.");
    }
    if (String(existingRequest.type ?? "") !== input.type) {
      throw new Error("Existing request type does not match.");
    }

    await db.collection("appointment_change_requests").updateOne(
      { _id: existingRequestObjectId },
      {
        $set: {
          requested_by: requestedByName,
          requested_by_role: requestedByRole,
          requested_at: now,
          reason: input.reason ?? "",
          requested_slot: input.requestedSlot ?? null,
          updated_at: now,
        },
      },
    );
    resultId = existingRequestObjectId;
  } else {
    const result = await db.collection("appointment_change_requests").insertOne(requestDoc);
    resultId = result.insertedId;
  }

  // notify admin/staff or patient depending on flow
  try {
    const sendUrl = new URL("/api/send", input.req.url);
    const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;

    const patient = await db.collection("users").findOne({ _id: appointment.patient_id });
    const patientEmail = String(patient?.email ?? "").trim();
    const patientName = String(patient?.name ?? "Patient").trim() || "Patient";

    const branch = appointment.branch_id ? await db.collection("branches").findOne({ _id: appointment.branch_id }) : null;
    const dentist = appointment.dentist_id ? await db.collection("users").findOne({ _id: appointment.dentist_id }) : null;
    const service = appointment.service_id ? await db.collection("services").findOne({ _id: appointment.service_id }) : null;

    const subjectPrefix = input.type === "reschedule" ? "Reschedule" : "Cancellation";

    // if patient requested, notify staff/admins in branch
    if (requestedByRole === "patient") {
      const branchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id : null;
      const staff = branchId
        ? await db.collection("users").find({ branch_id: branchId, role: { $in: ["staff", "admin"] }, deleted_at: { $exists: false } }).toArray()
        : [];
      const to = staff.map((s: any) => String(s.email ?? "").trim()).filter(Boolean);
      if (to.length > 0) {
        const payload = {
          from,
          to,
          subject: `${subjectPrefix} request for appointment ${appointment._id.toHexString()}`,
          content: {
            title: `${subjectPrefix} Requested`,
            name: "Clinic staff",
            content: `${requestedByName} requested a ${input.type} for appointment ${appointment._id.toHexString()}. Reason: ${input.reason ?? "(none)"}.` + (input.requestedSlot ? ` Requested slot: ${input.requestedSlot}` : ""),
          },
        };

        await fetch(sendUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      }
    } else {
      // staff/admin requested: notify patient to approve/deny
      if (patientEmail) {
        const payload = {
          from,
          to: [patientEmail],
          subject: `${subjectPrefix} requested for your appointment`,
          content: {
            title: `${subjectPrefix} Requested`,
            name: patientName,
            content: `${requestedByName} requested a ${input.type} for your appointment. Reason: ${input.reason ?? "(none)"}.` + (input.requestedSlot ? ` Requested slot: ${input.requestedSlot}` : ""),
          },
        };
        await fetch(sendUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      }
    }
  } catch (err) {
    console.error("Failed to send appointment change notification:", err);
  }

  return { id: resultId.toHexString(), updated: Boolean(existingRequestObjectId) };
}

export async function reviewAppointmentChangeRequest(input: {
  req: Request;
  session: UserSession;
  requestId: string;
  action: "approve" | "deny";
  reason?: string | null;
}) {
  const db = await getDb();
  const requestId = ObjectId.isValid(input.requestId) ? new ObjectId(input.requestId) : null;
  if (!requestId) throw new Error("Invalid request id.");

  const reqDoc = await db.collection("appointment_change_requests").findOne({ _id: requestId });
  if (!reqDoc) throw new Error("Request not found.");
  if (reqDoc.status !== "pending") throw new Error("Request already reviewed.");

  const appointment = await db.collection("appointments").findOne({ _id: reqDoc.appointment_id });
  if (!appointment) throw new Error("Related appointment not found.");

  const appointmentPatientId = appointment.patient_id instanceof ObjectId ? appointment.patient_id.toHexString() : String(appointment.patient_id ?? "");
  const appointmentBranchId = appointment.branch_id instanceof ObjectId ? appointment.branch_id.toHexString() : String(appointment.branch_id ?? "");
  const requestRequestedByRole = String(reqDoc.requested_by_role ?? "").trim() || String(reqDoc.requested_by ?? "").trim();
  const isOwnPatientRequest = input.session.role === "patient" && appointmentPatientId === input.session.id && requestRequestedByRole !== "patient";
  const isBranchStaff = (input.session.role === "staff" && input.session.branchId && input.session.branchId === appointmentBranchId) || input.session.role === "admin";

  if (input.session.role === "patient") {
    if (!isOwnPatientRequest) {
      throw new Error("You can only approve or deny staff-requested changes for your own appointments.");
    }
  } else if (input.session.role === "staff") {
    if (!isBranchStaff) {
      throw new Error("You can only review requests for appointments in your branch.");
    }
    if (requestRequestedByRole !== "patient") {
      throw new Error("Staff can only review patient-requested changes.");
    }
  } else if (input.session.role === "admin") {
    if (requestRequestedByRole !== "patient") {
      throw new Error("Admins can only review patient-requested changes.");
    }
  } else {
    throw new Error("You are not allowed to review appointment requests.");
  }

  const now = new Date().toISOString();
  const update: any = { status: input.action === "approve" ? "approved" : "denied", reviewed_at: now, response_reason: input.reason ?? "" };

  await db.collection("appointment_change_requests").updateOne({ _id: requestId }, { $set: update });

  try {
    const sendUrl = new URL("/api/send", input.req.url);
    const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;

    const patient = await db.collection("users").findOne({ _id: appointment.patient_id });
    const patientEmail = String(patient?.email ?? "").trim();
    const patientName = String(patient?.name ?? "Patient").trim() || "Patient";

    if (input.action === "approve") {
      if (reqDoc.type === "reschedule") {
        // update appointment date
        if (reqDoc.requested_slot) {
          await db.collection("appointments").updateOne({ _id: reqDoc.appointment_id }, { $set: { appointment_date: reqDoc.requested_slot, updated_at: now } });
        }
      } else if (reqDoc.type === "cancellation") {
        await db.collection("appointments").updateOne({ _id: reqDoc.appointment_id }, { $set: { status: "cancelled", cancelled_at: now, updated_at: now } });
      }

      if (patientEmail) {
        const payload = {
          from,
          to: [patientEmail],
          subject: `Your ${reqDoc.type} request was approved`,
          content: {
            title: `${reqDoc.type === "reschedule" ? "Reschedule" : "Cancellation"} Approved`,
            name: patientName,
            content: `Your ${reqDoc.type} request for appointment ${reqDoc.appointment_id.toHexString()} was approved.` + (input.reason ? ` Note: ${input.reason}` : ""),
          },
        };
        await fetch(sendUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      }
    } else {
      // denied
      if (patientEmail) {
        const payload = {
          from,
          to: [patientEmail],
          subject: `Your ${reqDoc.type} request was denied`,
          content: {
            title: `${reqDoc.type === "reschedule" ? "Reschedule" : "Cancellation"} Denied`,
            name: patientName,
            content: `Your ${reqDoc.type} request for appointment ${reqDoc.appointment_id.toHexString()} was denied.` + (input.reason ? ` Reason: ${input.reason}` : ""),
          },
        };
        await fetch(sendUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      }
    }
  } catch (err) {
    console.error("Failed to send request review email:", err);
  }

  return { ok: true };
}
