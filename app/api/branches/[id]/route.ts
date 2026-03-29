import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deleteBranch, updateBranch } from "@/lib/queries";

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const branchId = String(id).trim();
  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const address = String(body?.address ?? "").trim();
  const phone = String(body?.phone ?? "").trim();

  if (!branchId) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  if (!name) {
    return NextResponse.json({ error: "Branch name is required." }, { status: 400 });
  }

  if (!address) {
    return NextResponse.json({ error: "Branch address is required." }, { status: 400 });
  }

  if (!phone) {
    return NextResponse.json({ error: "Branch phone is required." }, { status: 400 });
  }

  try {
    const updated = await updateBranch(branchId, { name, address, phone });
    if (!updated) {
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update branch.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const branchId = String(id).trim();

  if (!branchId) {
    return NextResponse.json({ error: "Invalid branch ID." }, { status: 400 });
  }

  try {
    const deleted = await deleteBranch(branchId, session.id);
    if (!deleted) {
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete branch.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
