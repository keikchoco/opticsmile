import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { allPatients, patientsForBranch } from "@/lib/queries";

export async function GET() {
  const session = await getSession();
  if (!session || (session.role !== "staff" && session.role !== "admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json([]);
    }
    const branchPatients = await patientsForBranch(session.branchId);
    return NextResponse.json(branchPatients);
  }

  const patients = await allPatients();
  return NextResponse.json(patients);
}
