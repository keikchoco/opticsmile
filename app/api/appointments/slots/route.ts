import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { availableSlotsForDentistByDate } from "@/lib/queries";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const dentistId = String(searchParams.get("dentistId") ?? "").trim();
  const branchId = String(searchParams.get("branchId") ?? "").trim();
  const serviceId = String(searchParams.get("serviceId") ?? "").trim();
  const date = String(searchParams.get("date") ?? "").trim();

  if (!dentistId || !branchId || !serviceId || !date) {
    return NextResponse.json({ error: "dentistId, branchId, serviceId, and date are required." }, { status: 400 });
  }

  const slots = await availableSlotsForDentistByDate({ dentistId, branchId, serviceId, date });
  return NextResponse.json(slots);
}
