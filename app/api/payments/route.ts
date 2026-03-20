import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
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
