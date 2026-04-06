import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

function asObjectId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function isStrongPassword(password: string) {
  return (
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[@$!%*?&]/.test(password)
  );
}

async function getValidInitiation(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) {
    return null;
  }

  const db = await getDb();
  const initiation = await db.collection("forgot_password_initiations").findOne(
    { _id: objectId },
    { projection: { _id: 1, user_id: 1, email: 1, expires_at: 1, otp_hash: 1, otp_expires_at: 1, used_at: 1 } },
  );

  if (!initiation) {
    return null;
  }

  if (initiation.used_at) {
    return null;
  }

  const expiresAt = new Date(String(initiation.expires_at ?? ""));
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
    return null;
  }

  const otpExpiresAt = new Date(String(initiation.otp_expires_at ?? ""));
  if (Number.isNaN(otpExpiresAt.getTime()) || otpExpiresAt.getTime() < Date.now()) {
    return null;
  }

  return initiation;
}

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const initiation = await getValidInitiation(String(id).trim());

  if (!initiation) {
    return NextResponse.json({ valid: false, error: "Reset link is invalid or expired." }, { status: 400 });
  }

  return NextResponse.json({ valid: true });
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const trimmedId = String(id).trim();
  const initiation = await getValidInitiation(trimmedId);

  if (!initiation) {
    return NextResponse.json({ error: "Reset link is invalid or expired." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const password = String(body?.password ?? "").trim();
  const otp = String(body?.otp ?? "").trim();

  if (!/^\d{6}$/.test(otp)) {
    return NextResponse.json({ error: "A valid 6-digit OTP is required." }, { status: 400 });
  }

  if (!isStrongPassword(password)) {
    return NextResponse.json(
      {
        error:
          "Password must be at least 8 characters and include uppercase, lowercase, and special character.",
      },
      { status: 400 },
    );
  }

  const db = await getDb();
  const otpHash = String((initiation as { otp_hash?: string }).otp_hash ?? "");
  const otpOk = otpHash ? await bcrypt.compare(otp, otpHash) : false;
  if (!otpOk) {
    return NextResponse.json({ error: "Invalid OTP." }, { status: 400 });
  }

  const userId = initiation.user_id instanceof ObjectId ? initiation.user_id : null;
  const normalizedEmail = String(initiation.email ?? "").trim();

  const passwordHash = await bcrypt.hash(password, 10);

  const userFilter = userId
    ? { _id: userId, deleted_at: { $exists: false } }
    : {
        deleted_at: { $exists: false },
        email: { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      };

  const updateUserResult = await db.collection("users").updateOne(userFilter, {
    $set: {
      password: passwordHash,
    },
  });

  if (updateUserResult.matchedCount === 0) {
    return NextResponse.json({ error: "User account not found." }, { status: 404 });
  }

  const now = new Date().toISOString();
  await db.collection("forgot_password_initiations").updateOne(
    { _id: initiation._id },
    {
      $set: {
        used_at: now,
        reset_at: now,
        expires_at: now,
        otp_expires_at: now,
        otp_verified_at: now,
      },
      $unset: {
        otp_hash: "",
      },
    },
  );

  return NextResponse.json({ ok: true });
}
