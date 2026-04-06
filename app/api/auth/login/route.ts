import { NextResponse } from "next/server";
import { authCookieName, signSessionToken } from "@/lib/auth";
import { loginUser } from "@/lib/queries";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const email = String(body?.email ?? "").trim();
    const password = String(body?.password ?? "").trim();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const user = await loginUser(email, password);
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if ("disabled" in user) {
      return NextResponse.json(
        { error: "Your account is disabled. Please contact the clinic.", code: "ACCOUNT_DISABLED" },
        { status: 403 },
      );
    }

    if ("unverified" in user) {
      return NextResponse.json(
        {
          error: "Please verify your email before signing in. Check your inbox for the confirmation link.",
          code: "EMAIL_NOT_VERIFIED",
        },
        { status: 403 },
      );
    }

    const token = signSessionToken(user);
    const res = NextResponse.json({ ok: true, role: user.role });
    res.cookies.set(authCookieName(), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (error) {
    console.error("Login API error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again in a moment." },
      { status: 500 },
    );
  }
}
