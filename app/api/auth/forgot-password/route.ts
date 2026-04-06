import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

const RESET_LINK_TTL_MINUTES = Math.max(
  1,
  Number.parseInt(process.env.FORGOT_PASSWORD_TTL_MINUTES ?? "5", 10) || 5,
);

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function sendForgotPasswordEmail(req: Request, input: {
  recipientName: string;
  recipientEmail: string;
  forgotId: string;
  otpCode: string;
  expiresInMinutes: number;
}) {
  const sendUrl = new URL("/api/send", req.url);
  const from = process.env.RESEND_FROM?.trim() || `no-reply@${process.env.EMAIL_DOMAIN}`;
  const resetUrl = new URL(`/forgot-password/${input.forgotId}`, req.url).toString();

  const payload = {
    from,
    to: [input.recipientEmail],
    subject: "Reset Your OpticSmile Password",
    content: {
      title: "Password Reset Request",
      name: input.recipientName,
      content:
        `We received a request to reset your password. ` +
        `Open this link to continue: ${resetUrl}. ` +
        `Your OTP code is: ${input.otpCode}. ` +
        `This link and OTP will expire in ${input.expiresInMinutes} minute${input.expiresInMinutes === 1 ? "" : "s"}. ` +
        "If you did not request this, you can ignore this email.",
    },
  };

  const response = await fetch(sendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    const message = errorBody?.error?.message || `Email request failed with status ${response.status}`;
    throw new Error(message);
  }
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
      deleted_at: { $exists: false },
      email: { $regex: `^${escapeRegExp(email)}$`, $options: "i" },
    },
    {
      projection: { _id: 1, email: 1, name: 1 },
    },
  );

  if (!user) {
    return NextResponse.json({ error: "Email does not exist." }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  const normalizedEmail = String(user.email ?? email).trim();
  const activeInitiation = await db.collection("forgot_password_initiations").findOne(
    {
      used_at: null,
      expires_at: { $gt: nowIso },
      $or: [
        { user_id: user._id instanceof ObjectId ? user._id : null },
        { email: { $regex: `^${escapeRegExp(normalizedEmail)}$`, $options: "i" } },
      ],
    },
    {
      projection: { expires_at: 1 },
      sort: { date_initiated: -1 },
    },
  );

  if (activeInitiation) {
    const expiryValue = String((activeInitiation as { expires_at?: string }).expires_at ?? "");
    const expiryDate = new Date(expiryValue);
    const minutesLeft = Number.isNaN(expiryDate.getTime())
      ? null
      : Math.max(1, Math.ceil((expiryDate.getTime() - Date.now()) / 60000));

    return NextResponse.json(
      {
        error: minutesLeft
          ? `A reset link is already active. Please wait ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"} before requesting another one.`
          : "A reset link is already active. Please wait before requesting another one.",
      },
      { status: 409 },
    );
  }

  const initiatedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * RESET_LINK_TTL_MINUTES).toISOString();
  const otpCode = generateOtpCode();
  const otpHash = await bcrypt.hash(otpCode, 10);

  const createResult = await db.collection("forgot_password_initiations").insertOne({
    user_id: user._id instanceof ObjectId ? user._id : null,
    email: String(user.email ?? email),
    name: String(user.name ?? "User"),
    date_initiated: initiatedAt,
    expires_at: expiresAt,
    otp_hash: otpHash,
    otp_expires_at: expiresAt,
    used_at: null,
  });

  try {
    await sendForgotPasswordEmail(req, {
      recipientName: String(user.name ?? "User"),
      recipientEmail: String(user.email ?? email),
      forgotId: createResult.insertedId.toHexString(),
      otpCode,
      expiresInMinutes: RESET_LINK_TTL_MINUTES,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Forgot password email failed:", error);
    return NextResponse.json({ error: "Reset link could not be sent. Please try again." }, { status: 502 });
  }
}
