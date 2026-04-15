import { NextResponse } from "next/server";
import { registerUser } from "@/lib/queries";
import { createEmailVerificationToken, sendEmailVerificationEmail } from "@/lib/email-verification";
import type { Role } from "@/lib/types";

const allowedRoles: Role[] = ["patient", "dentist", "staff", "admin"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const password = String(body?.password ?? "").trim();
  const phone = String(body?.phone ?? "").trim();
  const role = String(body?.role ?? "patient") as Role;
  const branchId = body?.branchId ? String(body.branchId).trim() : null;
  const agreeTerms = body?.agreeTerms === true;

  if (!name || !email || !password) {
    return NextResponse.json({ error: "Name, email and password are required." }, { status: 400 });
  }

  if (!allowedRoles.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  if (!agreeTerms) {
    return NextResponse.json(
      { error: "You must agree to the Terms and Conditions." },
      { status: 400 },
    );
  }

  try {
    const userId = await registerUser({ name, email, password, phone, role, branchId });

    let emailSent = true;
    try {
      const verificationId = await createEmailVerificationToken(userId);
      await sendEmailVerificationEmail({
        req,
        recipientName: name,
        recipientEmail: email,
        verificationId,
      });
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
