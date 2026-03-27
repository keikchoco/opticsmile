import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createMayaCheckout, splitFullName } from "@/lib/maya";
import { patientBalance, paymentsForPatient } from "@/lib/queries";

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
  const paymentOption = String(body?.paymentOption ?? "downpayment").toLowerCase();

  if (!["downpayment", "full"].includes(paymentOption)) {
    return NextResponse.json({ error: "Payment option must be 'downpayment' or 'full'." }, { status: 400 });
  }

  if (!ObjectId.isValid(appointmentIdRaw)) {
    return NextResponse.json({ error: "Valid appointmentId is required." }, { status: 400 });
  }

  const appointmentId = new ObjectId(appointmentIdRaw);
  const patientId = new ObjectId(session.id);
  const db = await getDb();

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId, patient_id: patientId },
    { projection: { _id: 1, service_id: 1 } },
  );

  if (!appointment || !(appointment.service_id instanceof ObjectId)) {
    return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  }

  const [service, paidRows] = await Promise.all([
    db.collection("services").findOne(
      { _id: appointment.service_id },
      { projection: { name: 1, price: 1, downpayment_percentage: 1 } },
    ),
    db.collection("payments").find(
      { appointment_id: appointmentId },
      { projection: { amount: 1, status: 1 } },
    ).toArray(),
  ]);

  const servicePrice = Number(service?.price ?? 0);
  const downpaymentPercentage = Number(service?.downpayment_percentage ?? 50);
  const requiredDownpayment = Number((servicePrice * downpaymentPercentage / 100).toFixed(2));
  const paidAmount = paidRows.reduce((sum, row) => {
    const status = String(row.status ?? "").toLowerCase();
    const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
    return isPaidStatus ? sum + Number(row.amount ?? 0) : sum;
  }, 0);

  const amountStillDue = Number(Math.max(0, requiredDownpayment - paidAmount).toFixed(2));
  if (amountStillDue <= 0) {
    return NextResponse.json({ error: "The downpayment for this appointment is already fully paid." }, { status: 409 });
  }

  const fullAmountStillDue = Number(Math.max(0, servicePrice - paidAmount).toFixed(2));
  if (paymentOption === "full" && fullAmountStillDue <= 0) {
    return NextResponse.json({ error: "This appointment is already fully paid." }, { status: 409 });
  }

  const chargeAmount = paymentOption === "downpayment" ? amountStillDue : fullAmountStillDue;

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
