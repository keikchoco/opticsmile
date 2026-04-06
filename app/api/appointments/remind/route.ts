import { NextResponse } from "next/server";
import { sendAppointmentReminderEmail, getAppointmentsForTomorrowReminder } from "@/lib/appointment-reminder";

export async function POST(req: Request) {
  try {
    // Verify the request is from Vercel Cron, localhost, or has valid auth token
    const vercelCronHeader = req.headers.get("x-vercel-cron");
    const authHeader = req.headers.get("authorization");
    const expectedToken = process.env.CRON_SECRET;
    const userAgent = req.headers.get("user-agent")?.toLowerCase() ?? "";

    const parsedBearerToken = authHeader?.replace(/^Bearer\s+/i, "").trim();
    const normalizedExpectedToken = expectedToken?.trim();

    // Vercel may set x-vercel-cron with non-"true" values; presence is sufficient.
    const isVercelCron = vercelCronHeader !== null || userAgent.includes("vercel-cron");
    const hasValidAuth = Boolean(normalizedExpectedToken) && parsedBearerToken === normalizedExpectedToken;
    const isLocal = req.headers.get("host")?.includes("localhost");

    if (!isVercelCron && !hasValidAuth && !isLocal) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    console.log("Starting appointment reminder job...");

    // Get all appointments scheduled for tomorrow
    const appointmentIds = await getAppointmentsForTomorrowReminder();

    if (appointmentIds.length === 0) {
      return NextResponse.json({
        message: "No appointments scheduled for tomorrow",
        sent: 0,
        failed: 0,
      });
    }

    console.log(`Found ${appointmentIds.length} appointments for tomorrow reminders`);

    let sent = 0;
    let failed = 0;

    // Send reminders for each appointment
    for (const appointmentId of appointmentIds) {
      try {
        const result = await sendAppointmentReminderEmail(appointmentId);
        if (result.ok && result.sent) {
          sent++;
        } else {
          failed++;
        }
      } catch (err) {
        console.error(`Failed to send reminder for appointment ${appointmentId}:`, err);
        failed++;
      }
    }

    console.log(`Appointment reminder job completed. Sent: ${sent}, Failed: ${failed}`);

    return NextResponse.json({
      message: "Appointment reminder job completed",
      total: appointmentIds.length,
      sent,
      failed,
    });
  } catch (err) {
    console.error("Error in appointment reminder job:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Job failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  // Allow GET for cron service compatibility
  return POST(req);
}
