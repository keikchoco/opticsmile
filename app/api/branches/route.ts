import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { branchesAll, createBranch } from "@/lib/queries";

export async function GET() {
  const branches = await branchesAll();
  return NextResponse.json(branches);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "");
  const address = String(body?.address ?? "");
  const phone = String(body?.phone ?? "");

  if (!name.trim()) {
    return NextResponse.json({ error: "Branch name is required." }, { status: 400 });
  }

  if (!address.trim()) {
    return NextResponse.json({ error: "Branch address is required." }, { status: 400 });
  }

  if (!phone.trim()) {
    return NextResponse.json({ error: "Branch phone is required." }, { status: 400 });
  }

  try {
    const id = await createBranch({ name, address, phone });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create branch.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
