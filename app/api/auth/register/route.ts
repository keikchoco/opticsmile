import { NextResponse } from "next/server";
import { registerUser } from "@/lib/queries";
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

  if (!name || !email || !password) {
    return NextResponse.json({ error: "Name, email and password are required." }, { status: 400 });
  }

  if (!allowedRoles.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  try {
    await registerUser({ name, email, password, phone, role, branchId });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to register user." }, { status: 500 });
  }
}
