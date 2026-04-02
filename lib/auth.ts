import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { getDb } from "./db";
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

export async function getSessionState(): Promise<{ session: UserSession | null; disabled: boolean }> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE)?.value;
  if (!token) {
    return { session: null, disabled: false };
  }

  const session = verifySessionToken(token);
  if (!session) {
    return { session: null, disabled: false };
  }

  const db = await getDb();
  const user = await db.collection("users").findOne(
    { _id: new ObjectId(session.id) },
    { projection: { disabled: 1 } },
  );

  if (!user || user.disabled === true) {
    return { session: null, disabled: true };
  }

  return { session, disabled: false };
}

export async function getSession() {
  const { session } = await getSessionState();
  return session;
}

export async function getSessionOrRedirect() {
  const { session, disabled } = await getSessionState();
  if (disabled) {
    redirect("/account-disabled");
  }
  if (!session) {
    redirect("/login");
  }
  return session;
}

export function authCookieName() {
  return AUTH_COOKIE;
}
