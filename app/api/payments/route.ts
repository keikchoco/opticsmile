import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createMayaCheckout, splitFullName } from "@/lib/maya";
import { calculateRequiredDownpayment, normalizeDownpaymentConfig } from "@/lib/downpayment";
import { forfeitExpiredUnpaidAppointmentHolds, patientBalance, paymentsForPatient } from "@/lib/queries";

function resolveDiscountedServicePrice(input: {
  servicePrice: number;
  discountType?: unknown;
  discountValue?: unknown;
  discountAmount?: unknown;
}) {
  const servicePrice = Math.max(0, Number(input.servicePrice ?? 0));
  const discountType = input.discountType === "percent" || input.discountType === "flat"
    ? input.discountType
    : null;
  const discountValue = Number(input.discountValue ?? 0);
  const storedDiscountAmount = Number(input.discountAmount ?? 0);

  let discountAmount = 0;
  if (storedDiscountAmount > 0) {
    discountAmount = Math.min(servicePrice, storedDiscountAmount);
  } else if (discountType === "percent" && discountValue > 0) {
    discountAmount = servicePrice * (Math.min(100, discountValue) / 100);
  } else if (discountType === "flat" && discountValue > 0) {
    discountAmount = Math.min(servicePrice, discountValue);
  }

  return Number(Math.max(0, servicePrice - discountAmount).toFixed(2));
}

function resolveActiveDiscountFromPaymentRows(
  rows: Array<{
    provider?: unknown;
    discount_type?: unknown;
    discount_value?: unknown;
    discount_amount?: unknown;
    discount_reason?: unknown;
    created_at?: unknown;
    updated_at?: unknown;
  }>,
) {
  const candidates = rows
    .map((row, index) => {
      const type = row.discount_type === "percent" || row.discount_type === "flat" ? row.discount_type : null;
      const discountValue = Number(row.discount_value ?? 0);
      const discountAmount = Number(row.discount_amount ?? 0);
      if (!type || (discountValue <= 0 && discountAmount <= 0)) {
        return null;
      }

      const updatedAt = String(row.updated_at ?? "").trim();
      const createdAt = String(row.created_at ?? "").trim();
      const score = Date.parse(updatedAt || createdAt);

      return {
        type,
        value: Number.isFinite(discountValue) ? discountValue : 0,
        amount: Number.isFinite(discountAmount) ? discountAmount : 0,
        reason: String(row.discount_reason ?? "").trim(),
        score: Number.isNaN(score) ? index : score,
      };
    })
    .filter((entry): entry is { type: "percent" | "flat"; value: number; amount: number; reason: string; score: number } => Boolean(entry));

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "patient") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [payments, balance] = await Promise.all([
    paymentsForPatient(session.id),
    patientBalance(session.id),
  ]);

  return NextResponse.json({ payments, balance });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "patient") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!ObjectId.isValid(session.id)) {
    return NextResponse.json({ error: "Invalid patient account." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const appointmentIdRaw = String(body?.appointmentId ?? "").trim();

  if (!ObjectId.isValid(appointmentIdRaw)) {
    return NextResponse.json({ error: "Valid appointmentId is required." }, { status: 400 });
  }

  const appointmentId = new ObjectId(appointmentIdRaw);
  const patientId = new ObjectId(session.id);
  const db = await getDb();

  await forfeitExpiredUnpaidAppointmentHolds({ patientId: session.id });

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId, patient_id: patientId },
    { projection: { _id: 1, service_id: 1, status: 1, forfeited_reason: 1 } },
  );

  if (!appointment || !(appointment.service_id instanceof ObjectId)) {
    return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  }

  if (String(appointment.status ?? "").toLowerCase() === "cancelled") {
    if (String(appointment.forfeited_reason ?? "") === "downpayment_timeout") {
      return NextResponse.json(
        { error: "This booking slot was forfeited because the 15-minute downpayment window expired." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Cancelled appointments cannot be paid." }, { status: 409 });
  }

  const [service, paidRows] = await Promise.all([
    db.collection("services").findOne(
      { _id: appointment.service_id },
      { projection: { name: 1, price: 1, downpayment_type: 1, downpayment_value: 1, downpayment_percentage: 1 } },
    ),
    db.collection("payments").find(
      { appointment_id: appointmentId },
      {
        projection: {
          amount: 1,
          status: 1,
          provider: 1,
          discount_type: 1,
          discount_value: 1,
          discount_reason: 1,
          discount_amount: 1,
          created_at: 1,
          updated_at: 1,
        },
      },
    ).toArray(),
  ]);

  const activeDiscount = resolveActiveDiscountFromPaymentRows(
    paidRows as Array<{
      provider?: unknown;
      discount_type?: unknown;
      discount_value?: unknown;
      discount_amount?: unknown;
      discount_reason?: unknown;
      created_at?: unknown;
      updated_at?: unknown;
    }>,
  );

  const servicePrice = resolveDiscountedServicePrice({
    servicePrice: Number(service?.price ?? 0),
    discountType: activeDiscount?.type,
    discountValue: activeDiscount?.value,
    discountAmount: activeDiscount?.amount,
  });
  const downpayment = normalizeDownpaymentConfig({
    downpaymentType: service?.downpayment_type,
    downpaymentValue: service?.downpayment_value,
    downpaymentPercentage: service?.downpayment_percentage,
  });
  const requiredDownpayment = calculateRequiredDownpayment(servicePrice, downpayment);
  const paidAmount = paidRows.reduce((sum, row) => {
    const status = String(row.status ?? "").toLowerCase();
    const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
    return isPaidStatus ? sum + Number(row.amount ?? 0) : sum;
  }, 0);

  const amountStillDue = Number(Math.max(0, requiredDownpayment - paidAmount).toFixed(2));
  if (amountStillDue <= 0) {
    return NextResponse.json({ error: "The downpayment for this appointment is already fully paid." }, { status: 409 });
  }

  const chargeAmount = amountStillDue;

  const { firstName, lastName } = splitFullName(session.name);
  const origin = new URL(req.url).origin;
  const requestReferenceNumber = `OS-${appointmentIdRaw.slice(-8)}-${Date.now()}`;
  const serviceName = String(service?.name ?? "Dental Service");

  try {
    const checkout = await createMayaCheckout({
      amount: chargeAmount,
      requestReferenceNumber,
      description: `${serviceName} payment`,
      buyer: {
        firstName,
        lastName,
        email: session.email,
      },
      redirectUrls: {
        success: `${origin}/dashboard/patient/billing?payment=success&rrn=${encodeURIComponent(requestReferenceNumber)}`,
        failure: `${origin}/dashboard/patient/billing?payment=failure&rrn=${encodeURIComponent(requestReferenceNumber)}`,
        cancel: `${origin}/dashboard/patient/billing?payment=cancelled&rrn=${encodeURIComponent(requestReferenceNumber)}`,
      },
      metadata: {
        appointmentId: appointmentIdRaw,
        patientId: session.id,
      },
    });

    const now = new Date().toISOString();
    await db.collection("payment_intents").insertOne({
      provider: "maya",
      checkout_id: checkout.checkoutId,
      request_reference_number: requestReferenceNumber,
      patient_id: patientId,
      appointment_id: appointmentId,
      amount: chargeAmount,
      currency: "PHP",
      status: "pending",
      discount_type: activeDiscount?.type ?? null,
      discount_value: activeDiscount ? Number(activeDiscount.value.toFixed(2)) : 0,
      discount_reason: activeDiscount?.reason ?? "",
      discount_amount: activeDiscount ? Number(activeDiscount.amount.toFixed(2)) : 0,
      created_at: now,
      updated_at: now,
      checkout_payload: checkout.raw,
    });

    return NextResponse.json({
      ok: true,
      checkoutId: checkout.checkoutId,
      redirectUrl: checkout.redirectUrl,
      requestReferenceNumber,
      amount: chargeAmount,
      requiredDownpayment,
      amountStillDue,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to initialize Maya checkout.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
