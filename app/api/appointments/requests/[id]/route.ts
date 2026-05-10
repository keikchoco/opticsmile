import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { reviewAppointmentChangeRequest } from "@/lib/appointment-requests";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const resolved = await params;
  const requestId = String(resolved.id ?? "").trim();
  if (!requestId) return NextResponse.json({ error: "Missing request id." }, { status: 400 });

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "").trim();
  const reason = body?.reason ? String(body.reason) : null;

  if (action !== "approve" && action !== "deny") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  try {
    const result = await reviewAppointmentChangeRequest({ req, session, requestId, action: action as any, reason });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to review request.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
