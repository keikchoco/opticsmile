import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

type EmailVerificationTokenDoc = {
  _id: string;
  user_id: ObjectId;
  expires_at: Date | string;
  used_at: Date | string | null;
};

async function sendWelcomeEmail(req: Request, input: { recipientName: string; recipientEmail: string }) {
  const sendUrl = new URL("/api/send", req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const subject =
    process.env.NODE_ENV === "production"
      ? "Welcome to OpticSmile"
      : `Welcome to OpticSmile [${new Date().toISOString()}]`;

  const payload = {
    from,
    to: [input.recipientEmail],
    subject,
    content: {
      title: "Successfully Registered!",
      name: input.recipientName,
      content:
        "Thank you for confirming your email. Welcome to OpticSmile! " +
        "Your account is now fully active and ready to use.",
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
    throw new Error(errorMessage);
  }
}

export async function GET(req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const verificationToken = String(token ?? "").trim();

  if (!TOKEN_PATTERN.test(verificationToken)) {
    return NextResponse.json({ error: "Invalid confirmation link." }, { status: 400 });
  }

  const db = await getDb();
  const verificationTokens = db.collection<EmailVerificationTokenDoc>("email_verification_tokens");

  const tokenDoc = await verificationTokens.findOne(
    { _id: verificationToken },
    { projection: { user_id: 1, expires_at: 1, used_at: 1 } },
  );

  if (!tokenDoc) {
    return NextResponse.json({ error: "Confirmation link is invalid." }, { status: 404 });
  }

  if (tokenDoc.used_at) {
    return NextResponse.json({ ok: true, alreadyVerified: true });
  }

  const expiresAt = tokenDoc.expires_at instanceof Date
    ? tokenDoc.expires_at
    : new Date(String(tokenDoc.expires_at ?? ""));

  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "Confirmation link has expired." }, { status: 400 });
  }

  const userId = tokenDoc.user_id instanceof ObjectId ? tokenDoc.user_id : null;
  if (!userId) {
    return NextResponse.json({ error: "Verification token is malformed." }, { status: 400 });
  }

  const user = await db.collection("users").findOne(
    { _id: userId, deleted_at: { $exists: false } },
    { projection: { _id: 1, name: 1, email: 1, email_verified: 1 } },
  );

  if (!user) {
    return NextResponse.json({ error: "User account not found." }, { status: 404 });
  }

  const now = new Date();
  await verificationTokens.updateOne(
    { _id: verificationToken, used_at: null },
    { $set: { used_at: now } },
  );

  if (user.email_verified !== true) {
    await db.collection("users").updateOne(
      { _id: userId, deleted_at: { $exists: false } },
      { $set: { email_verified: true, email_verified_at: now } },
    );

    try {
      await sendWelcomeEmail(req, {
        recipientName: String(user.name ?? "User"),
        recipientEmail: String(user.email ?? "").trim(),
      });
    } catch (error) {
      console.error("Welcome email after verification failed:", error);
    }
  }

  return NextResponse.json({ ok: true, alreadyVerified: user.email_verified === true });
}
