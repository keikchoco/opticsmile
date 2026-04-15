import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { updateDentistAvailability } from "@/lib/queries";

function asObjectId(value: string | null | undefined) {
  if (!value || !ObjectId.isValid(value)) {
    return null;
  }
  return new ObjectId(value);
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const dentistId = String(id).trim();
  const dentistObjectId = asObjectId(dentistId);
  if (!dentistObjectId) {
    return NextResponse.json({ error: "Invalid dentist ID." }, { status: 400 });
  }

  const db = await getDb();
  const target = await db.collection("users").findOne(
    { _id: dentistObjectId, role: "dentist", deleted_at: { $exists: false } },
    { projection: { _id: 1, branch_id: 1 } },
  );

  if (!target) {
    return NextResponse.json({ error: "Dentist not found." }, { status: 404 });
  }

  if (session.role === "dentist" && session.id !== dentistId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.role === "staff") {
    const sessionBranchId = String(session.branchId ?? "").trim();
    const targetBranchId =
      target.branch_id instanceof ObjectId
        ? target.branch_id.toHexString()
        : String(target.branch_id ?? "").trim();
    if (!sessionBranchId || sessionBranchId !== targetBranchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const body = await req.json().catch(() => null);
  const closedWeekdays = Array.isArray(body?.closedWeekdays)
    ? body.closedWeekdays.map((value: unknown) => Number(value))
    : [];
  const closedDates = Array.isArray(body?.closedDates)
    ? body.closedDates.map((value: unknown) => String(value ?? "").trim()).filter((value: string) => Boolean(value))
    : [];
  const openDates = Array.isArray(body?.openDates)
    ? body.openDates.map((value: unknown) => String(value ?? "").trim()).filter((value: string) => Boolean(value))
    : [];
  const specificOverrides = Array.isArray(body?.specificOverrides)
    ? body.specificOverrides
        .map((value: unknown) => {
          const row = value as {
            date?: unknown;
            status?: unknown;
            openingTime?: unknown;
            closingTime?: unknown;
          };
          return {
            date: String(row?.date ?? "").trim(),
            status: String(row?.status ?? "").trim().toLowerCase(),
            openingTime:
              row?.openingTime === null || row?.openingTime === undefined
                ? null
                : String(row.openingTime).trim(),
            closingTime:
              row?.closingTime === null || row?.closingTime === undefined
                ? null
                : String(row.closingTime).trim(),
          };
        })
        .filter((row: { date: string; status: string }) => Boolean(row.date) && Boolean(row.status))
    : [];
  const openingTime = String(body?.openingTime ?? "").trim();
  const closingTime = String(body?.closingTime ?? "").trim();

  try {
    const updated = await updateDentistAvailability(dentistId, {
      closedWeekdays,
      closedDates,
      openDates,
      specificOverrides: specificOverrides.map((row: { date: string; status: string; openingTime: string | null; closingTime: string | null }) => ({
        date: row.date,
        status: row.status === "closed" ? "closed" : "open",
        openingTime: row.openingTime,
        closingTime: row.closingTime,
      })),
      openingTime,
      closingTime,
    });

    if (!updated) {
      return NextResponse.json({ error: "Dentist not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update dentist availability.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
