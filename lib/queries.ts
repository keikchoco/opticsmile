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
  return value instanceof ObjectId ? value.toHexString() : null;
}

function toNumber(value: unknown) {
  return Number(value ?? 0);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function findUserByEmail(email: string) {
  const db = await getDb();
  return db.collection("users").findOne({ email });
}

export async function loginUser(email: string, password: string): Promise<UserSession | null> {
  const user = await findUserByEmail(email);
  if (!user) {
    return null;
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
  const hash = await bcrypt.hash(input.password, 10);
  const branchObjectId = input.branchId ? asObjectId(input.branchId) : null;
  const result = await db.collection("users").insertOne({
    name: input.name,
    email: input.email,
    password: hash,
    role: input.role,
    branch_id: branchObjectId,
    phone: input.phone,
  });
  return result.insertedId.toHexString();
}

export async function branchesAll() {
  const db = await getDb();
  const rows = await db.collection("branches").find().sort({ name: 1 }).toArray();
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
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A branch with this name already exists.");
  }

  const result = await db
    .collection("branches")
    .updateOne(
      { _id: branchObjectId },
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

export async function deleteBranch(branchId: string) {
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

  const result = await db.collection("branches").deleteOne({ _id: branchObjectId });
  return result.deletedCount > 0;
}

export async function servicesForBranch(branchId: string) {
  const db = await getDb();
  const branchObjectId = asObjectId(branchId);
  if (!branchObjectId) {
    return [];
  }

  const rows = await db
    .collection("services")
    .find({ branch_id: branchObjectId }, { projection: { name: 1, price: 1, duration_minutes: 1 } })
    .sort({ name: 1 })
    .toArray();

  return rows.map((row) => {
    const mapped = mapId(row as { _id: ObjectId; name?: string; price?: number; duration_minutes?: number });
    return {
      ...mapped,
      name: String((row as { name?: string }).name ?? ""),
      price: toNumber((row as { price?: number }).price),
      durationMinutes: toNumber((row as { duration_minutes?: number }).duration_minutes ?? 30),
    };
  });
}

export async function createServiceForBranch(input: {
  branchId: string;
  name: string;
  price: number;
  durationMinutes: number;
}) {
  const db = await getDb();
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);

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

  const branchExists = await db.collection("branches").countDocuments({ _id: branchObjectId }, { limit: 1 });
  if (!branchExists) {
    throw new Error("Branch not found.");
  }

  const duplicate = await db.collection("services").findOne({
    branch_id: branchObjectId,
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
  });
  return result.insertedId.toHexString();
}

export async function updateServiceForBranch(
  serviceId: string,
  input: { branchId: string; name: string; price: number; durationMinutes: number },
) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(input.branchId);
  const trimmedName = input.name.trim();
  const normalizedPrice = Number(input.price);
  const normalizedDurationMinutes = Number(input.durationMinutes);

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

  const duplicate = await db.collection("services").findOne({
    _id: { $ne: serviceObjectId },
    branch_id: branchObjectId,
    name: { $regex: `^${escapeRegExp(trimmedName)}$`, $options: "i" },
  });

  if (duplicate) {
    throw new Error("A service with this name already exists for the selected branch.");
  }

  const result = await db.collection("services").updateOne(
    {
      _id: serviceObjectId,
      branch_id: branchObjectId,
    },
    {
      $set: {
        name: trimmedName,
        price: normalizedPrice,
        duration_minutes: normalizedDurationMinutes,
      },
    },
  );

  return result.matchedCount > 0;
}

export async function deleteServiceForBranch(serviceId: string, branchId: string) {
  const db = await getDb();
  const serviceObjectId = asObjectId(serviceId);
  const branchObjectId = asObjectId(branchId);

  if (!serviceObjectId) {
    throw new Error("Invalid service ID.");
  }

  if (!branchObjectId) {
    throw new Error("Invalid branch ID.");
  }

  const appointmentsUsingService = await db
    .collection("appointments")
    .countDocuments({ service_id: serviceObjectId }, { limit: 1 });

  if (appointmentsUsingService > 0) {
    throw new Error("Cannot delete service because it is already used in appointments.");
  }

  const result = await db.collection("services").deleteOne({
    _id: serviceObjectId,
    branch_id: branchObjectId,
  });

  return result.deletedCount > 0;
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
      ...mapped,
      branch_id: objectIdOrNull((row as { branch_id?: ObjectId | null }).branch_id ?? null),
    };
  });
}

export async function createAppointment(input: {
  patientId: string;
  dentistId: string;
  branchId: string;
  date: string;
}) {
  const db = await getDb();
  const patientId = asObjectId(input.patientId);
  const dentistId = asObjectId(input.dentistId);
  const branchId = asObjectId(input.branchId);

  if (!patientId || !dentistId || !branchId) {
    throw new Error("Invalid identifiers supplied.");
  }

  const conflict = await db.collection("appointments").findOne({
    dentist_id: dentistId,
    appointment_date: input.date,
  });

  if (conflict) {
    throw new Error("This slot is already taken.");
  }

  const result = await db.collection("appointments").insertOne({
    patient_id: patientId,
    dentist_id: dentistId,
    branch_id: branchId,
    appointment_date: input.date,
    status: "pending",
  });

  return result.insertedId.toHexString();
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
      { $match: { patient_id: patientObjectId } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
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
      dentist_user?: { name?: string };
      branch_doc?: { name?: string };
    };
    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      dentist: appointment.dentist_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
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
      { $match: { dentist_id: dentistObjectId } },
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
      patient: appointment.patient_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
    };
  });
}

export async function appointmentsAll() {
  const db = await getDb();
  const rows = await db
    .collection("appointments")
    .aggregate([
      { $lookup: { from: "users", localField: "patient_id", foreignField: "_id", as: "patient_user" } },
      { $lookup: { from: "users", localField: "dentist_id", foreignField: "_id", as: "dentist_user" } },
      { $lookup: { from: "branches", localField: "branch_id", foreignField: "_id", as: "branch_doc" } },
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
      patient_user?: { name?: string };
      dentist_user?: { name?: string };
      branch_doc?: { name?: string };
    };
    return {
      id: appointment._id.toHexString(),
      appointment_date: String(appointment.appointment_date ?? ""),
      status: (appointment.status ?? "pending") as AppointmentStatus,
      patient_id: objectIdOrNull(appointment.patient_id),
      dentist_id: objectIdOrNull(appointment.dentist_id),
      branch_id: objectIdOrNull(appointment.branch_id),
      patient: appointment.patient_user?.name ?? null,
      dentist: appointment.dentist_user?.name ?? null,
      branch: appointment.branch_doc?.name ?? null,
    };
  });
}

export async function updateAppointmentStatus(id: string, status: AppointmentStatus) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  if (!appointmentId) {
    return;
  }
  await db.collection("appointments").updateOne({ _id: appointmentId }, { $set: { status } });
}

export async function assignDentistToAppointment(id: string, dentistId: string) {
  const db = await getDb();
  const appointmentId = asObjectId(id);
  const dentistObjectId = asObjectId(dentistId);
  if (!appointmentId || !dentistObjectId) {
    return;
  }
  await db.collection("appointments").updateOne({ _id: appointmentId }, { $set: { dentist_id: dentistObjectId } });
}

export async function countUpcoming(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return 0;
  }
  return db
    .collection("appointments")
    .countDocuments({ patient_id: patientObjectId, status: { $in: ["pending", "confirmed"] } });
}

export async function countCompleted(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return 0;
  }
  return db.collection("appointments").countDocuments({ patient_id: patientObjectId, status: "completed" });
}

export async function patientBalance(patientId: string) {
  const db = await getDb();
  const patientObjectId = asObjectId(patientId);
  if (!patientObjectId) {
    return 0;
  }

  const rows = await db
    .collection("appointments")
    .aggregate([
      { $match: { patient_id: patientObjectId } },
      { $lookup: { from: "services", localField: "service_id", foreignField: "_id", as: "service_doc" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "appointment_id", as: "payment_docs" } },
      {
        $project: {
          service_price: { $ifNull: [{ $first: "$service_doc.price" }, 0] },
          paid_amount: { $sum: "$payment_docs.amount" },
        },
      },
      {
        $group: {
          _id: null,
          balance: {
            $sum: { $subtract: ["$service_price", { $ifNull: ["$paid_amount", 0] }] },
          },
        },
      },
    ])
    .toArray();

  return toNumber(rows[0]?.balance);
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
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: "$appointment_doc" },
      { $match: { "appointment_doc.patient_id": patientObjectId } },
      { $addFields: { appointment_date: "$appointment_doc.appointment_date" } },
      { $sort: { created_at: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const payment = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      appointment_date?: string;
      amount?: number;
      status?: string;
    };
    return {
      id: payment._id.toHexString(),
      appointment_id: objectIdOrNull(payment.appointment_id),
      appointment_date: String(payment.appointment_date ?? ""),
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
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: "$appointment_doc" },
      { $match: { "appointment_doc.patient_id": patientObjectId } },
      { $lookup: { from: "services", localField: "appointment_doc.service_id", foreignField: "_id", as: "service_doc" } },
      { $addFields: { appointment_date: "$appointment_doc.appointment_date", service: { $first: "$service_doc.name" } } },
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
    .collection("treatments")
    .aggregate([
      { $lookup: { from: "appointments", localField: "appointment_id", foreignField: "_id", as: "appointment_doc" } },
      { $unwind: "$appointment_doc" },
      { $match: { "appointment_doc.dentist_id": dentistObjectId } },
      { $lookup: { from: "users", localField: "appointment_doc.patient_id", foreignField: "_id", as: "patient_user" } },
      { $addFields: { patient: { $first: "$patient_user.name" } } },
      { $sort: { created_at: -1 } },
    ])
    .toArray();

  return rows.map((row) => {
    const treatment = row as {
      _id: ObjectId;
      appointment_id?: ObjectId;
      patient?: string;
      diagnosis?: string;
      procedure_name?: string;
    };
    return {
      id: treatment._id.toHexString(),
      appointment_id: objectIdOrNull(treatment.appointment_id),
      patient: String(treatment.patient ?? ""),
      diagnosis: String(treatment.diagnosis ?? ""),
      procedure_name: String(treatment.procedure_name ?? ""),
    };
  });
}
