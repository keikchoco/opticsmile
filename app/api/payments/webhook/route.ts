import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import {
  extractMayaWebhookDetails,
  normalizeMayaStatus,
  verifyMayaWebhookSignature,
} from "@/lib/maya";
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

function shouldDebugPayments() {
  return String(process.env.PAYMENT_DEBUG_LOGS ?? "").trim().toLowerCase() === "true";
}

function debugId(value: unknown) {
  const input = String(value ?? "").trim();
  if (!input) return "-";
  if (input.length <= 12) return input;
  return `${input.slice(0, 6)}...${input.slice(-6)}`;
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signatureHeader =
    req.headers.get("x-maya-signature") ??
    req.headers.get("x-paymaya-signature");

  const secret = process.env.MAYA_WEBHOOK_SECRET ?? "";
  const isValidSignature = verifyMayaWebhookSignature({
    rawBody,
    signatureHeader,
    secret,
  });

  if (!isValidSignature) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  const payload = (() => {
    try {
      return JSON.parse(rawBody || "{}");
    } catch {
      return null;
    }
  })();
  if (!payload) {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const details = extractMayaWebhookDetails(payload);
  if (!details.checkoutId && !details.requestReferenceNumber) {
    return NextResponse.json({ error: "Missing checkout reference." }, { status: 400 });
  }

  const db = await getDb();
  const orConditions: Array<{ checkout_id: string } | { request_reference_number: string }> = [];
  if (details.checkoutId) {
    orConditions.push({ checkout_id: details.checkoutId });
  }
  if (details.requestReferenceNumber) {
    orConditions.push({ request_reference_number: details.requestReferenceNumber });
  }

  const intentQuery = {
    provider: "maya",
    $or: orConditions,
  };

  if (intentQuery.$or.length === 0) {
    return NextResponse.json({ error: "Missing payment intent lookup keys." }, { status: 400 });
  }

  const intent = await db.collection("payment_intents").findOne(intentQuery) as PaymentIntentRecord | null;
  if (!intent) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const now = new Date().toISOString();
  const normalizedStatus = normalizeMayaStatus(details.status);

  if (shouldDebugPayments()) {
    console.info("[payment-debug][webhook] received", {
      checkoutId: debugId(details.checkoutId),
      rrn: debugId(details.requestReferenceNumber),
      rawStatus: details.status,
      normalizedStatus,
      intentId: intent._id.toHexString(),
    });
  }

  const updateResult = await db.collection("payment_intents").findOneAndUpdate(
    { _id: intent._id },
    {
      $set: {
        status: normalizedStatus,
        updated_at: now,
        webhook_payload: payload,
      },
    },
    { returnDocument: "after" },
  );

  const latestIntent = (updateResult ?? intent) as PaymentIntentRecord;
  if (normalizedStatus !== "paid") {
    if (shouldDebugPayments()) {
      console.info("[payment-debug][webhook] skipping payment insert due to non-paid status", {
        intentId: latestIntent._id.toHexString(),
        checkoutId: debugId(details.checkoutId ?? latestIntent.checkout_id),
        rrn: debugId(details.requestReferenceNumber ?? latestIntent.request_reference_number),
        normalizedStatus,
      });
    }
    return NextResponse.json({ ok: true, status: normalizedStatus });
  }

  if (!(latestIntent.appointment_id instanceof ObjectId)) {
    return NextResponse.json({ error: "Payment intent has invalid appointment reference." }, { status: 422 });
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: latestIntent.appointment_id },
    { projection: { status: 1, forfeited_reason: 1 } },
  );
  const appointmentStatus = String(appointment?.status ?? "").toLowerCase();
  const forfeitedReason = String(appointment?.forfeited_reason ?? "").toLowerCase();
  if (appointmentStatus === "cancelled" && forfeitedReason === "downpayment_timeout") {
    await db.collection("payment_intents").updateOne(
      { _id: latestIntent._id },
      {
        $set: {
          status: "failed",
          failed_reason: "booking_hold_timeout",
          updated_at: now,
        },
      },
    );
    return NextResponse.json({ ok: true, ignored: true, reason: "booking_hold_timeout" });
  }

  const checkoutId = details.checkoutId ?? latestIntent.checkout_id ?? "";
  const existingPayment = checkoutId
    ? await db.collection("payments").findOne({ provider: "maya", provider_reference: checkoutId }, { projection: { _id: 1 } })
    : null;

  if (existingPayment?._id instanceof ObjectId) {
    if (shouldDebugPayments()) {
      console.info("[payment-debug][webhook] existing payment record reused", {
        intentId: latestIntent._id.toHexString(),
        paymentId: existingPayment._id.toHexString(),
        checkoutId: debugId(checkoutId),
      });
    }

    await db.collection("payment_intents").updateOne(
      { _id: latestIntent._id },
      {
        $set: {
          payment_record_id: existingPayment._id,
          updated_at: now,
        },
      },
    );

    try {
      await sendPaymentConfirmationEmail(existingPayment._id);
    } catch (error) {
      console.error("Payment confirmation email failed:", error);
    }

    return NextResponse.json({ ok: true, status: normalizedStatus, paymentId: existingPayment._id.toHexString() });
  }

  const amount = Number(latestIntent.amount ?? 0);
  if (shouldDebugPayments()) {
    console.info("[payment-debug][webhook] creating payment record", {
      intentId: latestIntent._id.toHexString(),
      appointmentId: latestIntent.appointment_id?.toHexString?.() ?? "-",
      checkoutId: debugId(checkoutId),
      rrn: debugId(latestIntent.request_reference_number ?? details.requestReferenceNumber),
      amount: Number(amount.toFixed(2)),
    });
  }

  const created = await db.collection("payments").insertOne({
    appointment_id: latestIntent.appointment_id,
    amount: Number(amount.toFixed(2)),
    status: "paid",
    provider: "maya",
    provider_reference: checkoutId,
    request_reference_number: latestIntent.request_reference_number ?? details.requestReferenceNumber,
    discount_type: latestIntent.discount_type ?? null,
    discount_value: Number(latestIntent.discount_value ?? 0),
    discount_reason: String(latestIntent.discount_reason ?? ""),
    discount_amount: Number(latestIntent.discount_amount ?? 0),
    created_at: now,
    paid_at: now,
  });

  await db.collection("payment_intents").updateOne(
    { _id: latestIntent._id },
    {
      $set: {
        payment_record_id: created.insertedId,
        updated_at: now,
      },
    },
  );

  try {
    await sendPaymentConfirmationEmail(created.insertedId);
  } catch (error) {
    console.error("Payment confirmation email failed:", error);
  }

  return NextResponse.json({ ok: true, status: normalizedStatus, paymentId: created.insertedId.toHexString() });
}
