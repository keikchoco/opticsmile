export type Role = "patient" | "dentist" | "staff" | "admin";

const roleRanks: Record<Role, number> = {
  patient: 0,
  dentist: 1,
  staff: 2,
  admin: 3,
};

export function roleRank(role: Role) {
  return roleRanks[role];
}

export function canManageRole(managerRole: Role, targetRole: Role) {
  return roleRank(managerRole) >= roleRank(targetRole);
}

export type UserSession = {
  id: string;
  name: string;
  email: string;
  role: Role;
  branchId: string | null;
};

export type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled";
