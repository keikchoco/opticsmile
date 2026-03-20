export type Role = "patient" | "dentist" | "staff" | "admin";

export type UserSession = {
  id: string;
  name: string;
  email: string;
  role: Role;
  branchId: string | null;
};

export type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled";
