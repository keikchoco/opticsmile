import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { usersForBranch } from "@/lib/queries";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const branchId = String(id).trim();

  if (!branchId) {
    return NextResponse.json({ error: "Invalid branch ID" }, { status: 400 });
  }

  if (session.role === "staff" && session.branchId !== branchId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const users = await usersForBranch(branchId);
    const patients = users
      .filter((user) => user.role === "patient")
      .map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
      }));

    return NextResponse.json(patients);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch patients";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
