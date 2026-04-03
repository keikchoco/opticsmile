import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deleteServiceForBranch, setServiceEnabledForBranch, updateServiceForBranch } from "@/lib/queries";
import { normalizeDownpaymentConfig } from "@/lib/downpayment";

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const serviceId = String(id).trim();
  const body = await req.json().catch(() => null);

  const branchId = String(body?.branchId ?? "").trim();
  const name = String(body?.name ?? "").trim();
  const price = Number(body?.price ?? 0);
  const durationMinutes = Number(body?.durationMinutes ?? 30);
  const downpayment = normalizeDownpaymentConfig({
    downpaymentType: body?.downpaymentType,
    downpaymentValue: body?.downpaymentValue,
    downpaymentPercentage: body?.downpaymentPercentage,
  });
  const enabled = typeof body?.enabled === "boolean" ? body.enabled : undefined;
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

  if (!serviceId) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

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

  if (!name) {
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
    const updated = await updateServiceForBranch(serviceId, {
      branchId,
      name,
      price,
      durationMinutes: isPackage ? 30 : durationMinutes,
      downpaymentType: downpayment.type,
      downpaymentValue: downpayment.value,
      enabled,
      isPackage,
      packageItems,
      packagePriceOverride,
    });
    if (!updated) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update service.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const serviceId = String(id).trim();
  const { searchParams } = new URL(req.url);
  const branchId = String(searchParams.get("branchId") ?? "").trim();

  if (!serviceId) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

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

  try {
    const deleted = await deleteServiceForBranch(serviceId, branchId, session.id);
    if (!deleted) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete service.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "staff")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const serviceId = String(id).trim();
  const body = await req.json().catch(() => null);
  const branchId = String(body?.branchId ?? "").trim();
  const enabled = body?.enabled;

  if (!serviceId) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

  if (!branchId) {
    return NextResponse.json({ error: "branchId is required." }, { status: 400 });
  }

  if (typeof enabled !== "boolean") {
    return NextResponse.json({ error: "enabled must be a boolean." }, { status: 400 });
  }

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json({ error: "Staff account has no assigned branch." }, { status: 403 });
    }
    if (branchId !== session.branchId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  try {
    const updated = await setServiceEnabledForBranch(serviceId, branchId, enabled);
    if (!updated) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update service.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
