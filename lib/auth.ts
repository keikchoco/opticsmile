import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { UserSession } from "./types";

const AUTH_COOKIE = "opticsmile_auth";
const DEFAULT_SECRET = "dev-change-me";

function getSecret() {
  return process.env.AUTH_SECRET ?? DEFAULT_SECRET;
}

export function signSessionToken(user: UserSession) {
  return jwt.sign(user, getSecret(), { expiresIn: "7d" });
}

export function verifySessionToken(token: string): UserSession | null {
  try {
    const decoded = jwt.verify(token, getSecret()) as JwtPayload & UserSession;
    return {
      id: String(decoded.id),
      name: String(decoded.name),
      email: String(decoded.email),
      role: decoded.role,
      branchId: decoded.branchId === null ? null : String(decoded.branchId),
    };
  } catch {
    return null;
  }
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE)?.value;
  if (!token) {
    return null;
  }
  return verifySessionToken(token);
}

export async function getSessionOrRedirect() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export function authCookieName() {
  return AUTH_COOKIE;
}
