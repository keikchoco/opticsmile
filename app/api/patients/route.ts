import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { allPatients } from "@/lib/queries";

export async function GET() {
  const session = await getSession();
  if (!session || (session.role !== "staff" && session.role !== "admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const patients = await allPatients();
  return NextResponse.json(patients);
}
