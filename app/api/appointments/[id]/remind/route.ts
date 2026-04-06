import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sendAppointmentReminderEmail } from "@/lib/appointment-reminder";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only allow staff/admins to send reminders
    const userRole = String(session.role ?? "").toLowerCase();
    if (!["admin", "staff"].includes(userRole)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const appointmentId = (await params).id;
    if (!appointmentId || typeof appointmentId !== "string") {
      return NextResponse.json({ error: "Invalid appointment ID" }, { status: 400 });
    }

    const result = await sendAppointmentReminderEmail(appointmentId);

    if (!result.ok) {
      const statusCode =
        result.reason === "appointment_not_found" ? 404 :
        result.reason === "appointment_cancelled" ? 409 :
        result.reason === "missing_patient_email" ? 400 :
        500;

      return NextResponse.json(
        { error: `Failed to send reminder: ${result.reason}`, message: result.message },
        { status: statusCode }
      );
    }

    if (result.sent) {
      return NextResponse.json({ message: "Reminder email sent successfully" });
    } else {
      return NextResponse.json({ message: "Reminder already sent" }, { status: 200 });
    }
  } catch (err) {
    console.error("Error sending appointment reminder:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send reminder" },
      { status: 500 }
    );
  }
}
