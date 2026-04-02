import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import type { AppointmentStatus, Role, UserSession } from "./types";

const allowedStatuses: AppointmentStatus[] = ["pending", "confirmed", "completed", "cancelled"];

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

function isAllowedBookingDate(date: Date) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  if (date.getTime() < todayStart.getTime()) {
    return false;
  }

  if (date.getDay() === 0) {
    return false;
  }

  return date.getTime() <= bookingWindowEnd().getTime();
}

function buildClinicTimeSlots(date: string) {
  const parsedDate = parseDateOnly(date);
  if (!parsedDate) {
    return [];
  }

  if (!isAllowedBookingDate(parsedDate)) {
    return [];
  }

  const slots: string[] = [];
  for (let hour = 9; hour <= 16; hour += 1) {
    for (const minute of [0, 30]) {
      const hourString = String(hour).padStart(2, "0");
      const minuteString = String(minute).padStart(2, "0");
      slots.push(`${date}T${hourString}:${minuteString}`);
    }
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
  return db.collection("users").findOne({ email });
}

export async function loginUser(
  email: string,
  password: string,
): Promise<UserSession | { disabled: true } | null> {
  const user = await findUserByEmail(email);
  if (!user) {
    return null;
  }

  if (user.disabled === true) {
    return { disabled: true };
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
    return {
      ...mapped,
      name: String((row as { name?: string }).name ?? ""),
      address: String((row as { address?: string }).address ?? ""),
      phone: String((row as { phone?: string }).phone ?? ""),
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

export async function deleteBranch(branchId: string, deletedBy?: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const [usersUsingBranch, appointmentsUsingBranch] = await Promise.all([
    db.collection("users").countDocuments({ branch_id: branchObjectId }),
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
      { projection: { name: 1, price: 1, duration_minutes: 1, downpayment_percentage: 1, enabled: 1 } },
    )
    .sort({ name: 1 })
    .toArray();

  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name?: string; price?: number; duration_minutes?: number; downpayment_percentage?: number; enabled?: boolean });
    return {
      ...mapped,
      name: String((row as { name?: string }).name ?? ""),
      price: toNumber((row as { price?: number }).price),
      durationMinutes: toNumber((row as { duration_minutes?: number }).duration_minutes ?? 30),
      downpaymentPercentage: toNumber((row as { downpayment_percentage?: number }).downpayment_percentage ?? 50),
      enabled: (row as { enabled?: boolean }).enabled !== false,
    };
  });
}

export async function createServiceForBranch(input: {
  branchId: string;
  name: string;
  price: number;
  durationMinutes: number;
  downpaymentPercentage?: number;
}) {
  const db = await getDb();
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);
  const normalizedDownpaymentPercentage = Number(input.downpaymentPercentage ?? 50);

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  if (!trimmedName) {
    throw new Error("Service name is required.");
  }

  if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
    throw new Error("Service price must be greater than 0.");
  }

  if (!Number.isInteger(normalizedDurationMinutes) || normalizedDurationMinutes <= 0 || normalizedDurationMinutes % 30 !== 0) {
    throw new Error("Procedure length must be in 30-minute intervals.");
  }

  if (!Number.isFinite(normalizedDownpaymentPercentage) || normalizedDownpaymentPercentage < 0 || normalizedDownpaymentPercentage > 100) {
    throw new Error("Downpayment percentage must be between 0 and 100.");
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

  const result = await db.collection("services").insertOne({
    branch_id: branchObjectId,
    name: trimmedName,
    price: normalizedPrice,
    duration_minutes: normalizedDurationMinutes,
    downpayment_percentage: normalizedDownpaymentPercentage,
    enabled: true,
  });
  return result.insertedId.toHexString();
}

export async function updateServiceForBranch(
  serviceId: string,
  input: { branchId: string; name: string; price: number; durationMinutes: number; downpaymentPercentage?: number; enabled?: boolean },
) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);
  const normalizedDownpaymentPercentage = Number(input.downpaymentPercentage ?? 50);
  const normalizedEnabled = input.enabled === undefined ? undefined : Boolean(input.enabled);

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

  if (!Number.isInteger(normalizedDurationMinutes) || normalizedDurationMinutes <= 0 || normalizedDurationMinutes % 30 !== 0) {
    throw new Error("Procedure length must be in 30-minute intervals.");
  }

  if (!Number.isFinite(normalizedDownpaymentPercentage) || normalizedDownpaymentPercentage < 0 || normalizedDownpaymentPercentage > 100) {
    throw new Error("Downpayment percentage must be between 0 and 100.");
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

  const result = await db.collection("services").updateOne(
    {
      _id: serviceObjectId,
      branch_id: { $in: [branchObjectId, input.branchId] },
      deleted_at: { $exists: false },
    },
    {
      $set: {
        name: trimmedName,
        price: normalizedPrice,
        duration_minutes: normalizedDurationMinutes,
        downpayment_percentage: normalizedDownpaymentPercentage,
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
    .find({ role: "dentist", branch_id: branchObjectId }, { projection: { name: 1 } })
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => mapId(row as { _id: ObjectId; name: string }));
}

export async function allPatients() {
  const db = await getDb();
  const rows = await db
    .collection("users")
    .find({ role: "patient" }, { projection: { name: 1, email: 1, phone: 1 } })
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => mapId(row as { _id: ObjectId; name: string; email: string; phone: string }));
}

export async function allDentists() {
  const db = await getDb();
  const rows = await db
    .collection("users")
    .find({ role: "dentist" }, { projection: { name: 1, branch_id: 1 } })
    .sort({ name: 1 })
    .toArray();
  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name: string; branch_id?: ObjectId | null });
    return {
      id: mapped.id,
      name: mapped.name,
      branch_id: objectIdOrNull((row as { branch_id?: ObjectId | null }).branch_id ?? null),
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
      { branch_id: { $in: [branchObjectId, branchId] } },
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
  const serviceId = asObjectId(input.serviceId);

  if (!patientId || !dentistId || !branchId || !serviceId) {
    throw new Error("Invalid identifiers supplied.");
  }

  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.date)) {
    throw new Error("Invalid appointment date format.");
  }

  const slotDate = input.date.slice(0, 10);
  const parsedSlotDate = parseDateOnly(slotDate);
  if (!parsedSlotDate) {
    throw new Error("Invalid appointment date.");
  }

  if (parsedSlotDate.getDay() === 0) {
    throw new Error("Clinic is closed on Sundays.");
  }

  if (parsedSlotDate.getTime() > bookingWindowEnd().getTime()) {
    throw new Error("You can only book up to 2 months in advance.");
  }

  const allowedSlots = buildClinicTimeSlots(slotDate);
  if (!allowedSlots.includes(input.date)) {
    throw new Error("Selected time is outside clinic operating hours.");
  }

  if (new Date(input.date).getTime() <= Date.now()) {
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

  const startSlotsForAppointment = expandOccupiedSlots(input.date, serviceDurationMinutes);
  if (!startSlotsForAppointment.every((slot) => allowedSlots.includes(slot))) {
    throw new Error("Selected time range is outside clinic operating hours.");
  }

  const dentistExistsInBranch = await db.collection("users").countDocuments(
    {
      _id: dentistId,
      role: "dentist",
      branch_id: branchId,
    },
    { limit: 1 },
  );

  if (dentistExistsInBranch === 0) {
    throw new Error("Selected dentist is not assigned to this branch.");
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

  const result = await db.collection("appointments").insertOne({
    patient_id: patientId,
    dentist_id: dentistId,
    branch_id: branchId,
    service_id: serviceId,
    appointment_date: input.date,
    status: "pending",
    booking_for_name: input.patientDetails.name,
    booking_for_relationship: input.patientDetails.relationship,
    booking_for_notes: input.patientDetails.notes,
  });

  return result.insertedId.toHexString();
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

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return [];
  }

  const dentistExistsInBranch = await db.collection("users").countDocuments(
    {
      _id: dentistId,
      role: "dentist",
      branch_id: branchId,
    },
    { limit: 1 },
  );

  if (dentistExistsInBranch === 0) {
    return [];
  }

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

  const allSlots = buildClinicTimeSlots(input.date);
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

export async function appointmentsForPatient(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return [];
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { patient_id: patientObjectId, permanently_deleted: { $ne: true } } },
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
      status?: AppointmentStatus;
      patient_id?: ObjectId;
      dentist_id?: ObjectId;
      branch_id?: ObjectId;
      service_id?: ObjectId;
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
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      service_id: objectIdOrNull(appointment.service_id),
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
      { $match: { branch_id: branchObjectId, permanently_deleted: { $ne: true } } },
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
      { $match: { permanently_deleted: { $ne: true } } },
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
          status: 1,
          service_name: { $ifNull: [{ $first: "$service_doc.name" }, "Dental Service"] },
          service_price: { $ifNull: [{ $first: "$service_doc.price" }, 0] },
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
      status?: AppointmentStatus;
      service_name?: string;
      service_price?: number;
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
    const downpaymentPercentage = toNumber(appointment.downpayment_percentage ?? 50);
    const requiredDownpayment = Number((pricing.effectiveServicePrice * (downpaymentPercentage / 100)).toFixed(2));
    const outstandingAmount = Number(Math.max(0, pricing.effectiveServicePrice - paidAmount).toFixed(2));
    const amountStillDue = Number(Math.max(0, requiredDownpayment - paidAmount).toFixed(2));

    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      status: String(appointment.status ?? "pending"),
      service_name: String(appointment.service_name ?? "Dental Service"),
      service_price: pricing.effectiveServicePrice,
      original_service_price: pricing.servicePrice,
      discount_type: pricing.discountType,
      discount_value: pricing.discountValue,
      discount_reason: pricing.discountReason,
      discount_amount: pricing.discountAmount,
      downpaymentPercentage,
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
        },
      },
      { $sort: { created_at: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const payment = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      appointment_date?: string;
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
