import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

type EmailVerificationTokenDoc = {
  _id: string;
  user_id: ObjectId;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
};

export async function createEmailVerificationToken(userId: string) {
  const userObjectId = ObjectId.isValid(userId) ? new ObjectId(userId) : null;
  if (!userObjectId) {
    throw new Error("Failed to prepare email verification.");
  }

  const db = await getDb();
  const verificationTokens = db.collection<EmailVerificationTokenDoc>("email_verification_tokens");

  const activeToken = await verificationTokens.findOne(
    {
      user_id: userObjectId,
      used_at: null,
      expires_at: { $gt: new Date() },
    },
    { projection: { created_at: 1 }, sort: { created_at: -1 } },
  );

  if (activeToken?.created_at instanceof Date) {
    const retryAfterMs = activeToken.created_at.getTime() + 60_000 - Date.now();
    if (retryAfterMs > 0) {
      throw new Error("Please wait at least 1 minute before requesting another confirmation email.");
    }
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const secret = process.env.AUTH_SECRET ?? "dev-change-me";
  const verificationId = crypto
    .createHash("sha256")
    .update(`${userObjectId.toHexString()}:${nonce}:${secret}:${Date.now().toString()}`)
    .digest("hex");

  await verificationTokens.insertOne({
    _id: verificationId,
    user_id: userObjectId,
    created_at: new Date(),
    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24),
    used_at: null,
  });

  return verificationId;
}

export async function sendEmailVerificationEmail(input: {
  req: Request;
  recipientName: string;
  recipientEmail: string;
  verificationId: string;
}) {
  const sendUrl = new URL("/api/send", input.req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const subject =
    process.env.NODE_ENV === "production"
      ? "Confirm your OpticSmile email"
      : `Confirm your OpticSmile email [${new Date().toISOString()}]`;
  const confirmUrl = new URL(`/auth/confirm/${input.verificationId}`, input.req.url).toString();

  const payload = {
    from,
    to: [input.recipientEmail],
    subject,
    content: {
      title: "Confirm Your Email Address",
      name: input.recipientName,
      content:
        `Please confirm your email by opening this link: ${confirmUrl}. ` +
        "This confirmation link expires in 24 hours.",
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

    throw new Error(`Failed to send verification email: ${errorMessage}`);
  }
}
