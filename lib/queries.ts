import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { calculateRequiredDownpayment, formatDownpaymentSummary, normalizeDownpaymentConfig } from "./downpayment";
import type { AppointmentStatus, Role, UserSession } from "./types";

const allowedStatuses: AppointmentStatus[] = ["pending", "confirmed", "completed", "cancelled"];
const BOOKING_HOLD_MINUTES = 15;
const BOOKING_HOLD_MS = BOOKING_HOLD_MINUTES * 60 * 1000;
const FORFEITED_TIMEOUT_REASON = "downpayment_timeout";

export function isValidStatus(status: string): status is AppointmentStatus {
  return allowedStatuses.includes(status as AppointmentStatus);
}

function asObjectId(id: string) {
  if (!ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

function mapId<T extends { _id: ObjectId }>(doc: T) {
  // Normalize Mongo _id fields into API-friendly id fields.
  const { _id, ...rest } = doc;
  return {
    ...rest,
    id: _id.toHexString(),
  } as Omit<T, "_id"> & { id: string };
}

function objectIdOrNull(value: unknown) {
  if (value instanceof ObjectId) {
    return value.toHexString();
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  return null;
}

function toNumber(value: unknown) {
  return Number(value ?? 0);
}

function toDateOrNull(value: unknown) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const asString = String(value ?? "").trim();
  if (!asString) {
    return null;
  }

  const parsed = new Date(asString);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function resolveAppointmentCreatedAt(input: { created_at?: unknown; _id: ObjectId }) {
  return toDateOrNull(input.created_at) ?? input._id.getTimestamp();
}

function resolveBookingHoldDeadline(input: { created_at?: unknown; booking_hold_expires_at?: unknown; _id: ObjectId }) {
  const explicit = toDateOrNull(input.booking_hold_expires_at);
  if (explicit) {
    return explicit;
  }

  const createdAt = resolveAppointmentCreatedAt({ created_at: input.created_at, _id: input._id });
  return new Date(createdAt.getTime() + BOOKING_HOLD_MS);
}

export async function forfeitExpiredUnpaidAppointmentHolds(options?: { patientId?: string }) {
  const db = await getDb();
  const now = new Date();
  const patientObjectId = options?.patientId ? asObjectId(options.patientId) : null;

  if (options?.patientId && !patientObjectId) {
    return 0;
  }

  const baseMatch: {
    status: AppointmentStatus;
    permanently_deleted: { $ne: boolean };
    patient_id?: ObjectId;
  } = {
    status: "pending",
    permanently_deleted: { $ne: true },
    ...(patientObjectId ? { patient_id: patientObjectId } : {}),
  };

  const candidates = await db
    .collection("appointments")
    .find(
      baseMatch,
      {
        projection: {
          _id: 1,
          created_at: 1,
          booking_hold_expires_at: 1,
          payment_status_override: 1,
        },
      },
    )
    .toArray();

  const overdueIds = candidates
    .filter((row) => {
      const paymentStatusOverride = String((row as { payment_status_override?: string }).payment_status_override ?? "").toLowerCase();
      if (paymentStatusOverride === "paid") {
        return false;
      }

      const typed = row as {
        _id: ObjectId;
        created_at?: unknown;
        booking_hold_expires_at?: unknown;
      };

      const deadline = resolveBookingHoldDeadline(typed);
      return now.getTime() > deadline.getTime();
    })
    .map((row) => (row as { _id: ObjectId })._id);

  if (overdueIds.length === 0) {
    return 0;
  }

  const paymentRows = await db.collection("payments").find(
    { appointment_id: { $in: overdueIds } },
    { projection: { appointment_id: 1, amount: 1, status: 1 } },
  ).toArray();

  const paidByAppointment = new Map<string, number>();
  for (const row of paymentRows) {
    const appointmentId = (row as { appointment_id?: ObjectId }).appointment_id;
    if (!(appointmentId instanceof ObjectId)) {
      continue;
    }

    const status = String((row as { status?: string }).status ?? "").toLowerCase();
    const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
    if (!isPaidStatus) {
      continue;
    }

    const key = appointmentId.toHexString();
    const amount = Number((row as { amount?: number }).amount ?? 0);
    paidByAppointment.set(key, Number(((paidByAppointment.get(key) ?? 0) + amount).toFixed(2)));
  }

  const forfeitIds = overdueIds.filter((id) => (paidByAppointment.get(id.toHexString()) ?? 0) <= 0);
  if (forfeitIds.length === 0) {
    return 0;
  }

  const nowIso = now.toISOString();
  const result = await db.collection("appointments").updateMany(
    {
      _id: { $in: forfeitIds },
      status: "pending",
      permanently_deleted: { $ne: true },
    },
    {
      $set: {
        status: "cancelled",
        forfeited_reason: "downpayment_timeout",
        forfeited_at: nowIso,
        forfeited_policy_minutes: BOOKING_HOLD_MINUTES,
        updated_at: nowIso,
      },
    },
  );

  if (result.modifiedCount > 0) {
    await db.collection("payment_intents").updateMany(
      {
        appointment_id: { $in: forfeitIds },
        provider: "maya",
        status: "pending",
      },
      {
        $set: {
          status: "failed",
          failed_reason: "booking_hold_timeout",
          updated_at: nowIso,
        },
      },
    );
  }

  return result.modifiedCount;
}

function resolveServiceDownpayment(input: {
  downpaymentType?: unknown;
  downpaymentValue?: unknown;
  downpaymentPercentage?: unknown;
}) {
  return normalizeDownpaymentConfig(input);
}

function resolveAppointmentPricing(input: {
  servicePrice: number;
  discountType?: unknown;
  discountValue?: unknown;
  discountAmount?: unknown;
  discountReason?: unknown;
}) {
  const servicePrice = Math.max(0, toNumber(input.servicePrice));
  const parsedType = input.discountType === "percent" || input.discountType === "flat"
    ? input.discountType
    : null;
  const parsedValue = toNumber(input.discountValue);
  const normalizedValue = Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : 0;
  const storedAmount = toNumber(input.discountAmount);

  let discountType: "percent" | "flat" | null = parsedType;
  let discountValue = normalizedValue;
  let discountAmount = 0;

  if (storedAmount > 0) {
    discountAmount = Math.min(servicePrice, storedAmount);
    if (!discountType) {
      discountType = "flat";
      discountValue = discountAmount;
    }
  } else if (discountType === "percent") {
    discountValue = Math.min(100, discountValue);
    discountAmount = servicePrice * (discountValue / 100);
  } else if (discountType === "flat") {
    discountAmount = Math.min(servicePrice, discountValue);
    discountValue = discountAmount;
  }

  if (!discountType || discountValue <= 0 || discountAmount <= 0) {
    return {
      servicePrice,
      effectiveServicePrice: servicePrice,
      discountType: null,
      discountValue: 0,
      discountAmount: 0,
      discountReason: "",
    };
  }

  const roundedDiscountAmount = Number(discountAmount.toFixed(2));
  const effectiveServicePrice = Number(Math.max(0, servicePrice - roundedDiscountAmount).toFixed(2));

  return {
    servicePrice,
    effectiveServicePrice,
    discountType,
    discountValue: Number(discountValue.toFixed(2)),
    discountAmount: roundedDiscountAmount,
    discountReason: String(input.discountReason ?? "").trim(),
  };
}

function resolveActiveDiscountFromPayments(
  paymentDocs: Array<{
    discount_type?: unknown;
    discount_value?: unknown;
    discount_amount?: unknown;
    discount_reason?: unknown;
    provider?: unknown;
    created_at?: unknown;
    updated_at?: unknown;
  }> | undefined,
) {
  if (!paymentDocs || paymentDocs.length === 0) {
    return null;
  }

  const scored = paymentDocs
    .map((doc, index) => {
      const type = doc.discount_type === "percent" || doc.discount_type === "flat" ? doc.discount_type : null;
      const discountValue = toNumber(doc.discount_value);
      const discountAmount = toNumber(doc.discount_amount);
      if (!type || (discountValue <= 0 && discountAmount <= 0)) {
        return null;
      }

      const updatedAt = String(doc.updated_at ?? "").trim();
      const createdAt = String(doc.created_at ?? "").trim();
      const timestamp = Date.parse(updatedAt || createdAt);

      return {
        type,
        value: discountValue,
        amount: discountAmount,
        reason: String(doc.discount_reason ?? "").trim(),
        score: Number.isNaN(timestamp) ? index : timestamp,
      };
    })
    .filter((entry): entry is { type: "percent" | "flat"; value: number; amount: number; reason: string; score: number } => Boolean(entry));

  if (scored.length === 0) {
    return null;
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [yearRaw, monthRaw, dayRaw] = value.split("-");
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }

  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function bookingWindowEnd() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 2, now.getDate(), 23, 59, 59, 999);
}

type BranchSchedule = {
  closedWeekdays: number[];
  closedDates: string[];
  openDates: string[];
  specificOverrides: Array<{
    date: string;
    status: "open" | "closed";
    openingTime: string | null;
    closingTime: string | null;
  }>;
  openingTime: string;
  closingTime: string;
};

type DayBlockedWindow = {
  openingMinutes: number;
  closingMinutes: number;
};

type DayAvailability = {
  isOpen: boolean;
  openingTime: string;
  closingTime: string;
  blockedWindows: DayBlockedWindow[];
};

const DEFAULT_BRANCH_SCHEDULE: BranchSchedule = {
  closedWeekdays: [0],
  closedDates: [],
  openDates: [],
  specificOverrides: [],
  openingTime: "09:00",
  closingTime: "17:00",
};

const DEFAULT_DENTIST_SCHEDULE: BranchSchedule = {
  closedWeekdays: [],
  closedDates: [],
  openDates: [],
  specificOverrides: [],
  openingTime: "09:00",
  closingTime: "17:00",
};

function parseScheduleTimeToMinutes(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }

  const [hourRaw, minuteRaw] = value.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    return null;
  }

  if (hour < 0 || hour > 23 || (minute !== 0 && minute !== 30)) {
    return null;
  }

  return hour * 60 + minute;
}

function toBlockedWindow(openingTime: string | null, closingTime: string | null) {
  if (!openingTime || !closingTime) {
    return null;
  }

  const openingMinutes = parseScheduleTimeToMinutes(openingTime);
  const closingMinutes = parseScheduleTimeToMinutes(closingTime);
  if (openingMinutes === null || closingMinutes === null || closingMinutes - openingMinutes < 30) {
    return null;
  }

  return {
    openingMinutes,
    closingMinutes,
  } satisfies DayBlockedWindow;
}

function normalizeBranchSchedule(raw: {
  closed_weekdays?: unknown;
  closed_dates?: unknown;
  open_dates?: unknown;
  specific_overrides?: unknown;
  opening_time?: unknown;
  closing_time?: unknown;
} | null | undefined, defaults: BranchSchedule = DEFAULT_BRANCH_SCHEDULE): BranchSchedule {
  const closedWeekdays = Array.isArray(raw?.closed_weekdays)
    ? Array.from(new Set(
        raw.closed_weekdays
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value) && value >= 0 && value <= 6),
      )).sort((a, b) => a - b)
    : defaults.closedWeekdays;

  const legacyClosedDates = Array.isArray(raw?.closed_dates)
    ? Array.from(new Set(
        raw.closed_dates
          .map((value) => String(value ?? "").trim())
          .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)),
      )).sort()
    : defaults.closedDates;

  const legacyOpenDates = Array.isArray(raw?.open_dates)
    ? Array.from(new Set(
        raw.open_dates
          .map((value) => String(value ?? "").trim())
          .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)),
      )).sort()
    : defaults.openDates;

  const specificMap = new Map<string, {
    date: string;
    status: "open" | "closed";
    openingTime: string | null;
    closingTime: string | null;
  }>();

  if (Array.isArray(raw?.specific_overrides)) {
    for (const item of raw.specific_overrides) {
      const row = item as {
        date?: unknown;
        status?: unknown;
        opening_time?: unknown;
        closing_time?: unknown;
      };
      const date = String(row.date ?? "").trim();
      const status = String(row.status ?? "").trim().toLowerCase();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseDateOnly(date)) {
        continue;
      }
      if (status !== "open" && status !== "closed") {
        continue;
      }

      const openingTime = typeof row.opening_time === "string" ? row.opening_time.trim() : "";
      const closingTime = typeof row.closing_time === "string" ? row.closing_time.trim() : "";

      specificMap.set(date, {
        date,
        status,
        openingTime: openingTime || null,
        closingTime: closingTime || null,
      });
    }
  }

  for (const date of legacyClosedDates) {
    if (!specificMap.has(date)) {
      specificMap.set(date, { date, status: "closed", openingTime: null, closingTime: null });
    }
  }
  for (const date of legacyOpenDates) {
    if (!specificMap.has(date)) {
      specificMap.set(date, { date, status: "open", openingTime: null, closingTime: null });
    }
  }

  const specificOverrides = Array.from(specificMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const closedDates = specificOverrides
    .filter((item) => item.status === "closed" && !item.openingTime && !item.closingTime)
    .map((item) => item.date);
  const openDates = specificOverrides.filter((item) => item.status === "open").map((item) => item.date);

  const openingTimeRaw = String(raw?.opening_time ?? defaults.openingTime).trim();
  const closingTimeRaw = String(raw?.closing_time ?? defaults.closingTime).trim();

  const openingMinutes = parseScheduleTimeToMinutes(openingTimeRaw);
  const closingMinutes = parseScheduleTimeToMinutes(closingTimeRaw);

  const openingTime = openingMinutes === null ? defaults.openingTime : openingTimeRaw;
  const closingTime = closingMinutes === null ? defaults.closingTime : closingTimeRaw;
  const safeOpeningMinutes = openingMinutes === null ? parseScheduleTimeToMinutes(defaults.openingTime) ?? 540 : openingMinutes;
  const safeClosingMinutes = closingMinutes === null ? parseScheduleTimeToMinutes(defaults.closingTime) ?? 1020 : closingMinutes;

  if (safeClosingMinutes - safeOpeningMinutes < 30) {
    return {
      closedWeekdays,
      closedDates,
      openDates,
      specificOverrides,
      openingTime: defaults.openingTime,
      closingTime: defaults.closingTime,
    };
  }

  return {
    closedWeekdays,
    closedDates,
    openDates,
    specificOverrides,
    openingTime,
    closingTime,
  };
}

function normalizeDentistSchedule(raw: {
  availability_closed_weekdays?: unknown;
  availability_closed_dates?: unknown;
  availability_open_dates?: unknown;
  availability_specific_overrides?: unknown;
  availability_opening_time?: unknown;
  availability_closing_time?: unknown;
} | null | undefined): BranchSchedule {
  return normalizeBranchSchedule(
    {
      closed_weekdays: raw?.availability_closed_weekdays,
      closed_dates: raw?.availability_closed_dates,
      open_dates: raw?.availability_open_dates,
      specific_overrides: raw?.availability_specific_overrides,
      opening_time: raw?.availability_opening_time,
      closing_time: raw?.availability_closing_time,
    },
    DEFAULT_DENTIST_SCHEDULE,
  );
}

function validateBranchScheduleInput(input: BranchSchedule) {
  const openingMinutes = parseScheduleTimeToMinutes(input.openingTime);
  const closingMinutes = parseScheduleTimeToMinutes(input.closingTime);

  if (openingMinutes === null || closingMinutes === null) {
    throw new Error("Operating hours must be valid 30-minute time values (HH:mm).");
  }

  if (closingMinutes - openingMinutes < 30) {
    throw new Error("Closing time must be at least 30 minutes after opening time.");
  }

  for (const value of input.closedWeekdays) {
    if (!Number.isInteger(value) || value < 0 || value > 6) {
      throw new Error("Closed weekdays must be numbers between 0 (Sunday) and 6 (Saturday).");
    }
  }

  for (const value of input.closedDates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error("Closed dates must use YYYY-MM-DD format.");
    }
    if (!parseDateOnly(value)) {
      throw new Error("Closed dates contain an invalid calendar date.");
    }
  }

  for (const value of input.openDates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error("Open dates must use YYYY-MM-DD format.");
    }
    if (!parseDateOnly(value)) {
      throw new Error("Open dates contain an invalid calendar date.");
    }
  }

  for (const override of input.specificOverrides) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(override.date) || !parseDateOnly(override.date)) {
      throw new Error("Specific date overrides must use valid YYYY-MM-DD dates.");
    }

    if (override.status !== "open" && override.status !== "closed") {
      throw new Error("Specific date override status must be either open or closed.");
    }

    if (override.status === "open") {
      const hasOpeningTime = Boolean(override.openingTime);
      const hasClosingTime = Boolean(override.closingTime);
      if (hasOpeningTime !== hasClosingTime) {
        throw new Error("Open date overrides must provide both opening and closing time, or neither.");
      }

      if (hasOpeningTime && hasClosingTime) {
        const overrideOpenMinutes = parseScheduleTimeToMinutes(String(override.openingTime));
        const overrideCloseMinutes = parseScheduleTimeToMinutes(String(override.closingTime));
        if (overrideOpenMinutes === null || overrideCloseMinutes === null) {
          throw new Error("Override hours must be valid 30-minute time values (HH:mm).");
        }
        if (overrideCloseMinutes - overrideOpenMinutes < 30) {
          throw new Error("Override closing time must be at least 30 minutes after opening time.");
        }
      }
    }
  }
}

function toDateOnlyIso(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function getBranchScheduleByObjectId(db: Awaited<ReturnType<typeof getDb>>, branchId: ObjectId): Promise<BranchSchedule> {
  const branch = await db.collection("branches").findOne(
    { _id: branchId },
    { projection: { closed_weekdays: 1, closed_dates: 1, open_dates: 1, specific_overrides: 1, opening_time: 1, closing_time: 1 } },
  );

  return normalizeBranchSchedule((branch as {
    closed_weekdays?: unknown;
    closed_dates?: unknown;
    open_dates?: unknown;
    specific_overrides?: unknown;
    opening_time?: unknown;
    closing_time?: unknown;
  } | null) ?? null);
}

function getDaySchedule(date: Date, schedule: BranchSchedule): DayAvailability {
  const dateOnly = toDateOnlyIso(date);
  const override = schedule.specificOverrides.find((item) => item.date === dateOnly);
  if (override) {
    if (override.status === "closed") {
      const blockedWindow = toBlockedWindow(override.openingTime, override.closingTime);
      if (blockedWindow) {
        return {
          isOpen: true,
          openingTime: schedule.openingTime,
          closingTime: schedule.closingTime,
          blockedWindows: [blockedWindow],
        };
      }

      return {
        isOpen: false,
        openingTime: schedule.openingTime,
        closingTime: schedule.closingTime,
        blockedWindows: [],
      };
    }

    const overrideOpenMinutes = override.openingTime ? parseScheduleTimeToMinutes(override.openingTime) : null;
    const overrideCloseMinutes = override.closingTime ? parseScheduleTimeToMinutes(override.closingTime) : null;
    const hasValidOverrideHours =
      overrideOpenMinutes !== null &&
      overrideCloseMinutes !== null &&
      overrideCloseMinutes - overrideOpenMinutes >= 30;

    if (hasValidOverrideHours && override.openingTime && override.closingTime) {
      return {
        isOpen: true,
        openingTime: override.openingTime,
        closingTime: override.closingTime,
        blockedWindows: [],
      };
    }

    return {
      isOpen: true,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
      blockedWindows: [],
    };
  }

  if (schedule.closedWeekdays.includes(date.getDay())) {
    return {
      isOpen: false,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
      blockedWindows: [],
    };
  }

  if (schedule.closedDates.includes(dateOnly)) {
    return {
      isOpen: false,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
      blockedWindows: [],
    };
  }

  return {
    isOpen: true,
    openingTime: schedule.openingTime,
    closingTime: schedule.closingTime,
    blockedWindows: [],
  };
}

function getExplicitOpenOverride(date: Date, schedule: BranchSchedule) {
  const dateOnly = toDateOnlyIso(date);
  const override = schedule.specificOverrides.find((item) => item.date === dateOnly && item.status === "open");
  if (!override) {
    return null;
  }

  const openingTime = override.openingTime ?? schedule.openingTime;
  const closingTime = override.closingTime ?? schedule.closingTime;
  const openingMinutes = parseScheduleTimeToMinutes(openingTime);
  const closingMinutes = parseScheduleTimeToMinutes(closingTime);
  if (openingMinutes === null || closingMinutes === null || closingMinutes - openingMinutes < 30) {
    return null;
  }

  return {
    openingTime,
    closingTime,
  };
}

function isAllowedBookingDate(date: Date, schedule: BranchSchedule) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  if (date.getTime() < todayStart.getTime()) {
    return false;
  }

  if (date.getTime() > bookingWindowEnd().getTime()) {
    return false;
  }

  return getDaySchedule(date, schedule).isOpen;
}

function isWithinBookingWindow(date: Date) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  if (date.getTime() < todayStart.getTime()) {
    return false;
  }
  if (date.getTime() > bookingWindowEnd().getTime()) {
    return false;
  }
  return true;
}

function buildConstrainedTimeSlots(date: string, schedules: BranchSchedule[]) {
  const parsedDate = parseDateOnly(date);
  if (!parsedDate || !isWithinBookingWindow(parsedDate) || schedules.length === 0) {
    return [];
  }

  let latestOpening = 0;
  let earliestClosing = 24 * 60;
  const blockedWindows: DayBlockedWindow[] = [];
  let contributingSchedules = 0;

  for (const schedule of schedules) {
    const daySchedule = getDaySchedule(parsedDate, schedule);
    const explicitOpenOverride = getExplicitOpenOverride(parsedDate, schedule);
    const effectiveHours = explicitOpenOverride ?? (daySchedule.isOpen ? { openingTime: daySchedule.openingTime, closingTime: daySchedule.closingTime } : null);
    if (!effectiveHours) {
      continue;
    }

    const openingTime = effectiveHours.openingTime;
    const closingTime = effectiveHours.closingTime;
    const openingMinutes = parseScheduleTimeToMinutes(openingTime);
    const closingMinutes = parseScheduleTimeToMinutes(closingTime);
    if (openingMinutes === null || closingMinutes === null) {
      return [];
    }

    latestOpening = Math.max(latestOpening, openingMinutes);
    earliestClosing = Math.min(earliestClosing, closingMinutes);
    blockedWindows.push(...daySchedule.blockedWindows);
    contributingSchedules += 1;
  }

  if (contributingSchedules === 0) {
    return [];
  }

  if (earliestClosing - latestOpening < 30) {
    return [];
  }

  const slots: string[] = [];
  for (let minuteOffset = latestOpening; minuteOffset < earliestClosing; minuteOffset += 30) {
    const slotEnd = minuteOffset + 30;
    const overlapsBlockedWindow = blockedWindows.some((window) => minuteOffset < window.closingMinutes && slotEnd > window.openingMinutes);
    if (overlapsBlockedWindow) {
      continue;
    }

    const hourString = String(Math.floor(minuteOffset / 60)).padStart(2, "0");
    const minuteString = String(minuteOffset % 60).padStart(2, "0");
    slots.push(`${date}T${hourString}:${minuteString}`);
  }

  return slots;
}

function buildClinicTimeSlots(date: string, schedule: BranchSchedule) {
  const parsedDate = parseDateOnly(date);
  if (!parsedDate) {
    return [];
  }

  if (!isAllowedBookingDate(parsedDate, schedule)) {
    return [];
  }

  const daySchedule = getDaySchedule(parsedDate, schedule);
  if (!daySchedule.isOpen) {
    return [];
  }

  const openingMinutes = parseScheduleTimeToMinutes(daySchedule.openingTime);
  const closingMinutes = parseScheduleTimeToMinutes(daySchedule.closingTime);
  if (openingMinutes === null || closingMinutes === null || closingMinutes - openingMinutes < 30) {
    return [];
  }

  const slots: string[] = [];
  for (let minuteOffset = openingMinutes; minuteOffset < closingMinutes; minuteOffset += 30) {
    const slotEnd = minuteOffset + 30;
    const overlapsBlockedWindow = daySchedule.blockedWindows.some((window) => minuteOffset < window.closingMinutes && slotEnd > window.openingMinutes);
    if (overlapsBlockedWindow) {
      continue;
    }

    const hourString = String(Math.floor(minuteOffset / 60)).padStart(2, "0");
    const minuteString = String(minuteOffset % 60).padStart(2, "0");
    slots.push(`${date}T${hourString}:${minuteString}`);
  }

  return slots;
}

function addMinutes(slot: string, minutes: number) {
  const value = new Date(slot);
  value.setMinutes(value.getMinutes() + minutes);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  const hour = String(value.getHours()).padStart(2, "0");
  const minute = String(value.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function shiftSlotByDays(slot: string, days: number) {
  const date = new Date(slot);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function shiftToNextAllowedBookingDay(slot: string, schedule: BranchSchedule) {
  const date = new Date(slot);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  for (let attempts = 0; attempts < 31; attempts += 1) {
    const dayOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (isAllowedBookingDate(dayOnly, schedule)) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const hour = String(date.getHours()).padStart(2, "0");
      const minute = String(date.getMinutes()).padStart(2, "0");
      return `${year}-${month}-${day}T${hour}:${minute}`;
    }

    date.setDate(date.getDate() + 1);
  }

  return null;
}

function shiftToNextAllowedBookingDayForSchedules(slot: string, schedules: BranchSchedule[]) {
  const date = new Date(slot);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  for (let attempts = 0; attempts < 31; attempts += 1) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hour = String(date.getHours()).padStart(2, "0");
    const minute = String(date.getMinutes()).padStart(2, "0");
    const candidate = `${year}-${month}-${day}T${hour}:${minute}`;

    const dateOnly = candidate.slice(0, 10);
    const availableSlots = buildConstrainedTimeSlots(dateOnly, schedules);
    if (availableSlots.includes(candidate)) {
      return candidate;
    }

    date.setDate(date.getDate() + 1);
  }

  return null;
}

async function getDentistScheduleByObjectId(db: Awaited<ReturnType<typeof getDb>>, dentistId: ObjectId): Promise<BranchSchedule> {
  const dentist = await db.collection("users").findOne(
    { _id: dentistId, role: "dentist", deleted_at: { $exists: false } },
    {
      projection: {
        availability_closed_weekdays: 1,
        availability_closed_dates: 1,
        availability_open_dates: 1,
        availability_specific_overrides: 1,
        availability_opening_time: 1,
        availability_closing_time: 1,
      },
    },
  );

  return normalizeDentistSchedule((dentist as {
    availability_closed_weekdays?: unknown;
    availability_closed_dates?: unknown;
    availability_open_dates?: unknown;
    availability_specific_overrides?: unknown;
    availability_opening_time?: unknown;
    availability_closing_time?: unknown;
  } | null) ?? null);
}

function expandOccupiedSlots(startSlot: string, durationMinutes: number) {
  const safeDuration = Math.max(30, durationMinutes);
  const blocks = Math.max(1, Math.ceil(safeDuration / 30));
  const slots: string[] = [];
  for (let index = 0; index < blocks; index += 1) {
    slots.push(addMinutes(startSlot, index * 30));
  }
  return slots;
}

function hasContiguousSlots(startSlot: string, requiredMinutes: number, allowedSet: Set<string>) {
  const needed = expandOccupiedSlots(startSlot, requiredMinutes);
  return needed.every((slot) => allowedSet.has(slot));
}

export async function findUserByEmail(email: string) {
  const db = await getDb();
  return db.collection("users").findOne({ email, deleted_at: { $exists: false } });
}

export async function loginUser(
  email: string,
  password: string,
): Promise<UserSession | { disabled: true } | { unverified: true } | null> {
  const user = await findUserByEmail(email);
  if (!user) {
    return null;
  }

  if (user.disabled === true) {
    return { disabled: true };
  }

  if (user.email_verified === false) {
    return { unverified: true };
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    return null;
  }

  return {
    id: user._id.toHexString(),
    name: String(user.name),
    email: String(user.email),
    role: user.role as Role,
    branchId: objectIdOrNull(user.branch_id),
  };
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  branchId: string | null;
  phone: string;
}) {
  const db = await getDb();
  const trimmedEmail = input.email.trim();

  const duplicate = await db.collection("users").findOne({
    deleted_at: { $exists: false },
    email: { $regex: `^${escapeRegExp(trimmedEmail)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A user with this email already exists.");
  }

  const hash = await bcrypt.hash(input.password, 10);
  const branchObjectId = input.branchId ? asObjectId(input.branchId) : null;
  const result = await db.collection("users").insertOne({
    name: input.name,
    email: trimmedEmail,
    password: hash,
    role: input.role,
    branch_id: branchObjectId,
    phone: input.phone,
    email_verified: false,
  });
  return result.insertedId.toHexString();
}

export async function branchesAll() {
  const db = await getDb();
  const rows = await db
    .collection("branches")
    .find({ deleted_at: { $exists: false }, permanently_deleted: { $ne: true } })
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name?: string; address?: string; phone?: string });
    const schedule = normalizeBranchSchedule(row as {
      closed_weekdays?: unknown;
      closed_dates?: unknown;
      open_dates?: unknown;
      specific_overrides?: unknown;
      opening_time?: unknown;
      closing_time?: unknown;
    });
    return {
      ...mapped,
      name: String((row as { name?: string }).name ?? ""),
      address: String((row as { address?: string }).address ?? ""),
      phone: String((row as { phone?: string }).phone ?? ""),
      closedWeekdays: schedule.closedWeekdays,
      closedDates: schedule.closedDates,
      openDates: schedule.openDates,
      specificOverrides: schedule.specificOverrides,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
    };
  });
}

export async function createBranch(input: { name: string; address: string; phone: string }) {
  const db = await getDb();
  const trimmedName = input.name.trim();
  const trimmedAddress = input.address.trim();
  const trimmedPhone = input.phone.trim();

  if (!trimmedName) {
    throw new Error("Branch name is required.");
  }

  if (!trimmedAddress) {
    throw new Error("Branch address is required.");
  }

  if (!trimmedPhone) {
    throw new Error("Branch phone is required.");
  }

  const duplicate = await db.collection("branches").findOne({
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A branch with this name already exists.");
  }

  const result = await db.collection("branches").insertOne({
    name: trimmedName,
    address: trimmedAddress,
    phone: trimmedPhone,
  });
  return result.insertedId.toHexString();
}

export async function updateBranch(branchId: string, input: { name: string; address: string; phone: string }) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  const trimmedName = input.name.trim();
  const trimmedAddress = input.address.trim();
  const trimmedPhone = input.phone.trim();

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  if (!trimmedName) {
    throw new Error("Branch name is required.");
  }

  if (!trimmedAddress) {
    throw new Error("Branch address is required.");
  }

  if (!trimmedPhone) {
    throw new Error("Branch phone is required.");
  }

  const duplicate = await db.collection("branches").findOne({
    _id: { $ne: branchObjectId },
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A branch with this name already exists.");
  }

  const result = await db
    .collection("branches")
    .updateOne(
      { _id: branchObjectId, deleted_at: { $exists: false } },
      {
        $set: {
          name: trimmedName,
          address: trimmedAddress,
          phone: trimmedPhone,
        },
      },
    );

  return result.matchedCount > 0;
}

export async function updateBranchSchedule(
  branchId: string,
  input: {
    closedWeekdays: number[];
    closedDates: string[];
    openDates: string[];
    specificOverrides: Array<{
      date: string;
      status: "open" | "closed";
      openingTime: string | null;
      closingTime: string | null;
    }>;
    openingTime: string;
    closingTime: string;
  },
) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const normalized = normalizeBranchSchedule({
    closed_weekdays: input.closedWeekdays,
    closed_dates: input.closedDates,
    open_dates: input.openDates,
    specific_overrides: input.specificOverrides.map((item) => ({
      date: item.date,
      status: item.status,
      opening_time: item.openingTime,
      closing_time: item.closingTime,
    })),
    opening_time: input.openingTime,
    closing_time: input.closingTime,
  });

  validateBranchScheduleInput(normalized);

  const result = await db.collection("branches").updateOne(
    { _id: branchObjectId, deleted_at: { $exists: false } },
    {
      $set: {
        closed_weekdays: normalized.closedWeekdays,
        closed_dates: normalized.closedDates,
        open_dates: normalized.openDates,
        specific_overrides: normalized.specificOverrides.map((item) => ({
          date: item.date,
          status: item.status,
          opening_time: item.openingTime,
          closing_time: item.closingTime,
        })),
        opening_time: normalized.openingTime,
        closing_time: normalized.closingTime,
      },
    },
  );

  return result.matchedCount > 0;
}

export async function updateDentistAvailability(
  dentistId: string,
  input: {
    closedWeekdays: number[];
    closedDates: string[];
    openDates: string[];
    specificOverrides: Array<{
      date: string;
      status: "open" | "closed";
      openingTime: string | null;
      closingTime: string | null;
    }>;
    openingTime: string;
    closingTime: string;
  },
) {
  const db = await getDb();
  const dentistObjectId = asObjectId(dentistId);
  if (!dentistObjectId) {
    throw new Error("Invalid dentist ID.");
  }

  const normalized = normalizeBranchSchedule(
    {
      closed_weekdays: input.closedWeekdays,
      closed_dates: input.closedDates,
      open_dates: input.openDates,
      specific_overrides: input.specificOverrides.map((override) => ({
        date: override.date,
        status: override.status,
        opening_time: override.openingTime,
        closing_time: override.closingTime,
      })),
      opening_time: input.openingTime,
      closing_time: input.closingTime,
    },
    DEFAULT_DENTIST_SCHEDULE,
  );

  validateBranchScheduleInput(normalized);

  const result = await db.collection("users").updateOne(
    { _id: dentistObjectId, role: "dentist", deleted_at: { $exists: false } },
    {
      $set: {
        availability_closed_weekdays: normalized.closedWeekdays,
        availability_closed_dates: normalized.closedDates,
        availability_open_dates: normalized.openDates,
        availability_specific_overrides: normalized.specificOverrides.map((override) => ({
          date: override.date,
          status: override.status,
          opening_time: override.openingTime,
          closing_time: override.closingTime,
        })),
        availability_opening_time: normalized.openingTime,
        availability_closing_time: normalized.closingTime,
      },
    },
  );

  return result.matchedCount > 0;
}

export async function dentistAvailabilityRows(input?: { branchId?: string | null; dentistId?: string | null }) {
  const db = await getDb();
  const branchIdRaw = String(input?.branchId ?? "").trim();
  const dentistIdRaw = String(input?.dentistId ?? "").trim();
  const branchObjectId = branchIdRaw ? asObjectId(branchIdRaw) : null;
  const dentistObjectId = dentistIdRaw ? asObjectId(dentistIdRaw) : null;
  if (input?.branchId && !branchObjectId) {
    return [];
  }
  if (input?.dentistId && !dentistObjectId) {
    return [];
  }

  const filter: {
    role: "dentist";
    deleted_at: { $exists: false };
    branch_id?: { $in: Array<ObjectId | string> };
    _id?: ObjectId;
  } = {
    role: "dentist",
    deleted_at: { $exists: false },
  };

  if (branchObjectId) {
    filter.branch_id = { $in: [branchObjectId, String(input?.branchId ?? "")] };
  }
  if (dentistObjectId) {
    filter._id = dentistObjectId;
  }

  const rows = await db.collection("users").aggregate([
    { $match: filter },
    { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
    { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
    { $sort: { name: 1 } },
  ]).toArray();

  return rows.map((row) => {
    const dentist = row as {
      _id: ObjectId;
      name?: string;
      branch_id?: ObjectId;
      branch_doc?: { name?: string };
      availability_closed_weekdays?: unknown;
      availability_closed_dates?: unknown;
      availability_open_dates?: unknown;
      availability_specific_overrides?: unknown;
      availability_opening_time?: unknown;
      availability_closing_time?: unknown;
    };
    const schedule = normalizeDentistSchedule(dentist);

    return {
      id: dentist._id.toHexString(),
      name: String(dentist.name ?? ""),
      branchId: objectIdOrNull(dentist.branch_id),
      branchName: String(dentist.branch_doc?.name ?? ""),
      closedWeekdays: schedule.closedWeekdays,
      closedDates: schedule.closedDates,
      openDates: schedule.openDates,
      specificOverrides: schedule.specificOverrides,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
    };
  });
}

export async function deleteBranch(branchId: string, deletedBy?: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const [usersUsingBranch, appointmentsUsingBranch] = await Promise.all([
    db.collection("users").countDocuments({ branch_id: branchObjectId, deleted_at: { $exists: false } }),
    db.collection("appointments").countDocuments({ branch_id: branchObjectId }),
  ]);

  if (usersUsingBranch > 0 || appointmentsUsingBranch > 0) {
    throw new Error("Cannot delete branch while users or appointments are assigned to it.");
  }

  const deletedByValue = deletedBy
    ? (asObjectId(deletedBy) ?? deletedBy)
    : null;

  const result = await db.collection("branches").updateOne(
    { _id: branchObjectId, deleted_at: { $exists: false } },
    {
      $set: {
        deleted_at: new Date(),
        ...(deletedByValue ? { deleted_by: deletedByValue } : {}),
      },
    },
  );
  return result.matchedCount > 0;
}

export async function servicesForBranch(branchId: string, options?: { includeDisabled?: boolean }) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const includeDisabled = options?.includeDisabled === true;

  const rows = await db
    .collection("services")
    .find(
      {
        branch_id: { $in: [branchObjectId, branchId] },
        deleted_at: { $exists: false },
        permanently_deleted: { $ne: true },
        ...(includeDisabled ? {} : { enabled: { $ne: false } }),
      },
      {
        projection: {
          name: 1,
          price: 1,
          duration_minutes: 1,
          downpayment_type: 1,
          downpayment_value: 1,
          downpayment_percentage: 1,
          enabled: 1,
          is_package: 1,
          package_items: 1,
          package_base_price: 1,
          price_override: 1,
        },
      },
    )
    .sort({ name: 1 })
    .toArray();

  return rows.map((row) => {
    const typedRow = row as {
      _id: ObjectId;
      name?: string;
      price?: number;
      duration_minutes?: number;
      downpayment_type?: string;
      downpayment_value?: number;
      downpayment_percentage?: number;
      enabled?: boolean;
      is_package?: boolean;
      package_items?: Array<{ service_id?: ObjectId | string; interval_days?: number }>;
      package_base_price?: number;
      price_override?: boolean;
    };
    const mapped = mapId(typedRow);
    const downpayment = resolveServiceDownpayment({
      downpaymentType: typedRow.downpayment_type,
      downpaymentValue: typedRow.downpayment_value,
      downpaymentPercentage: typedRow.downpayment_percentage,
    });
    return {
      ...mapped,
      name: String(typedRow.name ?? ""),
      price: toNumber(typedRow.price),
      durationMinutes: toNumber(typedRow.duration_minutes ?? 30),
      downpaymentType: downpayment.type,
      downpaymentValue: downpayment.value,
      downpaymentLabel: formatDownpaymentSummary(downpayment),
      enabled: typedRow.enabled !== false,
      isPackage: typedRow.is_package === true,
      packageBasePrice: toNumber(typedRow.package_base_price),
      priceOverridden: typedRow.price_override === true,
      packageItems: Array.isArray(typedRow.package_items)
        ? typedRow.package_items
            .map((item) => {
              const serviceId = objectIdOrNull(item?.service_id);
              const intervalDays = Number(item?.interval_days ?? 0);
              if (!serviceId || !Number.isInteger(intervalDays) || intervalDays < 0) {
                return null;
              }
              return { serviceId, intervalDays };
            })
            .filter((item): item is { serviceId: string; intervalDays: number } => Boolean(item))
        : [],
    };
  });
}

async function resolvePackageItems(input: {
  db: Awaited<ReturnType<typeof getDb>>;
  branchObjectId: ObjectId;
  branchId: string;
  packageItems: Array<{ serviceId: string; intervalDays: number }>;
  currentServiceId?: ObjectId;
}) {
  if (input.packageItems.length < 2) {
    throw new Error("Package must include at least 2 services.");
  }

  const normalizedItems = input.packageItems.map((item) => {
    const serviceObjectId = asObjectId(item.serviceId);
    const intervalDays = Number(item.intervalDays);
    if (!serviceObjectId) {
      throw new Error("Package contains an invalid service ID.");
    }
    if (!Number.isInteger(intervalDays) || intervalDays < 0 || intervalDays > 365) {
      throw new Error("Package interval days must be between 0 and 365.");
    }
    if (input.currentServiceId && serviceObjectId.equals(input.currentServiceId)) {
      throw new Error("A package cannot include itself.");
    }
    return { serviceObjectId, intervalDays };
  });

  const uniqueIds = Array.from(new Set(normalizedItems.map((item) => item.serviceObjectId.toHexString()))).map((id) => new ObjectId(id));

  const serviceDocs = await input.db
    .collection("services")
    .find(
      {
        _id: { $in: uniqueIds },
        branch_id: { $in: [input.branchObjectId, input.branchId] },
        deleted_at: { $exists: false },
        permanently_deleted: { $ne: true },
        is_package: { $ne: true },
      },
      { projection: { price: 1, name: 1 } },
    )
    .toArray();

  if (serviceDocs.length !== uniqueIds.length) {
    throw new Error("Some package services are missing, deleted, or invalid.");
  }

  const priceById = new Map<string, number>();
  for (const doc of serviceDocs) {
    const typed = doc as { _id: ObjectId; price?: number };
    priceById.set(typed._id.toHexString(), toNumber(typed.price));
  }

  let packageBasePrice = 0;
  const storedItems = normalizedItems.map((item) => {
    const serviceIdHex = item.serviceObjectId.toHexString();
    packageBasePrice += Math.max(0, Number(priceById.get(serviceIdHex) ?? 0));
    return {
      service_id: item.serviceObjectId,
      interval_days: item.intervalDays,
    };
  });

  return {
    packageItems: storedItems,
    packageBasePrice: Number(packageBasePrice.toFixed(2)),
  };
}

export async function createServiceForBranch(input: {
  branchId: string;
  name: string;
  price: number;
  durationMinutes: number;
  downpaymentType?: string;
  downpaymentValue?: number;
  downpaymentPercentage?: number;
  isPackage?: boolean;
  packageItems?: Array<{ serviceId: string; intervalDays: number }>;
  packagePriceOverride?: number | null;
}) {
  const db = await getDb();
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);
  const normalizedDownpayment = resolveServiceDownpayment(input);
  const normalizedIsPackage = input.isPackage === true;
  const normalizedPackageItems = Array.isArray(input.packageItems) ? input.packageItems : [];
  const normalizedPackagePriceOverride =
    input.packagePriceOverride === null || input.packagePriceOverride === undefined
      ? null
      : Number(input.packagePriceOverride);

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  if (!trimmedName) {
    throw new Error("Service name is required.");
  }

  if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
    throw new Error("Service price must be greater than 0.");
  }

  if (!normalizedIsPackage && (!Number.isInteger(normalizedDurationMinutes) || normalizedDurationMinutes <= 0 || normalizedDurationMinutes % 30 !== 0)) {
    throw new Error("Procedure length must be in 30-minute intervals.");
  }

  if (normalizedDownpayment.type === "flat" && normalizedDownpayment.value > normalizedPrice) {
    throw new Error("Flat downpayment cannot exceed the service price.");
  }

  if (
    normalizedPackagePriceOverride !== null &&
    (!Number.isFinite(normalizedPackagePriceOverride) || normalizedPackagePriceOverride <= 0)
  ) {
    throw new Error("Package price override must be greater than 0.");
  }

  const branchExists = await db.collection("branches").countDocuments({ _id: branchObjectId }, { limit: 1 });
  if (!branchExists) {
    throw new Error("Branch not found.");
  }

  const duplicate = await db.collection("services").findOne({
    branch_id: { $in: [branchObjectId, input.branchId] },
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A service with this name already exists for the selected branch.");
  }

  const packageDetails = normalizedIsPackage
    ? await resolvePackageItems({
        db,
        branchObjectId,
        branchId: input.branchId,
        packageItems: normalizedPackageItems,
      })
    : null;

  const finalPrice = normalizedIsPackage
    ? Number((normalizedPackagePriceOverride ?? packageDetails?.packageBasePrice ?? 0).toFixed(2))
    : normalizedPrice;

  if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
    throw new Error("Service price must be greater than 0.");
  }

  if (normalizedDownpayment.type === "flat" && normalizedDownpayment.value > finalPrice) {
    throw new Error("Flat downpayment cannot exceed the service price.");
  }

  const result = await db.collection("services").insertOne({
    branch_id: branchObjectId,
    name: trimmedName,
    price: finalPrice,
    duration_minutes: normalizedIsPackage ? 30 : normalizedDurationMinutes,
    downpayment_type: normalizedDownpayment.type,
    downpayment_value: normalizedDownpayment.value,
    downpayment_percentage: normalizedDownpayment.type === "percent" ? normalizedDownpayment.value : null,
    enabled: true,
    is_package: normalizedIsPackage,
    package_items: packageDetails?.packageItems ?? [],
    package_base_price: packageDetails?.packageBasePrice ?? 0,
    price_override: normalizedIsPackage ? normalizedPackagePriceOverride !== null : false,
  });
  return result.insertedId.toHexString();
}

export async function updateServiceForBranch(
  serviceId: string,
  input: {
    branchId: string;
    name: string;
    price: number;
    durationMinutes: number;
    downpaymentType?: string;
    downpaymentValue?: number;
    downpaymentPercentage?: number;
    enabled?: boolean;
    isPackage?: boolean;
    packageItems?: Array<{ serviceId: string; intervalDays: number }>;
    packagePriceOverride?: number | null;
  },
) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);
  const normalizedDownpayment = resolveServiceDownpayment(input);
  const normalizedEnabled = input.enabled === undefined ? undefined : Boolean(input.enabled);
  const normalizedIsPackage = input.isPackage === true;
  const normalizedPackageItems = Array.isArray(input.packageItems) ? input.packageItems : [];
  const normalizedPackagePriceOverride =
    input.packagePriceOverride === null || input.packagePriceOverride === undefined
      ? null
      : Number(input.packagePriceOverride);

  if (!serviceObjectId) {
    throw new Error("Invalid service ID.");
  }

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  if (!trimmedName) {
    throw new Error("Service name is required.");
  }

  if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
    throw new Error("Service price must be greater than 0.");
  }

  if (!normalizedIsPackage && (!Number.isInteger(normalizedDurationMinutes) || normalizedDurationMinutes <= 0 || normalizedDurationMinutes % 30 !== 0)) {
    throw new Error("Procedure length must be in 30-minute intervals.");
  }

  if (normalizedDownpayment.type === "flat" && normalizedDownpayment.value > normalizedPrice) {
    throw new Error("Flat downpayment cannot exceed the service price.");
  }

  if (
    normalizedPackagePriceOverride !== null &&
    (!Number.isFinite(normalizedPackagePriceOverride) || normalizedPackagePriceOverride <= 0)
  ) {
    throw new Error("Package price override must be greater than 0.");
  }

  const duplicate = await db.collection("services").findOne({
    _id: { $ne: serviceObjectId },
    branch_id: { $in: [branchObjectId, input.branchId] },
    deleted_at: { $exists: false },
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A service with this name already exists for the selected branch.");
  }

  const packageDetails = normalizedIsPackage
    ? await resolvePackageItems({
        db,
        branchObjectId,
        branchId: input.branchId,
        packageItems: normalizedPackageItems,
        currentServiceId: serviceObjectId,
      })
    : null;

  const finalPrice = normalizedIsPackage
    ? Number((normalizedPackagePriceOverride ?? packageDetails?.packageBasePrice ?? 0).toFixed(2))
    : normalizedPrice;

  if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
    throw new Error("Service price must be greater than 0.");
  }

  if (normalizedDownpayment.type === "flat" && normalizedDownpayment.value > finalPrice) {
    throw new Error("Flat downpayment cannot exceed the service price.");
  }

  const result = await db.collection("services").updateOne(
    {
      _id: serviceObjectId,
      branch_id: { $in: [branchObjectId, input.branchId] },
      deleted_at: { $exists: false },
    },
    {
      $set: {
        name: trimmedName,
        price: finalPrice,
        duration_minutes: normalizedIsPackage ? 30 : normalizedDurationMinutes,
        downpayment_type: normalizedDownpayment.type,
        downpayment_value: normalizedDownpayment.value,
        downpayment_percentage: normalizedDownpayment.type === "percent" ? normalizedDownpayment.value : null,
        is_package: normalizedIsPackage,
        package_items: packageDetails?.packageItems ?? [],
        package_base_price: packageDetails?.packageBasePrice ?? 0,
        price_override: normalizedIsPackage ? normalizedPackagePriceOverride !== null : false,
        ...(normalizedEnabled === undefined ? {} : { enabled: normalizedEnabled }),
      },
    },
  );

  return result.matchedCount > 0;
}

export async function setServiceEnabledForBranch(serviceId: string, branchId: string, enabled: boolean) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(branchId);

  if (!serviceObjectId) {
    throw new Error("Invalid service ID.");
  }

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const result = await db.collection("services").updateOne(
    {
      _id: serviceObjectId,
      branch_id: { $in: [branchObjectId, branchId] },
      deleted_at: { $exists: false },
    },
    {
      $set: { enabled: Boolean(enabled) },
    },
  );

  return result.matchedCount > 0;
}

export async function deleteServiceForBranch(serviceId: string, branchId: string, deletedBy?: string) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(branchId);

  if (!serviceObjectId) {
    throw new Error("Invalid service ID.");
  }

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const deletedByValue = deletedBy
    ? (asObjectId(deletedBy) ?? deletedBy)
    : null;

  const result = await db.collection("services").updateOne(
    {
      _id: serviceObjectId,
      branch_id: { $in: [branchObjectId, branchId] },
      deleted_at: { $exists: false },
    },
    {
      $set: {
        deleted_at: new Date(),
        ...(deletedByValue ? { deleted_by: deletedByValue } : {}),
      },
    },
  );

  return result.matchedCount > 0;
}

export async function dentistsByBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }
  const rows = await db
    .collection("users")
    .find(
      { role: "dentist", branch_id: branchObjectId, deleted_at: { $exists: false } },
      {
        projection: {
          name: 1,
          availability_closed_weekdays: 1,
          availability_closed_dates: 1,
          availability_open_dates: 1,
          availability_specific_overrides: 1,
          availability_opening_time: 1,
          availability_closing_time: 1,
        },
      },
    )
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name: string });
    const schedule = normalizeDentistSchedule(row as {
      availability_closed_weekdays?: unknown;
      availability_closed_dates?: unknown;
      availability_open_dates?: unknown;
      availability_specific_overrides?: unknown;
      availability_opening_time?: unknown;
      availability_closing_time?: unknown;
    });

    return {
      id: mapped.id,
      name: mapped.name,
      closedWeekdays: schedule.closedWeekdays,
      closedDates: schedule.closedDates,
      openDates: schedule.openDates,
      specificOverrides: schedule.specificOverrides,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
    };
  });
}

export async function allPatients() {
  const db = await getDb();
  const rows = await db
    .collection("users")
    .find(
      { role: "patient", deleted_at: { $exists: false } },
      { projection: { name: 1, email: 1, phone: 1 } },
    )
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => mapId(row as { _id: ObjectId; name: string; email: string; phone: string }));
}

export async function allDentists() {
  const db = await getDb();
  const rows = await db
    .collection("users")
    .find(
      { role: "dentist", deleted_at: { $exists: false } },
      {
        projection: {
          name: 1,
          branch_id: 1,
          availability_closed_weekdays: 1,
          availability_closed_dates: 1,
          availability_open_dates: 1,
          availability_specific_overrides: 1,
          availability_opening_time: 1,
          availability_closing_time: 1,
        },
      },
    )
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name: string; branch_id?: ObjectId | null });
    const schedule = normalizeDentistSchedule(row as {
      availability_closed_weekdays?: unknown;
      availability_closed_dates?: unknown;
      availability_open_dates?: unknown;
      availability_specific_overrides?: unknown;
      availability_opening_time?: unknown;
      availability_closing_time?: unknown;
    });

    return {
      id: mapped.id,
      name: mapped.name,
      branch_id: objectIdOrNull((row as { branch_id?: ObjectId | null }).branch_id ?? null),
      closedWeekdays: schedule.closedWeekdays,
      closedDates: schedule.closedDates,
      openDates: schedule.openDates,
      specificOverrides: schedule.specificOverrides,
      openingTime: schedule.openingTime,
      closingTime: schedule.closingTime,
    };
  });
}

export async function usersForBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const rows = await db
    .collection("users")
    .find(
      { branch_id: { $in: [branchObjectId, branchId] }, deleted_at: { $exists: false } },
      { projection: { name: 1, email: 1, role: 1, phone: 1, branch_id: 1, disabled: 1 } },
    )
    .sort({ name: 1 })
    .toArray();

  return rows.map((row) => {
    const mapped = mapId(
      row as {
        _id: ObjectId;
        name?: string;
        email?: string;
        role?: Role;
        phone?: string;
        branch_id?: ObjectId | null;
        disabled?: boolean;
      },
    );
    return {
      id: mapped.id,
      name: String((row as { name?: string }).name ?? ""),
      email: String((row as { email?: string }).email ?? ""),
      role: String((row as { role?: string }).role ?? "patient") as Role,
      phone: String((row as { phone?: string }).phone ?? ""),
      branchId: objectIdOrNull((row as { branch_id?: ObjectId | null }).branch_id ?? null),
      disabled: (row as { disabled?: boolean }).disabled === true,
    };
  });
}

export async function patientsForBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const rows = await db
    .collection("users")
    .find(
      {
        role: "patient",
        branch_id: { $in: [branchObjectId, branchId] },
        deleted_at: { $exists: false },
      },
      { projection: { name: 1, email: 1, phone: 1 } },
    )
    .sort({ name: 1 })
    .toArray();

  return rows.map((row) => ({
    id: (row as { _id: ObjectId })._id.toHexString(),
    name: String((row as { name?: string }).name ?? ""),
    email: String((row as { email?: string }).email ?? ""),
    phone: String((row as { phone?: string }).phone ?? ""),
  }));
}

export async function createAppointment(input: {
  patientId: string;
  dentistId: string;
  branchId: string;
  serviceId: string;
  date: string;
  patientDetails: {
    name: string;
    relationship: string;
    notes: string;
  };
}) {
  const db = await getDb();
  const patientId = asObjectId(input.patientId);
  const dentistId = asObjectId(input.dentistId);
  const branchId = asObjectId(input.branchId);
  const selectedServiceId = asObjectId(input.serviceId);

  if (!patientId || !dentistId || !branchId || !selectedServiceId) {
    throw new Error("Invalid identifiers supplied.");
  }

  await forfeitExpiredUnpaidAppointmentHolds();

  const branchSchedule = await getBranchScheduleByObjectId(db, branchId);
  const dentistSchedule = await getDentistScheduleByObjectId(db, dentistId);

  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.date)) {
    throw new Error("Invalid appointment date format.");
  }

  const dentistExistsInBranch = await db.collection("users").countDocuments(
    {
      _id: dentistId,
      role: "dentist",
      branch_id: branchId,
      deleted_at: { $exists: false },
    },
    { limit: 1 },
  );

  if (dentistExistsInBranch === 0) {
    throw new Error("Selected dentist is not assigned to this branch.");
  }

  const createSingle = async (serviceId: ObjectId, date: string, packageMeta?: {
    groupId: ObjectId;
    packageServiceId: ObjectId;
    sequenceNumber: number;
    totalSessions: number;
    intervalDays: number;
  }) => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) {
      throw new Error("Invalid appointment date format.");
    }

    const slotDate = date.slice(0, 10);
    const parsedSlotDate = parseDateOnly(slotDate);
    if (!parsedSlotDate) {
      throw new Error("Invalid appointment date.");
    }

    const allowedSlots = buildConstrainedTimeSlots(slotDate, [branchSchedule, dentistSchedule]);
    if (!allowedSlots.includes(date)) {
      throw new Error("Selected time is outside clinic or dentist availability.");
    }

    if (new Date(date).getTime() <= Date.now()) {
      throw new Error("Please select a future time slot.");
    }

    const serviceDoc = await db.collection("services").findOne(
      { _id: serviceId, branch_id: branchId, enabled: { $ne: false } },
      { projection: { duration_minutes: 1, enabled: 1 } },
    );

    if (!serviceDoc) {
      throw new Error("Selected service is not available in this branch.");
    }

    const serviceDurationMinutes = Number((serviceDoc as { duration_minutes?: number }).duration_minutes ?? 30);
    if (!Number.isInteger(serviceDurationMinutes) || serviceDurationMinutes <= 0 || serviceDurationMinutes % 30 !== 0) {
      throw new Error("Selected service has an invalid duration.");
    }

    const startSlotsForAppointment = expandOccupiedSlots(date, serviceDurationMinutes);
    if (!startSlotsForAppointment.every((slot) => allowedSlots.includes(slot))) {
      throw new Error("Selected time range is outside clinic or dentist availability.");
    }

    const dayAppointments = await db
      .collection("appointments")
      .aggregate([
        {
          $match: {
            dentist_id: dentistId,
            permanently_deleted: { $ne: true },
            status: { $ne: "cancelled" },
            appointment_date: {
              $gte: `${slotDate}T00:00`,
              $lte: `${slotDate}T23:59`,
            },
          },
        },
        {
          $lookup: {
            from: "services",
            localField: "service_id",
            foreignField: "_id",
            as: "service_doc",
          },
        },
        { $unwind: { path: "$service_doc", preserveNullAndEmptyArrays: true } },
        { $project: { appointment_date: 1, duration_minutes: "$service_doc.duration_minutes" } },
      ])
      .toArray();

    const occupied = new Set<string>();
    for (const row of dayAppointments) {
      const currentDate = String((row as { appointment_date?: string }).appointment_date ?? "").slice(0, 16);
      if (!currentDate) {
        continue;
      }
      const duration = Number((row as { duration_minutes?: number }).duration_minutes ?? 30);
      for (const slot of expandOccupiedSlots(currentDate, Number.isFinite(duration) ? duration : 30)) {
        occupied.add(slot);
      }
    }

    if (startSlotsForAppointment.some((slot) => occupied.has(slot))) {
      throw new Error("This slot is already taken.");
    }

    const createdAt = new Date();
    const holdExpiresAt = new Date(createdAt.getTime() + BOOKING_HOLD_MS);

    const result = await db.collection("appointments").insertOne({
      patient_id: patientId,
      dentist_id: dentistId,
      branch_id: branchId,
      service_id: serviceId,
      appointment_date: date,
      status: "pending",
      created_at: createdAt.toISOString(),
      booking_hold_expires_at: holdExpiresAt.toISOString(),
      booking_hold_minutes: BOOKING_HOLD_MINUTES,
      booking_for_name: input.patientDetails.name,
      booking_for_relationship: input.patientDetails.relationship,
      booking_for_notes: input.patientDetails.notes,
      ...(packageMeta
        ? {
            package_booking_group_id: packageMeta.groupId,
            package_source_service_id: packageMeta.packageServiceId,
            package_sequence_number: packageMeta.sequenceNumber,
            package_total_sessions: packageMeta.totalSessions,
            package_interval_days: packageMeta.intervalDays,
          }
        : {}),
    });

    return result.insertedId.toHexString();
  };

  const selectedService = await db.collection("services").findOne(
    { _id: selectedServiceId, branch_id: branchId, enabled: { $ne: false } },
    { projection: { is_package: 1, package_items: 1 } },
  );

  if (!selectedService) {
    throw new Error("Selected service is not available in this branch.");
  }

  if ((selectedService as { is_package?: boolean }).is_package !== true) {
    return createSingle(selectedServiceId, input.date);
  }

  const packageItemsRaw = (selectedService as {
    package_items?: Array<{ service_id?: ObjectId | string; interval_days?: number }>;
  }).package_items;

  const packageItems = Array.isArray(packageItemsRaw)
    ? packageItemsRaw
        .map((item) => {
          const serviceId = item?.service_id instanceof ObjectId
            ? item.service_id
            : typeof item?.service_id === "string" && ObjectId.isValid(item.service_id)
              ? new ObjectId(item.service_id)
              : null;
          const intervalDays = Number(item?.interval_days ?? 0);
          if (!serviceId || !Number.isInteger(intervalDays) || intervalDays < 0 || intervalDays > 365) {
            return null;
          }
          return { serviceId, intervalDays };
        })
        .filter((item): item is { serviceId: ObjectId; intervalDays: number } => Boolean(item))
    : [];

  if (packageItems.length === 0) {
    throw new Error("Package has no valid services configured.");
  }

  const serviceIds = Array.from(new Set(packageItems.map((item) => item.serviceId.toHexString()))).map((id) => new ObjectId(id));
  const validServicesCount = await db.collection("services").countDocuments(
    {
      _id: { $in: serviceIds },
      branch_id: branchId,
      enabled: { $ne: false },
      deleted_at: { $exists: false },
      permanently_deleted: { $ne: true },
      is_package: { $ne: true },
    },
    { limit: serviceIds.length },
  );

  if (validServicesCount !== serviceIds.length) {
    throw new Error("Package includes unavailable services.");
  }

  const groupId = new ObjectId();
  const createdIds: string[] = [];

  try {
    for (let index = 0; index < packageItems.length; index += 1) {
      const item = packageItems[index];
      const baseScheduledDate = shiftSlotByDays(input.date, item.intervalDays);
      if (!baseScheduledDate) {
        throw new Error("Invalid appointment date format.");
      }

      const scheduledDate = shiftToNextAllowedBookingDayForSchedules(baseScheduledDate, [branchSchedule, dentistSchedule]);
      if (!scheduledDate) {
        throw new Error("Unable to schedule package sessions within available clinic and dentist schedule.");
      }

      const id = await createSingle(item.serviceId, scheduledDate, {
        groupId,
        packageServiceId: selectedServiceId,
        sequenceNumber: index + 1,
        totalSessions: packageItems.length,
        intervalDays: item.intervalDays,
      });
      createdIds.push(id);
    }
  } catch (error) {
    if (createdIds.length > 0) {
      const rollbackIds = createdIds
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));
      if (rollbackIds.length > 0) {
        await db.collection("appointments").deleteMany({ _id: { $in: rollbackIds } });
      }
    }
    throw error;
  }

  return createdIds[0];
}

export async function availableSlotsForDentistByDate(input: {
  dentistId: string;
  branchId: string;
  serviceId: string;
  date: string;
}) {
  const db = await getDb();
  const dentistId = asObjectId(input.dentistId);
  const branchId = asObjectId(input.branchId);
  const serviceId = asObjectId(input.serviceId);

  if (!dentistId || !branchId || !serviceId) {
    return [];
  }

  await forfeitExpiredUnpaidAppointmentHolds();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return [];
  }

  const dentistExistsInBranch = await db.collection("users").countDocuments(
    {
      _id: dentistId,
      role: "dentist",
      branch_id: branchId,
      deleted_at: { $exists: false },
    },
    { limit: 1 },
  );

  if (dentistExistsInBranch === 0) {
    return [];
  }

  const branchSchedule = await getBranchScheduleByObjectId(db, branchId);
  const dentistSchedule = await getDentistScheduleByObjectId(db, dentistId);

  const serviceDoc = await db.collection("services").findOne(
    { _id: serviceId, branch_id: branchId, enabled: { $ne: false } },
    { projection: { duration_minutes: 1, enabled: 1 } },
  );

  if (!serviceDoc) {
    return [];
  }

  const serviceDurationMinutes = Number((serviceDoc as { duration_minutes?: number }).duration_minutes ?? 30);
  if (!Number.isInteger(serviceDurationMinutes) || serviceDurationMinutes <= 0 || serviceDurationMinutes % 30 !== 0) {
    return [];
  }

  const allSlots = buildConstrainedTimeSlots(input.date, [branchSchedule, dentistSchedule]);
  const allSlotsSet = new Set(allSlots);
  const bookedRows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          dentist_id: dentistId,
          permanently_deleted: { $ne: true },
          status: { $ne: "cancelled" },
          appointment_date: {
            $gte: `${input.date}T00:00`,
            $lte: `${input.date}T23:59`,
          },
        },
      },
      {
        $lookup: {
          from: "services",
          localField: "service_id",
          foreignField: "_id",
          as: "service_doc",
        },
      },
      { $unwind: { path: "$service_doc", preserveNullAndEmptyArrays: true } },
      { $project: { appointment_date: 1, duration_minutes: "$service_doc.duration_minutes" } },
    ])
    .toArray();

  const occupiedSet = new Set<string>();
  for (const row of bookedRows) {
    const appointmentDate = String((row as { appointment_date?: string }).appointment_date ?? "").slice(0, 16);
    if (!appointmentDate) {
      continue;
    }
    const duration = Number((row as { duration_minutes?: number }).duration_minutes ?? 30);
    for (const slot of expandOccupiedSlots(appointmentDate, Number.isFinite(duration) ? duration : 30)) {
      occupiedSet.add(slot);
    }
  }

  const now = new Date();
  return allSlots.map((slot) => {
    const isBookedStart = occupiedSet.has(slot);
    const hasEnoughClinicBlocks = hasContiguousSlots(slot, serviceDurationMinutes, allSlotsSet);
    const overlapsWithExisting =
      hasEnoughClinicBlocks &&
      !expandOccupiedSlots(slot, serviceDurationMinutes).every((slotPart) => !occupiedSet.has(slotPart));
    const slotEnd = addMinutes(slot, serviceDurationMinutes);
    const isFutureRange = new Date(slot).getTime() > now.getTime() && new Date(slotEnd).getTime() > now.getTime();

    if (isBookedStart) {
      return { slot, status: "booked" as const };
    }

    if (!hasEnoughClinicBlocks || overlapsWithExisting) {
      return { slot, status: "overlap" as const };
    }

    if (!isFutureRange) {
      return { slot, status: "unavailable" as const };
    }

    return { slot, status: "available" as const };
  });
}

export {
  getBranchScheduleByObjectId,
  getDentistScheduleByObjectId,
  buildConstrainedTimeSlots,
  buildClinicTimeSlots,
  expandOccupiedSlots,
  hasContiguousSlots,
  parseDateOnly,
  addMinutes,
};

export async function appointmentsForPatient(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return [];
  }

  await forfeitExpiredUnpaidAppointmentHolds({ patientId });

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { patient_id: patientObjectId, permanently_deleted: { $ne: true } } },
      { $match: { forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON } } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      { $unwind: { path: "$dentist_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const appointment = row as {
      _id: ObjectId;
      appointment_date?: string;
      created_at?: string;
      status?: AppointmentStatus;
      dentist_note?: string;
      patient_id?: ObjectId;
      dentist_id?: ObjectId;
      branch_id?: ObjectId;
      service_id?: ObjectId;
      dentist_user?: { name?: string };
      branch_doc?: { name?: string };
      service_doc?: Array<{
        name?: string;
        price?: number;
        is_package?: boolean;
        package_items?: Array<{ service_id?: ObjectId | string; interval_days?: number }>;
        package_base_price?: number;
      }>;
      payment_docs?: Array<{
        amount?: number;
        status?: string;
        provider?: string;
        discount_type?: string;
        discount_value?: number;
        discount_reason?: string;
        discount_amount?: number;
        created_at?: string;
        updated_at?: string;
      }>;
      payment_status_override?: string;
      booking_hold_expires_at?: string;
      forfeited_reason?: string;
    };

    const activeDiscount = resolveActiveDiscountFromPayments(appointment.payment_docs);

    const pricing = resolveAppointmentPricing({
      servicePrice: toNumber(appointment.service_doc?.[0]?.price),
      discountType: activeDiscount?.type,
      discountValue: activeDiscount?.value,
      discountAmount: activeDiscount?.amount,
      discountReason: activeDiscount?.reason,
    });
    const paidAmount = (appointment.payment_docs ?? []).reduce((sum, row) => {
      const status = String(row.status ?? "").toLowerCase();
      const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
      return isPaidStatus ? sum + toNumber(row.amount) : sum;
    }, 0);
    const outstandingAmount = Math.max(0, Number((pricing.effectiveServicePrice - paidAmount).toFixed(2)));

    const derivedPaymentStatus = (() => {
      if (outstandingAmount <= 0 && pricing.effectiveServicePrice > 0) {
        return "paid";
      }
      if (paidAmount > 0) {
        return "partial";
      }
      return "unpaid";
    })();

    const paymentStatusOverride =
      appointment.payment_status_override === "unpaid" ||
      appointment.payment_status_override === "partial" ||
      appointment.payment_status_override === "paid"
        ? appointment.payment_status_override
        : null;

    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      created_at: resolveAppointmentCreatedAt({ created_at: appointment.created_at, _id: appointment._id }).toISOString(),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      service_id: objectIdOrNull(appointment.service_id),
      dentist_note: String(appointment.dentist_note ?? ""),
      dentist: appointment.dentist_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
      service_name: appointment.service_doc?.[0]?.name ?? null,
      service_is_package: appointment.service_doc?.[0]?.is_package === true,
      service_package_base_price: toNumber(appointment.service_doc?.[0]?.package_base_price ?? 0),
      service_package_items: Array.isArray(appointment.service_doc?.[0]?.package_items)
        ? appointment.service_doc?.[0]?.package_items
            .map((item) => {
              const serviceId = objectIdOrNull(item?.service_id);
              const intervalDays = Number(item?.interval_days ?? 0);
              if (!serviceId || !Number.isInteger(intervalDays) || intervalDays < 0) {
                return null;
              }
              return { serviceId, intervalDays };
            })
            .filter((item): item is { serviceId: string; intervalDays: number } => Boolean(item))
        : [],
      service_price: pricing.effectiveServicePrice,
      original_service_price: pricing.servicePrice,
      discount_type: pricing.discountType,
      discount_value: pricing.discountValue,
      discount_reason: pricing.discountReason,
      discount_amount: pricing.discountAmount,
      paid_amount: Number(paidAmount.toFixed(2)),
      outstanding_amount: outstandingAmount,
      payment_status: (paymentStatusOverride ?? derivedPaymentStatus) as "unpaid" | "partial" | "paid",
      payment_status_overridden: Boolean(paymentStatusOverride),
      booking_hold_expires_at: String(appointment.booking_hold_expires_at ?? ""),
      forfeited_reason: String(appointment.forfeited_reason ?? ""),
    };
  });
}

export async function appointmentsForDentist(dentistId: string) {
  const db = await getDb();
  const dentistObjectId = asObjectId(dentistId);
  if (!dentistObjectId) {
    return [];
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { dentist_id: dentistObjectId, permanently_deleted: { $ne: true } } },
      { $match: { forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON } } },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $unwind: { path: "$patient_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const appointment = row as {
      _id: ObjectId;
      appointment_date?: string;
      created_at?: string;
      status?: AppointmentStatus;
      patient_id?: ObjectId;
      dentist_id?: ObjectId;
      branch_id?: ObjectId;
      booking_for_name?: string;
      dentist_note?: string;
      patient_user?: { name?: string };
      branch_doc?: { name?: string };
    };
    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      created_at: resolveAppointmentCreatedAt({ created_at: appointment.created_at, _id: appointment._id }).toISOString(),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      booking_for_name: String(appointment.booking_for_name ?? ""),
      dentist_note: String(appointment.dentist_note ?? ""),
      patient: appointment.patient_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
    };
  });
}

export async function updateAppointmentDentistNote(id: string, dentistNote: string) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return;
  }

  await db.collection("appointments").updateOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    { $set: { dentist_note: dentistNote } },
  );
}

export async function appointmentsForBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          branch_id: branchObjectId,
          permanently_deleted: { $ne: true },
          forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
        },
      },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      { $unwind: { path: "$patient_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$dentist_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const appointment = row as {
      _id: ObjectId;
      appointment_date?: string;
      created_at?: string;
      status?: AppointmentStatus;
      patient_id?: ObjectId;
      dentist_id?: ObjectId;
      branch_id?: ObjectId;
      service_id?: ObjectId;
      booking_for_name?: string;
      dentist_note?: string;
      patient_user?: { name?: string };
      dentist_user?: { name?: string };
      branch_doc?: { name?: string };
      service_doc?: Array<{ name?: string; price?: number }>;
      payment_docs?: Array<{
        amount?: number;
        status?: string;
        provider?: string;
        discount_type?: string;
        discount_value?: number;
        discount_reason?: string;
        discount_amount?: number;
        created_at?: string;
        updated_at?: string;
      }>;
      payment_status_override?: string;
    };

    const activeDiscount = resolveActiveDiscountFromPayments(appointment.payment_docs);

    const pricing = resolveAppointmentPricing({
      servicePrice: toNumber(appointment.service_doc?.[0]?.price),
      discountType: activeDiscount?.type,
      discountValue: activeDiscount?.value,
      discountAmount: activeDiscount?.amount,
      discountReason: activeDiscount?.reason,
    });
    const paidAmount = (appointment.payment_docs ?? []).reduce((sum, row) => {
      const status = String(row.status ?? "").toLowerCase();
      const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
      return isPaidStatus ? sum + toNumber(row.amount) : sum;
    }, 0);
    const outstandingAmount = Math.max(0, Number((pricing.effectiveServicePrice - paidAmount).toFixed(2)));

    const derivedPaymentStatus = (() => {
      if (outstandingAmount <= 0 && pricing.effectiveServicePrice > 0) {
        return "paid";
      }
      if (paidAmount > 0) {
        return "partial";
      }
      return "unpaid";
    })();

    const paymentStatusOverride =
      appointment.payment_status_override === "unpaid" ||
      appointment.payment_status_override === "partial" ||
      appointment.payment_status_override === "paid"
        ? appointment.payment_status_override
        : null;

    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      created_at: resolveAppointmentCreatedAt({ created_at: appointment.created_at, _id: appointment._id }).toISOString(),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      service_id: objectIdOrNull(appointment.service_id),
      booking_for_name: String(appointment.booking_for_name ?? ""),
      dentist_note: String(appointment.dentist_note ?? ""),
      patient: appointment.patient_user?.name ?? null,
      dentist: appointment.dentist_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
      service_name: appointment.service_doc?.[0]?.name ?? null,
      service_price: pricing.effectiveServicePrice,
      original_service_price: pricing.servicePrice,
      discount_type: pricing.discountType,
      discount_value: pricing.discountValue,
      discount_reason: pricing.discountReason,
      discount_amount: pricing.discountAmount,
      paid_amount: Number(paidAmount.toFixed(2)),
      outstanding_amount: outstandingAmount,
      payment_status: (paymentStatusOverride ?? derivedPaymentStatus) as "unpaid" | "partial" | "paid",
      payment_status_overridden: Boolean(paymentStatusOverride),
    };
  });
}

export async function appointmentBelongsToDentist(appointmentId: string, dentistId: string) {
  const db = await getDb();
  const appointmentObjectId = asObjectId(appointmentId);
  const dentistObjectId = asObjectId(dentistId);
  if (!appointmentObjectId || !dentistObjectId) {
    return false;
  }

  const count = await db.collection("appointments").countDocuments(
    {
      _id: appointmentObjectId,
      dentist_id: dentistObjectId,
      permanently_deleted: { $ne: true },
      forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
    },
    { limit: 1 },
  );

  return count > 0;
}

export async function appointmentBelongsToBranch(appointmentId: string, branchId: string) {
  const db = await getDb();
  const appointmentObjectId = asObjectId(appointmentId);
  const branchObjectId = asObjectId(branchId);
  if (!appointmentObjectId || !branchObjectId) {
    return false;
  }

  const count = await db.collection("appointments").countDocuments(
    {
      _id: appointmentObjectId,
      branch_id: branchObjectId,
      permanently_deleted: { $ne: true },
      forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
    },
    { limit: 1 },
  );

  return count > 0;
}

export async function appointmentsAll() {
  const db = await getDb();
  const rows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          permanently_deleted: { $ne: true },
          forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
        },
      },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      { $unwind: { path: "$patient_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$dentist_user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$branch_doc", preserveNullAndEmptyArrays: true } },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const appointment = row as {
      _id: ObjectId;
      appointment_date?: string;
      created_at?: string;
      status?: AppointmentStatus;
      patient_id?: ObjectId;
      dentist_id?: ObjectId;
      branch_id?: ObjectId;
      service_id?: ObjectId;
      patient_user?: { name?: string };
      dentist_user?: { name?: string };
      branch_doc?: { name?: string };
      service_doc?: Array<{ name?: string; price?: number }>;
      payment_docs?: Array<{
        amount?: number;
        status?: string;
        provider?: string;
        discount_type?: string;
        discount_value?: number;
        discount_reason?: string;
        discount_amount?: number;
        created_at?: string;
        updated_at?: string;
      }>;
      payment_status_override?: string;
    };

    const activeDiscount = resolveActiveDiscountFromPayments(appointment.payment_docs);

    const pricing = resolveAppointmentPricing({
      servicePrice: toNumber(appointment.service_doc?.[0]?.price),
      discountType: activeDiscount?.type,
      discountValue: activeDiscount?.value,
      discountAmount: activeDiscount?.amount,
      discountReason: activeDiscount?.reason,
    });
    const paidAmount = (appointment.payment_docs ?? []).reduce((sum, row) => {
      const status = String(row.status ?? "").toLowerCase();
      const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
      return isPaidStatus ? sum + toNumber(row.amount) : sum;
    }, 0);
    const outstandingAmount = Math.max(0, Number((pricing.effectiveServicePrice - paidAmount).toFixed(2)));

    const derivedPaymentStatus = (() => {
      if (outstandingAmount <= 0 && pricing.effectiveServicePrice > 0) {
        return "paid";
      }
      if (paidAmount > 0) {
        return "partial";
      }
      return "unpaid";
    })();

    const paymentStatusOverride =
      appointment.payment_status_override === "unpaid" ||
      appointment.payment_status_override === "partial" ||
      appointment.payment_status_override === "paid"
        ? appointment.payment_status_override
        : null;

    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      created_at: resolveAppointmentCreatedAt({ created_at: appointment.created_at, _id: appointment._id }).toISOString(),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      service_id: objectIdOrNull(appointment.service_id),
      patient: appointment.patient_user?.name ?? null,
      dentist: appointment.dentist_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
      service_name: appointment.service_doc?.[0]?.name ?? null,
      service_price: pricing.effectiveServicePrice,
      original_service_price: pricing.servicePrice,
      discount_type: pricing.discountType,
      discount_value: pricing.discountValue,
      discount_reason: pricing.discountReason,
      discount_amount: pricing.discountAmount,
      paid_amount: Number(paidAmount.toFixed(2)),
      outstanding_amount: outstandingAmount,
      payment_status: (paymentStatusOverride ?? derivedPaymentStatus) as "unpaid" | "partial" | "paid",
      payment_status_overridden: Boolean(paymentStatusOverride),
    };
  });
}

export async function updateAppointmentStatus(id: string, status: AppointmentStatus) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return;
  }
  await db.collection("appointments").updateOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    { $set: { status } },
  );
}

export async function updateAppointmentPaymentStatus(
  id: string,
  paymentStatus: "unpaid" | "partial" | "paid",
) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return;
  }

  await db.collection("appointments").updateOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    { $set: { payment_status_override: paymentStatus } },
  );
}

export async function settleAppointmentOutstandingOnsite(
  id: string,
  input?: {
    receivedBy?: string;
    note?: string;
    discount?: { type: "percent" | "flat" | null; value: number; reason: string } | null;
  },
) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return { ok: false as const, error: "Invalid appointment ID." };
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    {
      projection: {
        service_id: 1,
        patient_id: 1,
      },
    },
  );
  if (!appointment || !(appointment.service_id instanceof ObjectId) || !(appointment.patient_id instanceof ObjectId)) {
    return { ok: false as const, error: "Appointment not found." };
  }

  const [service, paymentRows] = await Promise.all([
    db.collection("services").findOne(
      { _id: appointment.service_id },
      { projection: { price: 1 } },
    ),
    db.collection("payments").find(
      { appointment_id: appointmentId },
      {
        projection: {
          amount: 1,
          status: 1,
          provider: 1,
          discount_type: 1,
          discount_value: 1,
          discount_reason: 1,
          discount_amount: 1,
          created_at: 1,
          updated_at: 1,
        },
      },
    ).toArray(),
  ]);

  const activeDiscount = resolveActiveDiscountFromPayments(
    paymentRows as Array<{
      discount_type?: unknown;
      discount_value?: unknown;
      discount_amount?: unknown;
      discount_reason?: unknown;
      provider?: unknown;
      created_at?: unknown;
      updated_at?: unknown;
    }>,
  );

  const incomingDiscount = (() => {
    const value = input?.discount;
    if (!value || !value.type) {
      return null;
    }
    const normalizedValue = Math.max(0, toNumber(value.value));
    if (normalizedValue <= 0) {
      return null;
    }
    return {
      type: value.type,
      value: normalizedValue,
      reason: String(value.reason ?? "").trim(),
    };
  })();

  const pricing = resolveAppointmentPricing({
    servicePrice: toNumber(service?.price),
    discountType: incomingDiscount?.type ?? activeDiscount?.type,
    discountValue: incomingDiscount?.value ?? activeDiscount?.value,
    discountAmount: incomingDiscount ? undefined : activeDiscount?.amount,
    discountReason: incomingDiscount?.reason ?? activeDiscount?.reason,
  });

  const paidAmount = paymentRows.reduce((sum, row) => {
    const status = String(row.status ?? "").toLowerCase();
    const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
    return isPaidStatus ? sum + toNumber(row.amount) : sum;
  }, 0);

  const outstandingAmount = Number(Math.max(0, pricing.effectiveServicePrice - paidAmount).toFixed(2));
  if (outstandingAmount <= 0) {
    return { ok: false as const, error: "No outstanding balance to settle." };
  }

  const now = new Date().toISOString();
  const paymentDoc: {
    appointment_id: ObjectId;
    patient_id: ObjectId;
    amount: number;
    status: string;
    provider: string;
    provider_reference: string;
    created_at: string;
    paid_at: string;
    note?: string;
    received_by?: ObjectId | string;
    discount_type?: "percent" | "flat";
    discount_value?: number;
    discount_reason?: string;
    discount_amount?: number;
  } = {
    appointment_id: appointmentId,
    patient_id: appointment.patient_id,
    amount: outstandingAmount,
    status: "paid",
    provider: "onsite",
    provider_reference: `ONSITE-${appointmentId.toHexString().slice(-6)}-${Date.now()}`,
    created_at: now,
    paid_at: now,
  };

  const normalizedNote = String(input?.note ?? "").trim();
  if (normalizedNote) {
    paymentDoc.note = normalizedNote;
  }

  const receivedBy = String(input?.receivedBy ?? "").trim();
  if (receivedBy) {
    paymentDoc.received_by = ObjectId.isValid(receivedBy) ? new ObjectId(receivedBy) : receivedBy;
  }

  if (pricing.discountType && pricing.discountAmount > 0) {
    paymentDoc.discount_type = pricing.discountType;
    paymentDoc.discount_value = pricing.discountValue;
    paymentDoc.discount_reason = pricing.discountReason;
    paymentDoc.discount_amount = pricing.discountAmount;
  }

  // Keep discount as part of the payment record itself and remove standalone marker entries.
  await db.collection("payments").deleteMany({ appointment_id: appointmentId, provider: "discount" });

  const created = await db.collection("payments").insertOne(paymentDoc);
  await db.collection("appointments").updateOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    {
      $set: {
        status: "completed",
        payment_status_override: "paid",
      },
    },
  );

  return {
    ok: true as const,
    paymentId: created.insertedId.toHexString(),
    settledAmount: outstandingAmount,
  };
}

export async function updateAppointmentBillingDiscount(
  id: string,
  discount: { type: "percent" | "flat" | null; value: number; reason: string },
) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return;
  }

  const appointment = await db.collection("appointments").findOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    { projection: { service_id: 1 } },
  );
  if (!appointment || !(appointment.service_id instanceof ObjectId)) {
    return;
  }

  if (!discount.type || discount.value <= 0) {
    await db.collection("payments").deleteMany({ appointment_id: appointmentId, provider: "discount" });
    return;
  }

  const service = await db.collection("services").findOne(
    { _id: appointment.service_id },
    { projection: { price: 1 } },
  );
  const servicePrice = Math.max(0, toNumber(service?.price));

  const normalizedType = discount.type;
  const normalizedReason = discount.reason.trim();
  let normalizedValue = Math.max(0, toNumber(discount.value));
  let discountAmount = 0;

  if (normalizedType === "percent") {
    normalizedValue = Math.min(100, normalizedValue);
    discountAmount = servicePrice * (normalizedValue / 100);
  } else {
    discountAmount = Math.min(servicePrice, normalizedValue);
    normalizedValue = discountAmount;
  }

  const roundedDiscountAmount = Number(discountAmount.toFixed(2));
  if (roundedDiscountAmount <= 0) {
    await db.collection("payments").deleteMany({ appointment_id: appointmentId, provider: "discount" });
    return;
  }

  const now = new Date().toISOString();
  await db.collection("payments").deleteMany({ appointment_id: appointmentId, provider: "discount" });
  await db.collection("payments").insertOne({
    appointment_id: appointmentId,
    amount: 0,
    status: "applied",
    provider: "discount",
    provider_reference: `DISCOUNT-${appointmentId.toHexString().slice(-6)}-${Date.now()}`,
    discount_type: normalizedType,
    discount_value: Number(normalizedValue.toFixed(2)),
    discount_reason: normalizedReason,
    discount_amount: roundedDiscountAmount,
    created_at: now,
    updated_at: now,
  });
}

export async function assignDentistToAppointment(id: string, dentistId: string) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  const dentistObjectId = asObjectId(dentistId);
  if (!appointmentId || !dentistObjectId) {
    return;
  }
  await db.collection("appointments").updateOne(
    { _id: appointmentId, permanently_deleted: { $ne: true } },
    { $set: { dentist_id: dentistObjectId } },
  );
}

export async function countUpcoming(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return 0;
  }
  return db
    .collection("appointments")
    .countDocuments({
      patient_id: patientObjectId,
      status: { $in: ["pending", "confirmed"] },
      permanently_deleted: { $ne: true },
      forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
    });
}

export async function countCompleted(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return 0;
  }
  return db.collection("appointments").countDocuments({
    patient_id: patientObjectId,
    status: "completed",
    permanently_deleted: { $ne: true },
    forfeited_reason: { $ne: FORFEITED_TIMEOUT_REASON },
  });
}

export async function patientBalance(patientId: string) {
  const appointments = await appointmentsForPatient(patientId);
  return Number(
    appointments
      .reduce((sum, row) => sum + Math.max(0, toNumber(row.outstanding_amount)), 0)
      .toFixed(2),
  );
}

export async function payableAppointmentsForPatient(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return [];
  }

  await forfeitExpiredUnpaidAppointmentHolds({ patientId });

  const rows = await db
    .collection("appointments")
    .aggregate([
      {
        $match: {
          patient_id: patientObjectId,
          permanently_deleted: { $ne: true },
          status: { $ne: "cancelled" },
        },
      },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      {
        $project: {
          appointment_date: 1,
          booking_hold_expires_at: 1,
          status: 1,
          service_name: { $ifNull: [{ $first: "$service_doc.name" }, "Dental Service"] },
          service_price: { $ifNull: [{ $first: "$service_doc.price" }, 0] },
          downpayment_type: { $ifNull: [{ $first: "$service_doc.downpayment_type" }, "percent"] },
          downpayment_value: { $ifNull: [{ $first: "$service_doc.downpayment_value" }, 50] },
          downpayment_percentage: { $ifNull: [{ $first: "$service_doc.downpayment_percentage" }, 50] },
          payment_docs: 1,
        },
      },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const appointment = row as {
      _id: ObjectId;
      appointment_date?: string;
      booking_hold_expires_at?: string;
      status?: AppointmentStatus;
      service_name?: string;
      service_price?: number;
      downpayment_type?: string;
      downpayment_value?: number;
      downpayment_percentage?: number;
      payment_docs?: Array<{
        amount?: number;
        status?: string;
        provider?: string;
        discount_type?: string;
        discount_value?: number;
        discount_reason?: string;
        discount_amount?: number;
        created_at?: string;
        updated_at?: string;
      }>;
    };

    const activeDiscount = resolveActiveDiscountFromPayments(appointment.payment_docs);

    const pricing = resolveAppointmentPricing({
      servicePrice: toNumber(appointment.service_price),
      discountType: activeDiscount?.type,
      discountValue: activeDiscount?.value,
      discountAmount: activeDiscount?.amount,
      discountReason: activeDiscount?.reason,
    });

    const paidAmount = (appointment.payment_docs ?? []).reduce((sum, row) => {
      const status = String(row.status ?? "").toLowerCase();
      const isPaidStatus = !status || ["paid", "completed", "success", "succeeded"].includes(status);
      return isPaidStatus ? sum + toNumber(row.amount) : sum;
    }, 0);
    const downpayment = resolveServiceDownpayment({
      downpaymentType: appointment.downpayment_type,
      downpaymentValue: appointment.downpayment_value,
      downpaymentPercentage: appointment.downpayment_percentage,
    });
    const requiredDownpayment = calculateRequiredDownpayment(pricing.effectiveServicePrice, downpayment);
    const outstandingAmount = Number(Math.max(0, pricing.effectiveServicePrice - paidAmount).toFixed(2));
    const amountStillDue = Number(Math.max(0, requiredDownpayment - paidAmount).toFixed(2));

    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      booking_hold_expires_at: String(appointment.booking_hold_expires_at ?? ""),
      status: String(appointment.status ?? "pending"),
      service_name: String(appointment.service_name ?? "Dental Service"),
      service_price: pricing.effectiveServicePrice,
      original_service_price: pricing.servicePrice,
      discount_type: pricing.discountType,
      discount_value: pricing.discountValue,
      discount_reason: pricing.discountReason,
      discount_amount: pricing.discountAmount,
      downpaymentType: downpayment.type,
      downpaymentValue: downpayment.value,
      paid_amount: Number(paidAmount.toFixed(2)),
      outstanding_amount: outstandingAmount,
      required_downpayment: requiredDownpayment,
      amount_still_due: amountStillDue,
    };
  }).filter((row) => row.amount_still_due > 0);
}

export async function paymentsForPatient(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return [];
  }

  const rows = await db
    .collection("payments")
    .aggregate([
      { $match: { provider: { $ne: "discount" } } },
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: "$appointment_doc" },
      { $match: { "appointment_doc.patient_id": patientObjectId } },
      { $lookup: { from: "services", localField: "appointment_doc.service_id", foreignField: "_id", as: "service_doc" } },
      {
        $addFields: {
          appointment_date: "$appointment_doc.appointment_date",
          booked_for_name: "$appointment_doc.booking_for_name",
          service_name: { $first: "$service_doc.name" },
          paid_at: { $ifNull: ["$paid_at", "$created_at"] },
        },
      },
      { $sort: { paid_at: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const payment = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      appointment_date?: string;
      paid_at?: string;
      booked_for_name?: string;
      service_name?: string;
      amount?: number;
      status?: string;
      provider?: string;
      discount_type?: string;
      discount_value?: number;
      discount_reason?: string;
      discount_amount?: number;
    };
    return {
      id: payment._id.toHexString(),
      appointment_id: objectIdOrNull(payment.appointment_id),
      appointment_date: String(payment.appointment_date ?? ""),
      paid_at: String(payment.paid_at ?? ""),
      booked_for_name: String(payment.booked_for_name ?? "").trim() || "Self",
      service_name: String(payment.service_name ?? "").trim() || "Dental Service",
      provider: String(payment.provider ?? "").trim().toLowerCase() || "unknown",
      discount_type:
        payment.discount_type === "percent" || payment.discount_type === "flat"
          ? payment.discount_type
          : null,
      discount_value: toNumber(payment.discount_value),
      discount_reason: String(payment.discount_reason ?? "").trim(),
      discount_amount: toNumber(payment.discount_amount),
      amount: toNumber(payment.amount),
      status: String(payment.status ?? ""),
    };
  });
}

export async function treatmentsForPatient(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return [];
  }

  const rows = await db
    .collection("treatments")
    .aggregate([
      {
        $addFields: {
          appointment_ref: {
            $convert: {
              input: "$appointment_id",
              to: "objectId",
              onError: null,
              onNull: null,
            },
          },
          service_ref: {
            $convert: {
              input: "$service_id",
              to: "objectId",
              onError: null,
              onNull: null,
            },
          },
        },
      },
      { $lookup: { from: "appointments", localField: "appointment_ref", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: "$appointment_doc" },
      { $match: { "appointment_doc.patient_id": patientObjectId } },
      { $lookup: { from: "services", localField: "service_ref", foreignField: "_id", as: "service_doc_from_treatment" } },
      { $lookup: { from: "services", localField: "appointment_doc.service_id", foreignField: "_id", as: "service_doc_from_appointment" } },
      {
        $addFields: {
          appointment_date: "$appointment_doc.appointment_date",
          service: {
            $ifNull: [
              { $first: "$service_doc_from_treatment.name" },
              { $first: "$service_doc_from_appointment.name" },
            ],
          },
        },
      },
      { $sort: { created_at: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const treatment = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      appointment_date?: string;
      service?: string;
      diagnosis?: string;
      procedure_name?: string;
      notes?: string;
    };
    return {
      id: treatment._id.toHexString(),
      appointment_id: objectIdOrNull(treatment.appointment_id),
      appointment_date: String(treatment.appointment_date ?? ""),
      service: String(treatment.service ?? ""),
      diagnosis: String(treatment.diagnosis ?? ""),
      procedure_name: String(treatment.procedure_name ?? ""),
      notes: String(treatment.notes ?? ""),
    };
  });
}

export async function treatmentsForDentist(dentistId: string) {
  const db = await getDb();
  const dentistObjectId = asObjectId(dentistId);
  if (!dentistObjectId) {
    return [];
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { dentist_id: dentistObjectId, permanently_deleted: { $ne: true } } },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      {
        $lookup: {
          from: "treatments",
          let: { appointmentId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$appointment_id", "$$appointmentId"] } } },
            { $sort: { created_at: -1 } },
            { $limit: 1 },
          ],
          as: "latest_treatment",
        },
      },
      {
        $addFields: {
          patient: { $first: "$patient_user.name" },
          service: { $first: "$service_doc.name" },
          treatment_doc: { $first: "$latest_treatment" },
        },
      },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const treatment = row as {
      _id: ObjectId;
      patient_id?: ObjectId;
      patient?: string;
      booking_for_name?: string;
      appointment_date?: string;
      service?: string;
      treatment_doc?: { diagnosis?: string; procedure_name?: string };
    };
    return {
      id: treatment._id.toHexString(),
      appointment_id: treatment._id.toHexString(),
      patient_id: objectIdOrNull(treatment.patient_id),
      patient: String(treatment.patient ?? ""),
      booking_for_name: String(treatment.booking_for_name ?? ""),
      appointment_date: String(treatment.appointment_date ?? ""),
      service: String(treatment.service ?? ""),
      diagnosis: String(treatment.treatment_doc?.diagnosis ?? ""),
      procedure_name: String(treatment.treatment_doc?.procedure_name ?? ""),
    };
  });
}

export async function treatmentsForBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { branch_id: branchObjectId, permanently_deleted: { $ne: true } } },
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      {
        $lookup: {
          from: "treatments",
          let: { appointmentId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$appointment_id", "$$appointmentId"] } } },
            { $sort: { created_at: -1 } },
            { $limit: 1 },
          ],
          as: "latest_treatment",
        },
      },
      {
        $addFields: {
          patient: { $first: "$patient_user.name" },
          service: { $first: "$service_doc.name" },
          treatment_doc: { $first: "$latest_treatment" },
        },
      },
      { $sort: { appointment_date: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const treatment = row as {
      _id: ObjectId;
      patient_id?: ObjectId;
      patient?: string;
      booking_for_name?: string;
      appointment_date?: string;
      service?: string;
      treatment_doc?: { diagnosis?: string; procedure_name?: string };
    };

    return {
      id: treatment._id.toHexString(),
      appointment_id: treatment._id.toHexString(),
      patient_id: objectIdOrNull(treatment.patient_id),
      patient: String(treatment.patient ?? ""),
      booking_for_name: String(treatment.booking_for_name ?? ""),
      appointment_date: String(treatment.appointment_date ?? ""),
      service: String(treatment.service ?? ""),
      diagnosis: String(treatment.treatment_doc?.diagnosis ?? ""),
      procedure_name: String(treatment.treatment_doc?.procedure_name ?? ""),
    };
  });
}
