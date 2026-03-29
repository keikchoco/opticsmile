import { NextResponse } from "next/server";
import { registerUser } from "@/lib/queries";
import type { Role } from "@/lib/types";

const allowedRoles: Role[] = ["patient", "dentist", "staff", "admin"];

async function sendRegistrationEmail(req: Request, recipientName: string, recipientEmail: string) {
  const sendUrl = new URL("/api/send", req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const subject =
    process.env.NODE_ENV === "production"
      ? "Welcome to OpticSmile"
      : `Welcome to OpticSmile [${new Date().toISOString()}]`;

  const payload = {
    from,
    to: [recipientEmail],
    subject,
    content: {
      title: "Successfully Registered!",
      name: recipientName,
      content:
        "Thank you for registering with OpticSmile! We're excited to have you on board. Your account has been successfully created, and you can now log in to access our services.",
    },
  };

  const response = await fetch(sendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null) as
      | { error?: { message?: string } }
      | null;

    const errorMessage =
      errorBody?.error?.message || `Email request failed with status ${response.status}`;

    throw new Error(`Failed to send registration email: ${errorMessage}`);
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const password = String(body?.password ?? "").trim();
  const phone = String(body?.phone ?? "").trim();
  const role = String(body?.role ?? "patient") as Role;
  const branchId = body?.branchId ? String(body.branchId).trim() : null;

  if (!name || !email || !password) {
    return NextResponse.json({ error: "Name, email and password are required." }, { status: 400 });
  }

  if (!allowedRoles.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  try {
    await registerUser({ name, email, password, phone, role, branchId });

    let emailSent = true;
    try {
      await sendRegistrationEmail(req, name, email);
    } catch (emailError) {
      emailSent = false;
      console.error("Registration email failed:", emailError);
    }

    return NextResponse.json({ ok: true, emailSent });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to register user.";

    if (message === "A user with this email already exists.") {
      return NextResponse.json({ error: message }, { status: 409 });
    }

    return NextResponse.json({ error: "Unable to register user." }, { status: 500 });
  }
}
