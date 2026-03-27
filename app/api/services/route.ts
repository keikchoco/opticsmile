import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createServiceForBranch, servicesForBranch } from "@/lib/queries";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const branchId = String(searchParams.get("branchId") ?? "").trim();

  if (!branchId) {
    return NextResponse.json({ error: "branchId is required." }, { status: 400 });
  }

  const services = await servicesForBranch(branchId);
  return NextResponse.json(services);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const branchId = String(body?.branchId ?? "").trim();
  const name = String(body?.name ?? "");
  const price = Number(body?.price ?? 0);
  const durationMinutes = Number(body?.durationMinutes ?? 30);

  if (!branchId) {
    return NextResponse.json({ error: "branchId is required." }, { status: 400 });
  }

  if (!name.trim()) {
    return NextResponse.json({ error: "Service name is required." }, { status: 400 });
  }

  if (!Number.isFinite(price) || price <= 0) {
    return NextResponse.json({ error: "Service price must be greater than 0." }, { status: 400 });
  }

  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0 || durationMinutes % 30 !== 0) {
    return NextResponse.json({ error: "Procedure length must be in 30-minute intervals." }, { status: 400 });
  }

  try {
    const id = await createServiceForBranch({ branchId, name, price, durationMinutes });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create service.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
