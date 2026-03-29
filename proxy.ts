import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/auth";

export function proxy(req: NextRequest) {
  const token = req.cookies.get("opticsmile_auth")?.value;
  const developmentEnv = process.env.DEVELOPMENT?.trim().toLowerCase();
  const isDevelopment =
    developmentEnv !== undefined
      ? developmentEnv === "true"
      : process.env.NODE_ENV === "development";

  if (req.nextUrl.pathname.startsWith("/testing")) {
    if (!isDevelopment) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  if (req.nextUrl.pathname.startsWith("/dashboard")) {
    if (!token || !verifySessionToken(token)) {
      const loginUrl = new URL("/login", req.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/testing", "/testing/:path*"],
};