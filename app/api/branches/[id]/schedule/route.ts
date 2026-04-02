import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { updateBranchSchedule } from "@/lib/queries";

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const branchId = String(id).trim();
  if (!branchId) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId || session.branchId !== branchId) {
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
    const updated = await updateBranchSchedule(branchId, {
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
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update branch schedule.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
