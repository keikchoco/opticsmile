import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createEmailVerificationToken, sendEmailVerificationEmail } from "@/lib/email-verification";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim();

  if (!email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  const db = await getDb();
  const user = await db.collection("users").findOne(
    {
      email: { $regex: `^${escapeRegExp(email)}$`, $options: "i" },
      deleted_at: { $exists: false },
    },
    { projection: { _id: 1, name: 1, email: 1, email_verified: 1 } },
  );

  if (!user) {
    return NextResponse.json({ ok: true });
  }

  if (user.email_verified === true) {
    return NextResponse.json({ ok: true, alreadyVerified: true });
  }

  try {
    const verificationId = await createEmailVerificationToken(user._id.toHexString());
    await sendEmailVerificationEmail({
      req,
      recipientName: String(user.name ?? "User"),
      recipientEmail: String(user.email ?? email),
      verificationId,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to resend confirmation email.";
    const status = message.includes("Please wait at least 1 minute") ? 429 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
