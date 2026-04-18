import crypto from "node:crypto";

type MayaBuyer = {
  firstName: string;
  lastName: string;
  email: string;
};

type MayaCheckoutRedirectUrls = {
  success: string;
  failure: string;
  cancel: string;
};

type CreateMayaCheckoutInput = {
  amount: number;
  currency?: "PHP";
  requestReferenceNumber: string;
  description: string;
  buyer: MayaBuyer;
  redirectUrls: MayaCheckoutRedirectUrls;
  metadata?: Record<string, string>;
};

type MayaCheckoutResponse = {
  checkoutId: string;
  redirectUrl: string;
  raw: unknown;
};

type MayaCheckoutDetailsResponse = {
  checkoutId: string;
  requestReferenceNumber: string | null;
  status: string | null;
  raw: unknown;
};

type MayaWebhookDetails = {
  checkoutId: string | null;
  requestReferenceNumber: string | null;
  status: string | null;
};

const DEFAULT_MAYA_BASE_URL = "https://pg-sandbox.paymaya.com/checkout/v1";

function mayaBaseUrl() {
  return (process.env.MAYA_API_BASE_URL ?? DEFAULT_MAYA_BASE_URL).replace(/\/$/, "");
}

function mayaPublicKey() {
  const key = process.env.MAYA_PUBLIC_KEY?.trim();
  if (!key) {
    throw new Error("MAYA_PUBLIC_KEY is not configured.");
  }
  return key;
}

function mayaSecretKey() {
  return process.env.MAYA_SECRET_KEY?.trim() ?? "";
}

function toAmount(value: number) {
  return Number(value.toFixed(2));
}

function nestedValue(input: unknown, path: string[]) {
  let current: unknown = input;
  for (const segment of path) {
    if (!current || typeof current !== "object" || !(segment in current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function secureCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export async function createMayaCheckout(input: CreateMayaCheckoutInput): Promise<MayaCheckoutResponse> {
  const publicKey = mayaPublicKey();
  const authorization = `Basic ${Buffer.from(`${publicKey}:`).toString("base64")}`;
  const currency = input.currency ?? "PHP";

  const response = await fetch(`${mayaBaseUrl()}/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization,
    },
    body: JSON.stringify({
      totalAmount: {
        value: toAmount(input.amount),
        currency,
      },
      requestReferenceNumber: input.requestReferenceNumber,
      redirectUrl: {
        success: input.redirectUrls.success,
        failure: input.redirectUrls.failure,
        cancel: input.redirectUrls.cancel,
      },
      buyer: {
        firstName: input.buyer.firstName,
        lastName: input.buyer.lastName,
        contact: {
          email: input.buyer.email,
        },
      },
      items: [
        {
          name: input.description,
          code: input.requestReferenceNumber,
          quantity: "1",
          amount: {
            value: toAmount(input.amount),
            details: {
              discount: 0,
              serviceCharge: 0,
              shippingFee: 0,
              tax: 0,
              subtotal: toAmount(input.amount),
            },
          },
          totalAmount: {
            value: toAmount(input.amount),
            currency,
            details: {
              discount: 0,
              serviceCharge: 0,
              shippingFee: 0,
              tax: 0,
              subtotal: toAmount(input.amount),
            },
          },
        },
      ],
      paymentMethodsConfiguration: {
        card: {
          enabled: true,
        },
        wallet: {
          enabled: true,
        },
        qrph: {
          enabled: true,
        },
      },
      metadata: input.metadata ?? {},
    }),
  });

  const raw = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message = asString(nestedValue(raw, ["message"])) ?? "Maya checkout creation failed.";
    throw new Error(message);
  }

  const checkoutId =
    asString(nestedValue(raw, ["checkoutId"])) ??
    asString(nestedValue(raw, ["id"]));
  const redirectUrl =
    asString(nestedValue(raw, ["redirectUrl"])) ??
    asString(nestedValue(raw, ["redirect_url"]));

  if (!checkoutId || !redirectUrl) {
    throw new Error("Maya checkout response is missing checkoutId or redirectUrl.");
  }

  return {
    checkoutId,
    redirectUrl,
    raw,
  };
}

export async function getMayaCheckoutDetails(checkoutId: string): Promise<MayaCheckoutDetailsResponse> {
  const keysToTry = [mayaSecretKey(), mayaPublicKey()].filter((key, index, list) => key && list.indexOf(key) === index);

  let raw: unknown = null;
  let lastErrorMessage = "Maya checkout lookup failed.";

  for (const key of keysToTry) {
    const authorization = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
    const response = await fetch(`${mayaBaseUrl()}/checkouts/${encodeURIComponent(checkoutId)}`, {
      method: "GET",
      headers: {
        Authorization: authorization,
      },
    });

    raw = (await response.json().catch(() => null)) as unknown;
    if (response.ok) {
      break;
    }

    lastErrorMessage = asString(nestedValue(raw, ["message"])) ?? "Maya checkout lookup failed.";
    raw = null;
  }

  if (!raw) {
    throw new Error(lastErrorMessage);
  }

  const resolvedCheckoutId =
    asString(nestedValue(raw, ["checkoutId"])) ??
    asString(nestedValue(raw, ["id"])) ??
    checkoutId;

  const requestReferenceNumber =
    asString(nestedValue(raw, ["requestReferenceNumber"])) ??
    asString(nestedValue(raw, ["result", "requestReferenceNumber"])) ??
    asString(nestedValue(raw, ["data", "requestReferenceNumber"]));

  const status =
    asString(nestedValue(raw, ["paymentStatus"])) ??
    asString(nestedValue(raw, ["result", "paymentStatus"])) ??
    asString(nestedValue(raw, ["data", "paymentStatus"])) ??
    asString(nestedValue(raw, ["status"])) ??
    asString(nestedValue(raw, ["result", "status"])) ??
    asString(nestedValue(raw, ["data", "status"]));

  return {
    checkoutId: resolvedCheckoutId,
    requestReferenceNumber,
    status,
    raw,
  };
}

export function splitFullName(name: string) {
  const cleaned = name.trim();
  if (!cleaned) {
    return { firstName: "Patient", lastName: "User" };
  }

  const parts = cleaned.split(/\s+/);
  const firstName = parts[0] ?? "Patient";
  const lastName = parts.slice(1).join(" ") || "User";
  return { firstName, lastName };
}

export function verifyMayaWebhookSignature(input: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
}) {
  const normalizedSecret = input.secret.trim();
  if (!normalizedSecret) {
    return true;
  }

  const headerRaw = input.signatureHeader?.trim() ?? "";
  if (!headerRaw) {
    return false;
  }

  const provided = headerRaw.replace(/^sha256=/i, "").trim();
  const hmac = crypto.createHmac("sha256", normalizedSecret).update(input.rawBody).digest();
  const computedHex = hmac.toString("hex");
  const computedBase64 = hmac.toString("base64");

  return secureCompare(provided, computedHex) || secureCompare(provided, computedBase64);
}

export function extractMayaWebhookDetails(payload: unknown): MayaWebhookDetails {
  const checkoutId =
    asString(nestedValue(payload, ["checkoutId"])) ??
    asString(nestedValue(payload, ["id"])) ??
    asString(nestedValue(payload, ["data", "id"])) ??
    asString(nestedValue(payload, ["result", "checkoutId"]));

  const requestReferenceNumber =
    asString(nestedValue(payload, ["requestReferenceNumber"])) ??
    asString(nestedValue(payload, ["data", "requestReferenceNumber"])) ??
    asString(nestedValue(payload, ["result", "requestReferenceNumber"]));

  const status =
    asString(nestedValue(payload, ["paymentStatus"])) ??
    asString(nestedValue(payload, ["data", "paymentStatus"])) ??
    asString(nestedValue(payload, ["result", "paymentStatus"])) ??
    asString(nestedValue(payload, ["status"])) ??
    asString(nestedValue(payload, ["eventType"])) ??
    asString(nestedValue(payload, ["data", "status"]));

  return {
    checkoutId,
    requestReferenceNumber,
    status,
  };
}

export function normalizeMayaStatus(status: string | null) {
  const normalized = (status ?? "").trim().toLowerCase();
  if (!normalized) {
    return "pending" as const;
  }

  const compact = normalized
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const tokens = compact.split("_").filter(Boolean);

  const hasAnyToken = (candidates: string[]) => candidates.some((candidate) => tokens.includes(candidate));

  if (["paid", "success", "succeeded", "payment_success"].includes(normalized) ||
    ["paid", "success", "succeeded", "payment_success"].includes(compact) ||
    hasAnyToken(["paid", "success", "succeeded"])) {
    return "paid" as const;
  }

  if (
    ["failed", "cancelled", "canceled", "declined", "expired", "voided"].includes(normalized) ||
    ["failed", "cancelled", "canceled", "declined", "expired", "voided"].includes(compact) ||
    hasAnyToken(["failed", "cancelled", "canceled", "declined", "expired", "voided", "fail", "cancel", "decline", "expire", "void"])
  ) {
    return "failed" as const;
  }

  return "pending" as const;
}
