import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getMayaCheckoutDetails, normalizeMayaStatus } from "@/lib/maya";
import { sendPaymentConfirmationEmail } from "@/lib/payment-confirmation";

type PaymentIntentRecord = {
  _id: ObjectId;
  provider?: string;
  checkout_id?: string;
  request_reference_number?: string;
  patient_id?: ObjectId;
  appointment_id?: ObjectId;
  amount?: number;
  status?: string;
  payment_record_id?: ObjectId;
  discount_type?: "percent" | "flat" | null;
  discount_value?: number;
  discount_reason?: string;
  discount_amount?: number;
};

type ReconcileResult =
  | { ok: false; reason: "invalid_patient" | "intent_not_found" | "invalid_appointment_reference" }
  | { ok: true; finalized: false; status: "pending" | "failed" }
  | { ok: true; finalized: true; paymentId: string };

function shouldDebugPayments() {
  return String(process.env.PAYMENT_DEBUG_LOGS ?? "").trim().toLowerCase() === "true";
}

function debugId(value: unknown) {
  const input = String(value ?? "").trim();
  if (!input) return "-";
  if (input.length <= 12) return input;
  return `${input.slice(0, 6)}...${input.slice(-6)}`;
}

async function finalizeIntent(intent: PaymentIntentRecord): Promise<ReconcileResult> {
  const db = await getDb();

  if (!intent.checkout_id) {
    return { ok: false, reason: "intent_not_found" };
  }

  const maya = await getMayaCheckoutDetails(intent.checkout_id);
  const normalizedStatus = normalizeMayaStatus(maya.status);
  const now = new Date().toISOString();

  if (shouldDebugPayments()) {
    console.info("[payment-debug][reconcile] finalizeIntent status lookup", {
      intentId: intent._id.toHexString(),
      checkoutId: debugId(intent.checkout_id),
      rrn: debugId(intent.request_reference_number ?? maya.requestReferenceNumber),
      rawStatus: maya.status,
      normalizedStatus,
    });
  }

  await db.collection("payment_intents").updateOne(
    { _id: intent._id },
    {
      $set: {
        status: normalizedStatus,
        updated_at: now,
        lookup_payload: maya.raw,
      },
    },
  );

  if (normalizedStatus !== "paid") {
    if (shouldDebugPayments()) {
      console.info("[payment-debug][reconcile] non-paid status, no payment record created", {
        intentId: intent._id.toHexString(),
        normalizedStatus,
      });
    }
    return { ok: true, finalized: false, status: normalizedStatus as "pending" | "failed" };
  }

  if (!(intent.appointment_id instanceof ObjectId)) {
    return { ok: false, reason: "invalid_appointment_reference" };
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: intent.appointment_id },
    { projection: { status: 1, forfeited_reason: 1 } },
  );
  const appointmentStatus = String(appointment?.status ?? "").toLowerCase();
  const forfeitedReason = String(appointment?.forfeited_reason ?? "").toLowerCase();
  if (appointmentStatus === "cancelled" && forfeitedReason === "downpayment_timeout") {
    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          status: "failed",
          failed_reason: "booking_hold_timeout",
          updated_at: now,
        },
      },
    );
    return { ok: true, finalized: false, status: "failed" };
  }

  const existingPayment = await db.collection("payments").findOne(
    { provider: "maya", provider_reference: intent.checkout_id },
    { projection: { _id: 1 } },
  );

  if (existingPayment?._id instanceof ObjectId) {
    if (shouldDebugPayments()) {
      console.info("[payment-debug][reconcile] existing payment record found", {
        intentId: intent._id.toHexString(),
        paymentId: existingPayment._id.toHexString(),
        checkoutId: debugId(intent.checkout_id),
      });
    }

    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          payment_record_id: existingPayment._id,
          updated_at: now,
        },
      },
    );

    try {
      await sendPaymentConfirmationEmail(existingPayment._id);
    } catch {
      // Reconciliation should continue even if email dispatch fails.
    }

    return { ok: true, finalized: true, paymentId: existingPayment._id.toHexString() };
  }

  const amount = Number(intent.amount ?? 0);
  if (shouldDebugPayments()) {
    console.info("[payment-debug][reconcile] creating payment record", {
      intentId: intent._id.toHexString(),
      checkoutId: debugId(intent.checkout_id),
      rrn: debugId(maya.requestReferenceNumber ?? intent.request_reference_number),
      appointmentId: intent.appointment_id?.toHexString?.() ?? "-",
      amount: Number(amount.toFixed(2)),
    });
  }

  const created = await db.collection("payments").insertOne({
    appointment_id: intent.appointment_id,
    amount: Number(amount.toFixed(2)),
    status: "paid",
    provider: "maya",
    provider_reference: intent.checkout_id,
    request_reference_number: maya.requestReferenceNumber ?? intent.request_reference_number,
    discount_type: intent.discount_type ?? null,
    discount_value: Number(intent.discount_value ?? 0),
    discount_reason: String(intent.discount_reason ?? ""),
    discount_amount: Number(intent.discount_amount ?? 0),
    created_at: now,
    paid_at: now,
  });

  await db.collection("payment_intents").updateOne(
    { _id: intent._id },
    {
      $set: {
        payment_record_id: created.insertedId,
        updated_at: now,
      },
    },
  );

  try {
    await sendPaymentConfirmationEmail(created.insertedId);
  } catch {
    // Reconciliation should continue even if email dispatch fails.
  }

  return { ok: true, finalized: true, paymentId: created.insertedId.toHexString() };
}

export async function reconcileMayaPaymentForPatient(patientId: string, requestReferenceNumber?: string | null) {
  if (!ObjectId.isValid(patientId)) {
    return { ok: false, reason: "invalid_patient" as const };
  }

  const db = await getDb();
  const patientObjectId = new ObjectId(patientId);

  const intentQuery: {
    provider: string;
    patient_id: ObjectId;
    request_reference_number?: string;
    status?: { $in: string[] };
  } = {
    provider: "maya",
    patient_id: patientObjectId,
  };

  const trimmedRrn = requestReferenceNumber?.trim();
  if (trimmedRrn) {
    intentQuery.request_reference_number = trimmedRrn;
  } else {
    intentQuery.status = { $in: ["pending"] };
  }

  const intent = await db.collection("payment_intents").findOne(intentQuery, {
    sort: { updated_at: -1 },
  }) as PaymentIntentRecord | null;

  if (shouldDebugPayments()) {
    console.info("[payment-debug][reconcile] reconcileMayaPaymentForPatient lookup", {
      patientId: debugId(patientId),
      rrn: debugId(trimmedRrn),
      foundIntent: Boolean(intent),
      intentId: intent?._id?.toHexString?.() ?? "-",
      intentStatus: intent?.status ?? "-",
    });
  }

  if (!intent) {
    return { ok: false, reason: "intent_not_found" as const };
  }

  return finalizeIntent(intent);
}

export async function reconcilePendingMayaPaymentsForPatient(patientId: string, limit = 5) {
  if (!ObjectId.isValid(patientId)) {
    return { ok: false, reason: "invalid_patient" as const, finalizedCount: 0 };
  }

  const db = await getDb();
  const patientObjectId = new ObjectId(patientId);

  const pendingIntents = await db.collection("payment_intents").find(
    {
      provider: "maya",
      patient_id: patientObjectId,
      status: { $in: ["pending"] },
    },
    {
      sort: { updated_at: -1 },
      limit,
    },
  ).toArray() as PaymentIntentRecord[];

  if (shouldDebugPayments()) {
    console.info("[payment-debug][reconcile] reconcilePendingMayaPaymentsForPatient", {
      patientId: debugId(patientId),
      limit,
      pendingCount: pendingIntents.length,
      pendingIntentIds: pendingIntents.map((intent) => intent._id.toHexString()),
    });
  }

  let finalizedCount = 0;
  for (const intent of pendingIntents) {
    try {
      const result = await finalizeIntent(intent);
      if (result.ok && result.finalized) {
        finalizedCount += 1;
      }
    } catch {
      // Skip intent when provider lookup fails; keep processing others.
    }
  }

  return { ok: true, finalizedCount };
}

export async function finalizeMayaIntentByReference(
  patientId: string,
  requestReferenceNumber: string,
) {
  if (!ObjectId.isValid(patientId)) {
    return { ok: false, reason: "invalid_patient" as const };
  }

  const trimmedRrn = requestReferenceNumber.trim();
  if (!trimmedRrn) {
    return { ok: false, reason: "intent_not_found" as const };
  }

  const db = await getDb();
  const patientObjectId = new ObjectId(patientId);

  const intent = await db.collection("payment_intents").findOne(
    {
      provider: "maya",
      patient_id: patientObjectId,
      request_reference_number: trimmedRrn,
    },
    { sort: { updated_at: -1 } },
  ) as PaymentIntentRecord | null;

  if (!intent) {
    return { ok: false, reason: "intent_not_found" as const };
  }

  if (!(intent.appointment_id instanceof ObjectId) || !intent.checkout_id) {
    return { ok: false, reason: "invalid_appointment_reference" as const };
  }

  const now = new Date().toISOString();

  let normalizedStatus: "pending" | "failed" | "paid" = "pending";
  try {
    const maya = await getMayaCheckoutDetails(intent.checkout_id);
    normalizedStatus = normalizeMayaStatus(maya.status);

    if (shouldDebugPayments()) {
      console.info("[payment-debug][reconcile] finalizeMayaIntentByReference status lookup", {
        intentId: intent._id.toHexString(),
        checkoutId: debugId(intent.checkout_id),
        rrn: debugId(intent.request_reference_number),
        rawStatus: maya.status,
        normalizedStatus,
      });
    }

    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          status: normalizedStatus,
          lookup_payload: maya.raw,
          updated_at: now,
        },
      },
    );
  } catch {
    // If Maya lookup is unavailable, keep intent pending and do not mark as paid.
    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          status: "pending",
          updated_at: now,
        },
      },
    );
    return { ok: true, finalized: false, status: "pending" as const };
  }

  if (normalizedStatus !== "paid") {
    return { ok: true, finalized: false, status: normalizedStatus as "pending" | "failed" };
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: intent.appointment_id },
    { projection: { status: 1, forfeited_reason: 1 } },
  );
  const appointmentStatus = String(appointment?.status ?? "").toLowerCase();
  const forfeitedReason = String(appointment?.forfeited_reason ?? "").toLowerCase();
  if (appointmentStatus === "cancelled" && forfeitedReason === "downpayment_timeout") {
    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          status: "failed",
          failed_reason: "booking_hold_timeout",
          updated_at: now,
        },
      },
    );
    return { ok: true, finalized: false, status: "failed" as const };
  }

  const existingPayment = await db.collection("payments").findOne(
    { provider: "maya", provider_reference: intent.checkout_id },
    { projection: { _id: 1 } },
  );

  if (existingPayment?._id instanceof ObjectId) {
    await db.collection("payment_intents").updateOne(
      { _id: intent._id },
      {
        $set: {
          status: "paid",
          payment_record_id: existingPayment._id,
          updated_at: now,
        },
      },
    );

    try {
      await sendPaymentConfirmationEmail(existingPayment._id);
    } catch {
      // Finalization should continue even if email dispatch fails.
    }

    return { ok: true, finalized: true, paymentId: existingPayment._id.toHexString() };
  }

  const amount = Number(intent.amount ?? 0);
  const created = await db.collection("payments").insertOne({
    appointment_id: intent.appointment_id,
    amount: Number(amount.toFixed(2)),
    status: "paid",
    provider: "maya",
    provider_reference: intent.checkout_id,
    request_reference_number: intent.request_reference_number,
    discount_type: intent.discount_type ?? null,
    discount_value: Number(intent.discount_value ?? 0),
    discount_reason: String(intent.discount_reason ?? ""),
    discount_amount: Number(intent.discount_amount ?? 0),
    created_at: now,
    paid_at: now,
  });

  await db.collection("payment_intents").updateOne(
    { _id: intent._id },
    {
      $set: {
        status: "paid",
        payment_record_id: created.insertedId,
        updated_at: now,
      },
    },
  );

  try {
    await sendPaymentConfirmationEmail(created.insertedId);
  } catch {
    // Finalization should continue even if email dispatch fails.
  }

  return { ok: true, finalized: true, paymentId: created.insertedId.toHexString() };
}
