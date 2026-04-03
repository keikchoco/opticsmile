import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createServiceForBranch, servicesForBranch } from "@/lib/queries";
import { normalizeDownpaymentConfig } from "@/lib/downpayment";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff" && session.role !== "patient" && session.role !== "dentist")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const requestedBranchId = String(searchParams.get("branchId") ?? "").trim();
  const includeDisabled = searchParams.get("includeDisabled") === "true" && (session.role === "admin" || session.role === "staff");

  const branchId = (() => {
    if (session.role === "staff" || session.role === "dentist") {
      return requestedBranchId || session.branchId || "";
    }
    return requestedBranchId;
  })();

  if (!branchId) {
    return NextResponse.json({ error: "branchId is required." }, { status: 400 });
  }

  if (session.role === "staff" || session.role === "dentist") {
    if (!session.branchId) {
      return NextResponse.json({ error: "Account has no assigned branch." }, { status: 403 });
    }
    if (branchId !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const services = await servicesForBranch(branchId, { includeDisabled });
  return NextResponse.json(services);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const branchId = String(body?.branchId ?? "").trim();
  const name = String(body?.name ?? "");
  const price = Number(body?.price ?? 0);
  const durationMinutes = Number(body?.durationMinutes ?? 30);
  const downpayment = normalizeDownpaymentConfig({
    downpaymentType: body?.downpaymentType,
    downpaymentValue: body?.downpaymentValue,
    downpaymentPercentage: body?.downpaymentPercentage,
  });
  const isPackage = body?.isPackage === true;
  const packageItems = Array.isArray(body?.packageItems)
    ? body.packageItems
        .map((item: unknown) => {
          const value = item as { serviceId?: unknown; intervalDays?: unknown };
          return {
            serviceId: String(value?.serviceId ?? "").trim(),
            intervalDays: Number(value?.intervalDays ?? 0),
          };
        })
        .filter((item: { serviceId: string; intervalDays: number }) => item.serviceId)
    : [];
  const packagePriceOverride =
    body?.packagePriceOverride === null || body?.packagePriceOverride === undefined || body?.packagePriceOverride === ""
      ? null
      : Number(body.packagePriceOverride);

  if (!branchId) {
    return NextResponse.json({ error: "branchId is required." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
    }
    if (branchId !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (!name.trim()) {
    return NextResponse.json({ error: "Service name is required." }, { status: 400 });
  }

  if (!Number.isFinite(price) || price <= 0) {
    return NextResponse.json({ error: "Service price must be greater than 0." }, { status: 400 });
  }

  if (!isPackage && (!Number.isInteger(durationMinutes) || durationMinutes <= 0 || durationMinutes % 30 !== 0)) {
    return NextResponse.json({ error: "Procedure length must be in 30-minute intervals." }, { status: 400 });
  }

  if (downpayment.type === "flat" && downpayment.value > price) {
    return NextResponse.json({ error: "Flat downpayment cannot exceed the service price." }, { status: 400 });
  }

  try {
    const id = await createServiceForBranch({
      branchId,
      name,
      price,
      durationMinutes: isPackage ? 30 : durationMinutes,
      downpaymentType: downpayment.type,
      downpaymentValue: downpayment.value,
      isPackage,
      packageItems,
      packagePriceOverride,
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create service.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
