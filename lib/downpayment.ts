export type DownpaymentType = "percent" | "flat";

export type DownpaymentConfig = {
  type: DownpaymentType;
  value: number;
};

export function normalizeDownpaymentConfig(input: {
  downpaymentType?: unknown;
  downpaymentValue?: unknown;
  downpaymentPercentage?: unknown;
}): DownpaymentConfig {
  const explicitType = input.downpaymentType === "percent" || input.downpaymentType === "flat"
    ? input.downpaymentType
    : null;

  if (explicitType === "flat") {
    const value = Number(input.downpaymentValue ?? 0);
    return {
      type: "flat",
      value: Number.isFinite(value) ? Math.max(0, value) : 0,
    };
  }

  if (explicitType === "percent") {
    const value = Number(input.downpaymentValue ?? input.downpaymentPercentage ?? 50);
    return {
      type: "percent",
      value: Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50,
    };
  }

  const legacyPercentage = Number(input.downpaymentPercentage ?? 50);
  return {
    type: "percent",
    value: Number.isFinite(legacyPercentage) ? Math.min(100, Math.max(0, legacyPercentage)) : 50,
  };
}

export function calculateRequiredDownpayment(servicePrice: number, downpayment: DownpaymentConfig): number {
  const safeServicePrice = Math.max(0, Number(servicePrice ?? 0));

  if (downpayment.type === "flat") {
    return Number(Math.min(safeServicePrice, Math.max(0, Number(downpayment.value ?? 0))).toFixed(2));
  }

  const percent = Math.min(100, Math.max(0, Number(downpayment.value ?? 0)));
  return Number((safeServicePrice * (percent / 100)).toFixed(2));
}

export function formatDownpaymentSummary(downpayment: DownpaymentConfig): string {
  if (downpayment.type === "flat") {
    return `PHP ${Number(downpayment.value ?? 0).toFixed(2)}`;
  }

  return `${Number(downpayment.value ?? 0).toFixed(0)}%`;
}