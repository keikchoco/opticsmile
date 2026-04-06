import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sendAppointmentReminderEmail, getAppointmentsForBatchReminder } from "@/lib/appointment-reminder";

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only allow staff/admins to send batch reminders
    const userRole = String(session.role ?? "").toLowerCase();
    if (!["admin", "staff"].includes(userRole)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({})) as { scope?: string };
    const scope = body.scope as "today" | "tomorrow" | "both" | undefined;

    if (!scope || !["today", "tomorrow", "both"].includes(scope)) {
      return NextResponse.json(
        { error: "Invalid scope. Must be 'today', 'tomorrow', or 'both'" },
        { status: 400 }
      );
    }

    const appointmentIds = await getAppointmentsForBatchReminder(scope);

    if (appointmentIds.length === 0) {
      return NextResponse.json({
        message: `No pending reminders to send for ${scope}`,
        sent: 0,
        total: 0,
      });
    }

    let sent = 0;
    let failed = 0;
    const failedIds: string[] = [];

    // Send reminders for each appointment
    for (const appointmentId of appointmentIds) {
      try {
        const result = await sendAppointmentReminderEmail(appointmentId);
        if (result.ok && result.sent) {
          sent++;
        } else {
          failed++;
          failedIds.push(appointmentId.toString());
        }
      } catch (err) {
        console.error(`Failed to send reminder for appointment ${appointmentId}:`, err);
        failed++;
        failedIds.push(appointmentId.toString());
      }
    }

    return NextResponse.json({
      message: `Batch reminder job completed for ${scope}`,
      total: appointmentIds.length,
      sent,
      failed,
      failedIds: failed > 0 ? failedIds : undefined,
    });
  } catch (err) {
    console.error("Error in batch reminder job:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Job failed" },
      { status: 500 }
    );
  }
}
