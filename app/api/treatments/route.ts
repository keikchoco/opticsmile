import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { treatmentsForDentist, treatmentsForPatient } from "@/lib/queries";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.role === "patient") {
    return NextResponse.json(await treatmentsForPatient(session.id));
  }

  if (session.role === "dentist") {
    return NextResponse.json(await treatmentsForDentist(session.id));
  }

  return NextResponse.json([]);
}
